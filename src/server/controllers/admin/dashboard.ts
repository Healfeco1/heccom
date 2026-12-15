import type { NextFunction, Request, Response } from 'express';
import { getSupabaseAdminClient } from '../../db/supabaseClient.js';
import { AppError } from '../../middlewares/errorHandler.js';
import { normalizePaymentBucket } from './orders.js';

type CashBucket = 'cash' | 'card' | 'transfer' | 'other';

const BUCKET_LABELS: Record<CashBucket, string> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  transfer: 'Transferencia',
  other: 'Otro',
};

const DASHBOARD_CACHE_TTL_MS = 25_000;

interface DashboardCacheEntry {
  payload: Record<string, unknown>;
  expiresAt: number;
}

const dashboardCache = new Map<string, DashboardCacheEntry>();

function pruneDashboardCache() {
  const now = Date.now();
  for (const [key, entry] of dashboardCache.entries()) {
    if (entry.expiresAt <= now) dashboardCache.delete(key);
  }
}

/**
 * Invalida todas las entradas cacheadas del Dashboard Ejecutivo para un tenant.
 * Llamar cuando se cree o modifique una orden (checkout o PATCH /api/admin/orders/:id).
 */
export function invalidateDashboardCache(tenantId: string | undefined | null): void {
  if (!tenantId) return;
  const prefix = `${tenantId}|`;
  for (const key of dashboardCache.keys()) {
    if (key.startsWith(prefix)) {
      dashboardCache.delete(key);
    }
  }
}

const DEFAULT_TZ_OFFSET_MINUTES = 360; // America/Mexico_City (UTC-6)

function parseTzOffsetMinutes(raw: unknown): number {
  if (raw === undefined || raw === null || raw === '') return DEFAULT_TZ_OFFSET_MINUTES;
  const parsed = Number.parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(parsed) || parsed < -840 || parsed > 840) {
    return DEFAULT_TZ_OFFSET_MINUTES;
  }
  return parsed;
}

function localYyyyMmDd(date: Date, tzOffsetMinutes: number): string {
  return new Date(date.getTime() - tzOffsetMinutes * 60_000).toISOString().slice(0, 10);
}

function parseRange(
  fromRaw: unknown,
  toRaw: unknown,
  tzOffsetMinutes: number
): {
  from: string;
  to: string;
  fromIso: string;
  toIso: string;
} {
  const today = localYyyyMmDd(new Date(), tzOffsetMinutes);
  const from =
    typeof fromRaw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fromRaw.trim())
      ? fromRaw.trim()
      : today;
  const to =
    typeof toRaw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(toRaw.trim())
      ? toRaw.trim()
      : from;

  const [safeFrom, safeTo] = from <= to ? [from, to] : [to, from];
  const [fy, fm, fd] = safeFrom.split('-').map(Number);
  const [ty, tm, td] = safeTo.split('-').map(Number);
  const offsetMs = tzOffsetMinutes * 60_000;

  return {
    from: safeFrom,
    to: safeTo,
    fromIso: new Date(Date.UTC(fy, fm - 1, fd, 0, 0, 0, 0) + offsetMs).toISOString(),
    toIso: new Date(Date.UTC(ty, tm - 1, td, 23, 59, 59, 999) + offsetMs).toISOString(),
  };
}

function enumerateDays(from: string, to: string): string[] {
  const days: string[] = [];
  const start = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);
  const cursor = new Date(start);
  let guard = 0;
  while (cursor <= end && guard < 366) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
  }
  return days;
}

function setDevServerTiming(
  req: Request,
  res: Response,
  opts: { dbMs: number; cacheStatus: 'HIT' | 'MISS'; handlerMs: number }
) {
  const isProd = (process.env.APP_ENV || process.env.NODE_ENV) === 'production';
  if (isProd) return;

  const tenantMs = req.serverTimings?.tenant ?? 0;
  const authMs = req.serverTimings?.auth ?? 0;
  const totalMs = tenantMs + authMs + opts.handlerMs;

  const headerValue = [
    `tenant;dur=${tenantMs.toFixed(1)}`,
    `auth;dur=${authMs.toFixed(1)}`,
    `db;dur=${opts.dbMs.toFixed(1)}`,
    `cache;desc="${opts.cacheStatus}"`,
    `total;dur=${totalMs.toFixed(1)}`,
  ].join(', ');

  res.setHeader('Server-Timing', headerValue);
}

/**
 * GET /api/admin/dashboard/overview?from=YYYY-MM-DD&to=YYYY-MM-DD[&refresh=1]
 * Protegido por RBAC: solo super_admin y store_admin (bloquea merchandiser y support con 403).
 * Ejecuta todas las agregaciones en 1 sola ronda Promise.all con JOINs embebidos y caché TTL 25s.
 */
export async function getDashboardOverview(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const handlerStart = performance.now();
  try {
    if (!req.tenantId || !req.tenant) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    }

    const role = req.adminUser?.role;
    if (role !== 'super_admin' && role !== 'store_admin') {
      throw new AppError(
        403,
        'DASHBOARD_FORBIDDEN',
        'No tienes permisos financieros para ver el Dashboard Ejecutivo.'
      );
    }

    const tzOffsetMinutes = parseTzOffsetMinutes(req.query.tzOffset ?? req.query.tzOffsetMinutes);
    const { from, to, fromIso, toIso } = parseRange(req.query.from, req.query.to, tzOffsetMinutes);
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const cacheKey = `${req.tenantId}|${from}|${to}|${tzOffsetMinutes}`;

    if (!forceRefresh) {
      const cached = dashboardCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        setDevServerTiming(req, res, {
          dbMs: 0,
          cacheStatus: 'HIT',
          handlerMs: performance.now() - handlerStart,
        });
        res.json(cached.payload);
        return;
      }
    }

    const currency = req.tenantSettings?.currency ?? 'MXN';
    const supabase = getSupabaseAdminClient();

    if (!supabase) {
      const emptyPayload = {
        range: { from, to },
        currency,
        kpis: {
          totalCobradoCents: 0,
          ordenesPagadas: 0,
          ticketPromedioCents: 0,
          pendientePorCobrarCents: 0,
          ordenesPendientes: 0,
          ordenesPorEntregar: 0,
          nuevosClientes: 0,
        },
        cashClose: (['cash', 'card', 'transfer', 'other'] as CashBucket[]).map((m) => ({
          method: m,
          label: BUCKET_LABELS[m],
          count: 0,
          totalCents: 0,
          percentage: 0,
        })),
        dailySales: enumerateDays(from, to).map((date) => ({ date, totalCents: 0, count: 0 })),
        topProducts: [],
        lowStockProducts: [],
      };
      setDevServerTiming(req, res, {
        dbMs: 0,
        cacheStatus: 'MISS',
        handlerMs: performance.now() - handlerStart,
      });
      res.json(emptyPayload);
      return;
    }

    const dbStart = performance.now();

    // 1 SOLA ronda de red en paralelo con JOINs embebidos y columnas estrictamente necesarias
    const [paidInRangeRes, pendingOrdersRes, toDeliverRes, newCustomersRes, lowStockInvRes] =
      await Promise.all([
        // 1. Órdenes pagadas cuyo paid_at está dentro del rango + sus order_items embebidos
        supabase
          .from('orders')
          .select(
            'id, total_cents, payment_method, paid_at, order_items(product_id, sku, product_name, quantity, line_total_cents)'
          )
          .eq('tenant_id', req.tenantId)
          .eq('payment_status', 'paid')
          .not('paid_at', 'is', null)
          .gte('paid_at', fromIso)
          .lte('paid_at', toIso),

        // 2. Órdenes activas pendientes de cobro (solo total_cents)
        supabase
          .from('orders')
          .select('total_cents')
          .eq('tenant_id', req.tenantId)
          .eq('payment_status', 'pending')
          .neq('status', 'cancelled'),

        // 3. Órdenes pagadas pendientes de entregar/enviar (head count exacto)
        supabase
          .from('orders')
          .select('id', { count: 'exact', head: true })
          .eq('tenant_id', req.tenantId)
          .eq('payment_status', 'paid')
          .not('status', 'in', '(delivered,cancelled)'),

        // 4. Nuevos clientes registrados dentro del rango (head count exacto)
        supabase
          .from('customers')
          .select('id', { count: 'exact', head: true })
          .eq('tenant_id', req.tenantId)
          .gte('created_at', fromIso)
          .lte('created_at', toIso),

        // 5. Inventario bajo (ats <= 5, no perpetuo) con INNER JOIN a productos activos no-master
        supabase
          .from('inventory_records')
          .select('product_id, ats, products!inner(id, name, sku, product_type, is_online)')
          .eq('tenant_id', req.tenantId)
          .eq('perpetual', false)
          .lte('ats', 5)
          .eq('products.is_online', true)
          .neq('products.product_type', 'master')
          .order('ats', { ascending: true })
          .limit(10),
      ]);

    const dbMs = performance.now() - dbStart;

    if (paidInRangeRes.error) {
      console.error('[Dashboard] Error consultando órdenes pagadas:', paidInRangeRes.error);
      throw new AppError(
        500,
        'DASHBOARD_QUERY_FAILED',
        'Error al calcular el corte de caja',
        paidInRangeRes.error.message
      );
    }

    type EmbeddedOrderItem = {
      product_id: string | null;
      sku: string;
      product_name: string;
      quantity: number;
      line_total_cents: number;
    };

    const paidOrders = (paidInRangeRes.data ?? []) as Array<{
      id: string;
      total_cents: number;
      payment_method: string;
      paid_at: string;
      order_items?: EmbeddedOrderItem[] | null;
    }>;

    const totalCobradoCents = paidOrders.reduce((acc, o) => acc + Number(o.total_cents || 0), 0);
    const ordenesPagadas = paidOrders.length;
    const ticketPromedioCents =
      ordenesPagadas > 0 ? Math.round(totalCobradoCents / ordenesPagadas) : 0;

    const pendingOrders = (pendingOrdersRes.data ?? []) as Array<{ total_cents: number }>;
    const pendientePorCobrarCents = pendingOrders.reduce(
      (acc, o) => acc + Number(o.total_cents || 0),
      0
    );
    const ordenesPendientes = pendingOrders.length;
    const ordenesPorEntregar = toDeliverRes.count ?? 0;
    const nuevosClientes = newCustomersRes.count ?? 0;

    // Corte de caja + Serie diaria + Top 5 productos (en un solo barrido en memoria)
    const bucketAgg: Record<CashBucket, { count: number; totalCents: number }> = {
      cash: { count: 0, totalCents: 0 },
      card: { count: 0, totalCents: 0 },
      transfer: { count: 0, totalCents: 0 },
      other: { count: 0, totalCents: 0 },
    };

    const dailyMap = new Map<string, { totalCents: number; count: number }>();
    for (const day of enumerateDays(from, to)) {
      dailyMap.set(day, { totalCents: 0, count: 0 });
    }

    const prodAgg = new Map<
      string,
      { productId: string; name: string; sku: string; unitsSold: number; totalCents: number }
    >();

    for (const order of paidOrders) {
      const amount = Number(order.total_cents || 0);
      const bucket = normalizePaymentBucket(order.payment_method);
      bucketAgg[bucket].count += 1;
      bucketAgg[bucket].totalCents += amount;

      const dayKey = localYyyyMmDd(new Date(String(order.paid_at)), tzOffsetMinutes);
      const existingDay = dailyMap.get(dayKey);
      if (existingDay) {
        existingDay.totalCents += amount;
        existingDay.count += 1;
      }

      for (const item of order.order_items ?? []) {
        const key = String(item.product_id || item.sku || item.product_name);
        const cur = prodAgg.get(key) ?? {
          productId: String(item.product_id || ''),
          name: item.product_name || 'Producto',
          sku: item.sku || '',
          unitsSold: 0,
          totalCents: 0,
        };
        cur.unitsSold += Number(item.quantity || 0);
        cur.totalCents += Number(item.line_total_cents || 0);
        prodAgg.set(key, cur);
      }
    }

    const cashClose = (['cash', 'card', 'transfer', 'other'] as CashBucket[]).map((method) => {
      const row = bucketAgg[method];
      const percentage =
        totalCobradoCents > 0 ? Math.round((row.totalCents / totalCobradoCents) * 1000) / 10 : 0;
      return {
        method,
        label: BUCKET_LABELS[method],
        count: row.count,
        totalCents: row.totalCents,
        percentage,
      };
    });

    const dailySales = Array.from(dailyMap.entries()).map(([date, stats]) => ({
      date,
      totalCents: stats.totalCents,
      count: stats.count,
    }));

    const topProducts = Array.from(prodAgg.values())
      .sort((a, b) => b.unitsSold - a.unitsSold || b.totalCents - a.totalCents)
      .slice(0, 5);

    type LowStockRow = {
      product_id: string;
      ats: number;
      products:
        | { id: string; name: string; sku: string }
        | Array<{ id: string; name: string; sku: string }>
        | null;
    };

    const lowStockProducts = ((lowStockInvRes.data ?? []) as LowStockRow[])
      .map((inv) => {
        const prod = Array.isArray(inv.products) ? inv.products[0] : inv.products;
        if (!prod) return null;
        return {
          productId: prod.id,
          name: prod.name,
          sku: prod.sku,
          stock: Number(inv.ats ?? 0),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.stock - b.stock)
      .slice(0, 10);

    const payload = {
      range: { from, to },
      currency,
      tenant: { id: req.tenant.id, slug: req.tenant.slug, name: req.tenant.name },
      kpis: {
        totalCobradoCents,
        ordenesPagadas,
        ticketPromedioCents,
        pendientePorCobrarCents,
        ordenesPendientes,
        ordenesPorEntregar,
        nuevosClientes,
      },
      cashClose,
      dailySales,
      topProducts,
      lowStockProducts,
    };

    pruneDashboardCache();
    dashboardCache.set(cacheKey, {
      payload,
      expiresAt: Date.now() + DASHBOARD_CACHE_TTL_MS,
    });

    setDevServerTiming(req, res, {
      dbMs,
      cacheStatus: 'MISS',
      handlerMs: performance.now() - handlerStart,
    });

    res.json(payload);
  } catch (error) {
    next(error);
  }
}

import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getSupabaseAdminClient } from '../../db/supabaseClient.js';
import { AppError } from '../../middlewares/errorHandler.js';
import { recordSecurityAudit } from '../../security/authSecurity.js';
import { assertValidUuid } from '../../utils/uuid.js';
import { invalidateDashboardCache } from './dashboard.js';
import { invalidateSalesMetricsCache } from '../../engines/salesMetricsEngine.js';

const VALID_PAYMENT_STATUSES = new Set(['pending', 'paid', 'cancelled', 'refunded', 'failed']);
const VALID_FULFILLMENT_STATUSES = new Set([
  'pending_payment',
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'ready_for_pickup',
  'shipped',
  'delivered',
  'cancelled',
]);
const VALID_PAYMENT_METHODS = new Set([
  'cash',
  'card',
  'transfer',
  'other',
  'bank_transfer',
  'cash_on_delivery',
  'pay_in_store',
  'stripe',
  'mercadopago',
]);

export function normalizePaymentBucket(method: string | null | undefined): 'cash' | 'card' | 'transfer' | 'other' {
  const m = (method ?? '').toLowerCase();
  if (m === 'cash' || m === 'cash_on_delivery' || m === 'pay_in_store') return 'cash';
  if (m === 'card' || m === 'stripe' || m === 'mercadopago') return 'card';
  if (m === 'transfer' || m === 'bank_transfer') return 'transfer';
  return 'other';
}

function expandPaymentMethodFilter(filter: string): string[] {
  switch (filter) {
    case 'cash':
      return ['cash', 'cash_on_delivery', 'pay_in_store'];
    case 'card':
      return ['card', 'stripe', 'mercadopago'];
    case 'transfer':
      return ['transfer', 'bank_transfer'];
    case 'other':
      return ['other'];
    default:
      return [filter];
  }
}

function expandFulfillmentFilter(filter: string): string[] {
  if (filter === 'ready') return ['ready', 'ready_for_pickup'];
  if (filter === 'pending') return ['pending', 'pending_payment', 'confirmed'];
  return [filter];
}

function parseDateBound(raw: unknown, endOfDay: boolean): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  return endOfDay ? `${trimmed}T23:59:59.999Z` : `${trimmed}T00:00:00.000Z`;
}

/**
 * GET /api/admin/orders
 * Listado de órdenes del tenant con filtros combinables.
 */
export async function listOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      res.json({ orders: [], total: 0 });
      return;
    }

    const paymentStatus =
      typeof req.query.payment_status === 'string' ? req.query.payment_status.trim().toLowerCase() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
    const paymentMethod =
      typeof req.query.payment_method === 'string' ? req.query.payment_method.trim().toLowerCase() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const fromIso = parseDateBound(req.query.from, false);
    const toIso = parseDateBound(req.query.to, true);

    let query = supabase
      .from('orders')
      .select(
        'id, tenant_id, customer_id, order_number, status, payment_status, payment_method, fulfillment_method, customer_name, customer_email, customer_phone, currency, subtotal_cents, discount_cents, shipping_cents, total_cents, created_at, updated_at, paid_at, order_items(quantity)'
      )
      .eq('tenant_id', req.tenantId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (paymentStatus && paymentStatus !== 'all') {
      query = query.eq('payment_status', paymentStatus);
    }
    if (status && status !== 'all') {
      query = query.in('status', expandFulfillmentFilter(status));
    }
    if (paymentMethod && paymentMethod !== 'all') {
      query = query.in('payment_method', expandPaymentMethodFilter(paymentMethod));
    }
    if (fromIso) {
      query = query.gte('created_at', fromIso);
    }
    if (toIso) {
      query = query.lte('created_at', toIso);
    }

    const { data, error } = await query;
    if (error) {
      console.error('[AdminOrders] Error listando órdenes:', error);
      throw new AppError(500, 'ORDERS_LOAD_FAILED', 'No se pudieron cargar los pedidos', error.message);
    }

    let rows = (data ?? []) as Array<
      Record<string, unknown> & { order_items?: Array<{ quantity: number }> | null }
    >;

    if (q) {
      rows = rows.filter((o) => {
        const hay = `${o.order_number ?? ''} ${o.customer_name ?? ''} ${o.customer_email ?? ''} ${o.customer_phone ?? ''}`.toLowerCase();
        return hay.includes(q);
      });
    }

    const orders = rows.map(({ order_items, ...rest }) => {
      const itemsCount = (order_items ?? []).reduce(
        (acc, it) => acc + Number(it.quantity || 0),
        0
      );
      return {
        ...rest,
        payment_bucket: normalizePaymentBucket(String(rest.payment_method ?? '')),
        items_count: itemsCount,
      };
    });

    res.json({ orders, total: orders.length });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/admin/orders/:id
 * Detalle completo de una orden con sus items.
 */
export async function getOrderDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
    }

    const orderId = assertValidUuid(req.params.id, 'pedido');

    const { data: orderRow, error: orderErr } = await supabase
      .from('orders')
      .select('*')
      .eq('tenant_id', req.tenantId)
      .eq('id', orderId)
      .maybeSingle<Record<string, unknown>>();

    if (orderErr) {
      console.error('[AdminOrders] Error leyendo detalle de orden:', orderErr);
      throw new AppError(500, 'ORDER_LOAD_FAILED', 'No se pudo cargar el pedido', orderErr.message);
    }

    if (!orderRow) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Pedido no encontrado en esta tienda');
    }

    const { data: items, error: itemsErr } = await supabase
      .from('order_items')
      .select('*')
      .eq('tenant_id', req.tenantId)
      .eq('order_id', orderId)
      .order('created_at', { ascending: true });

    if (itemsErr) {
      throw new AppError(500, 'ORDER_ITEMS_LOAD_FAILED', 'No se pudieron cargar los productos del pedido', itemsErr.message);
    }

    res.json({
      order: {
        ...orderRow,
        payment_bucket: normalizePaymentBucket(String(orderRow.payment_method ?? '')),
        items: items ?? [],
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/admin/orders/:id
 * Actualiza payment_status (asignando paid_at=now() al marcar paid), payment_method y status de entrega.
 */
export async function updateOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
    }

    const orderId = assertValidUuid(req.params.id, 'pedido');

    const { data: existing, error: existErr } = await supabase
      .from('orders')
      .select('id, order_number, status, payment_status, payment_method, paid_at')
      .eq('tenant_id', req.tenantId)
      .eq('id', orderId)
      .maybeSingle<Record<string, unknown>>();

    if (existErr) {
      throw new AppError(500, 'ORDER_LOAD_FAILED', 'Error al consultar el pedido', existErr.message);
    }
    if (!existing) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Pedido no encontrado en esta tienda');
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: Record<string, unknown> = {};

    const nextPaymentStatus =
      typeof body.payment_status === 'string' ? body.payment_status.trim().toLowerCase() : undefined;
    const nextStatus =
      typeof body.status === 'string' ? body.status.trim().toLowerCase() : undefined;
    const nextPaymentMethod =
      typeof body.payment_method === 'string' ? body.payment_method.trim().toLowerCase() : undefined;

    if (nextPaymentStatus !== undefined) {
      if (!VALID_PAYMENT_STATUSES.has(nextPaymentStatus)) {
        throw new AppError(400, 'INVALID_PAYMENT_STATUS', 'Estatus de pago no válido');
      }
      patch.payment_status = nextPaymentStatus;
      if (nextPaymentStatus === 'paid' && !existing.paid_at) {
        patch.paid_at = new Date().toISOString();
      }
      if (nextPaymentStatus === 'paid' && !nextStatus && existing.status === 'pending_payment') {
        patch.status = 'confirmed';
      }
    }

    if (nextPaymentMethod !== undefined) {
      if (!VALID_PAYMENT_METHODS.has(nextPaymentMethod)) {
        throw new AppError(400, 'INVALID_PAYMENT_METHOD', 'Método de pago no válido');
      }
      patch.payment_method = nextPaymentMethod;
    }

    if (nextStatus !== undefined) {
      if (!VALID_FULFILLMENT_STATUSES.has(nextStatus)) {
        throw new AppError(400, 'INVALID_ORDER_STATUS', 'Estatus de entrega no válido');
      }
      patch.status = nextStatus;
      if (nextStatus === 'delivered' && !existing.review_token) {
        patch.review_token = crypto.randomBytes(16).toString('hex');
      }
      if (nextStatus === 'cancelled' && nextPaymentStatus === undefined && existing.payment_status === 'pending') {
        patch.payment_status = 'cancelled';
      }
    }

    if (typeof body.payment_reference === 'string') {
      patch.payment_reference = body.payment_reference.trim() || null;
    }

    if (Object.keys(patch).length === 0) {
      throw new AppError(400, 'EMPTY_UPDATE', 'No se enviaron campos válidos para actualizar');
    }

    const { data: updated, error: updateErr } = await supabase
      .from('orders')
      .update(patch)
      .eq('tenant_id', req.tenantId)
      .eq('id', orderId)
      .select('*')
      .single<Record<string, unknown>>();

    if (updateErr || !updated) {
      console.error('[AdminOrders] Error actualizando orden:', updateErr);
      throw new AppError(500, 'ORDER_UPDATE_FAILED', 'No se pudo actualizar el pedido', updateErr?.message);
    }

    await recordSecurityAudit({
      req,
      tenantId: req.tenantId,
      userId: req.adminUser?.userId,
      userEmail: req.adminUser?.email,
      userRole: req.adminUser?.role,
      scope: 'bm',
      action:
        nextPaymentStatus === 'paid' && existing.payment_status !== 'paid'
          ? 'bm.order.marked_paid'
          : 'bm.order.updated',
      targetId: orderId,
      details: {
        orderNumber: existing.order_number,
        patch,
      },
    });

    invalidateDashboardCache(req.tenantId);
    invalidateSalesMetricsCache(req.tenantId);

    res.json({
      order: {
        ...updated,
        payment_bucket: normalizePaymentBucket(String(updated.payment_method ?? '')),
      },
    });
  } catch (error) {
    next(error);
  }
}

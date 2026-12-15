import crypto from 'node:crypto';
import '../src/server/config/env.js';
import { getSupabaseAdminClient } from '../src/server/db/supabaseClient.js';

const SEED_MARKER = '[SEED_DEV_DASHBOARD]';
const SEED_EMAIL_DOMAIN = '@seed-dev.heccom.local';
const DEFAULT_TENANTS = ['probiosaludable', 'partnerco'];
const PROD_REF_GUARD = 'eqrwktndbytxsbwjneqt';

interface OrderBlueprint {
  label: string;
  createdDaysAgo: number;
  createdHour: number;
  paidDaysAgo: number | null; // null = pending
  paidHour?: number;
  paymentStatus: 'paid' | 'pending';
  paymentMethod: 'cash' | 'card' | 'transfer' | 'other';
  fulfillmentStatus: 'pending_payment' | 'pending' | 'preparing' | 'ready' | 'shipped' | 'delivered';
  fulfillmentMethod: 'pickup' | 'delivery';
  customerIndex: number;
  productSlots: Array<{ productOffset: number; qty: number }>;
}

const ORDER_BLUEPRINTS: OrderBlueprint[] = [
  // --- 5 órdenes pagadas HOY (combinando cash, card, transfer, other) ---
  {
    label: 'Pagada hoy - Efectivo (entregada)',
    createdDaysAgo: 0,
    createdHour: 10,
    paidDaysAgo: 0,
    paidHour: 10,
    paymentStatus: 'paid',
    paymentMethod: 'cash',
    fulfillmentStatus: 'delivered',
    fulfillmentMethod: 'pickup',
    customerIndex: 0,
    productSlots: [{ productOffset: 0, qty: 2 }],
  },
  {
    label: 'Pagada hoy - Tarjeta (preparando)',
    createdDaysAgo: 0,
    createdHour: 11,
    paidDaysAgo: 0,
    paidHour: 11,
    paymentStatus: 'paid',
    paymentMethod: 'card',
    fulfillmentStatus: 'preparing',
    fulfillmentMethod: 'delivery',
    customerIndex: 1,
    productSlots: [
      { productOffset: 1, qty: 1 },
      { productOffset: 2, qty: 2 },
    ],
  },
  {
    label: 'Pagada hoy - Transferencia (lista)',
    createdDaysAgo: 0,
    createdHour: 12,
    paidDaysAgo: 0,
    paidHour: 12,
    paymentStatus: 'paid',
    paymentMethod: 'transfer',
    fulfillmentStatus: 'ready',
    fulfillmentMethod: 'pickup',
    customerIndex: 2,
    productSlots: [{ productOffset: 0, qty: 1 }],
  },
  {
    label: 'Pagada hoy - Otro (pendiente entrega)',
    createdDaysAgo: 0,
    createdHour: 13,
    paidDaysAgo: 0,
    paidHour: 13,
    paymentStatus: 'paid',
    paymentMethod: 'other',
    fulfillmentStatus: 'pending',
    fulfillmentMethod: 'delivery',
    customerIndex: 3,
    productSlots: [{ productOffset: 3, qty: 1 }],
  },
  {
    label: 'Pagada hoy - Tarjeta (entregada)',
    createdDaysAgo: 0,
    createdHour: 15,
    paidDaysAgo: 0,
    paidHour: 15,
    paymentStatus: 'paid',
    paymentMethod: 'card',
    fulfillmentStatus: 'delivered',
    fulfillmentMethod: 'delivery',
    customerIndex: 4,
    productSlots: [
      { productOffset: 0, qty: 1 },
      { productOffset: 4, qty: 1 },
    ],
  },

  // --- 2 órdenes creadas AYER / ANTIER pero pagadas HOY (validan corte por paid_at) ---
  {
    label: 'Creada ayer, pagada HOY - Transferencia',
    createdDaysAgo: 1,
    createdHour: 18,
    paidDaysAgo: 0,
    paidHour: 9,
    paymentStatus: 'paid',
    paymentMethod: 'transfer',
    fulfillmentStatus: 'preparing',
    fulfillmentMethod: 'delivery',
    customerIndex: 1,
    productSlots: [{ productOffset: 1, qty: 2 }],
  },
  {
    label: 'Creada hace 2 días, pagada HOY - Efectivo',
    createdDaysAgo: 2,
    createdHour: 17,
    paidDaysAgo: 0,
    paidHour: 14,
    paymentStatus: 'paid',
    paymentMethod: 'cash',
    fulfillmentStatus: 'ready',
    fulfillmentMethod: 'pickup',
    customerIndex: 2,
    productSlots: [{ productOffset: 2, qty: 3 }],
  },

  // --- 7 órdenes pagadas en días previos (llenan gráfica 7 días y Este mes) ---
  {
    label: 'Pagada ayer - Transferencia',
    createdDaysAgo: 1,
    createdHour: 11,
    paidDaysAgo: 1,
    paidHour: 12,
    paymentStatus: 'paid',
    paymentMethod: 'transfer',
    fulfillmentStatus: 'delivered',
    fulfillmentMethod: 'delivery',
    customerIndex: 0,
    productSlots: [{ productOffset: 0, qty: 3 }],
  },
  {
    label: 'Pagada ayer - Efectivo',
    createdDaysAgo: 1,
    createdHour: 16,
    paidDaysAgo: 1,
    paidHour: 16,
    paymentStatus: 'paid',
    paymentMethod: 'cash',
    fulfillmentStatus: 'shipped',
    fulfillmentMethod: 'delivery',
    customerIndex: 3,
    productSlots: [{ productOffset: 3, qty: 2 }],
  },
  {
    label: 'Pagada hace 2 días - Tarjeta',
    createdDaysAgo: 2,
    createdHour: 13,
    paidDaysAgo: 2,
    paidHour: 13,
    paymentStatus: 'paid',
    paymentMethod: 'card',
    fulfillmentStatus: 'delivered',
    fulfillmentMethod: 'delivery',
    customerIndex: 4,
    productSlots: [
      { productOffset: 1, qty: 2 },
      { productOffset: 4, qty: 1 },
    ],
  },
  {
    label: 'Pagada hace 3 días - Transferencia',
    createdDaysAgo: 3,
    createdHour: 10,
    paidDaysAgo: 3,
    paidHour: 11,
    paymentStatus: 'paid',
    paymentMethod: 'transfer',
    fulfillmentStatus: 'delivered',
    fulfillmentMethod: 'pickup',
    customerIndex: 0,
    productSlots: [{ productOffset: 2, qty: 2 }],
  },
  {
    label: 'Pagada hace 4 días - Efectivo',
    createdDaysAgo: 4,
    createdHour: 14,
    paidDaysAgo: 4,
    paidHour: 14,
    paymentStatus: 'paid',
    paymentMethod: 'cash',
    fulfillmentStatus: 'delivered',
    fulfillmentMethod: 'pickup',
    customerIndex: 1,
    productSlots: [{ productOffset: 0, qty: 2 }],
  },
  {
    label: 'Pagada hace 5 días - Tarjeta',
    createdDaysAgo: 5,
    createdHour: 12,
    paidDaysAgo: 5,
    paidHour: 12,
    paymentStatus: 'paid',
    paymentMethod: 'card',
    fulfillmentStatus: 'delivered',
    fulfillmentMethod: 'delivery',
    customerIndex: 2,
    productSlots: [{ productOffset: 4, qty: 2 }],
  },
  {
    label: 'Pagada hace 8 días - Transferencia',
    createdDaysAgo: 8,
    createdHour: 15,
    paidDaysAgo: 8,
    paidHour: 15,
    paymentStatus: 'paid',
    paymentMethod: 'transfer',
    fulfillmentStatus: 'delivered',
    fulfillmentMethod: 'delivery',
    customerIndex: 3,
    productSlots: [
      { productOffset: 1, qty: 1 },
      { productOffset: 3, qty: 2 },
    ],
  },

  // --- 4 órdenes PENDIENTES de pago (prueban "Por cobrar" y "Marcar pagado") ---
  {
    label: 'Pendiente hoy - Transferencia',
    createdDaysAgo: 0,
    createdHour: 14,
    paidDaysAgo: null,
    paymentStatus: 'pending',
    paymentMethod: 'transfer',
    fulfillmentStatus: 'pending_payment',
    fulfillmentMethod: 'delivery',
    customerIndex: 0,
    productSlots: [{ productOffset: 0, qty: 2 }],
  },
  {
    label: 'Pendiente hoy - Efectivo',
    createdDaysAgo: 0,
    createdHour: 16,
    paidDaysAgo: null,
    paymentStatus: 'pending',
    paymentMethod: 'cash',
    fulfillmentStatus: 'pending_payment',
    fulfillmentMethod: 'pickup',
    customerIndex: 4,
    productSlots: [{ productOffset: 1, qty: 1 }],
  },
  {
    label: 'Pendiente ayer - Transferencia',
    createdDaysAgo: 1,
    createdHour: 19,
    paidDaysAgo: null,
    paymentStatus: 'pending',
    paymentMethod: 'transfer',
    fulfillmentStatus: 'pending_payment',
    fulfillmentMethod: 'delivery',
    customerIndex: 2,
    productSlots: [{ productOffset: 2, qty: 1 }],
  },
  {
    label: 'Pendiente hace 2 días - Efectivo',
    createdDaysAgo: 2,
    createdHour: 11,
    paidDaysAgo: null,
    paymentStatus: 'pending',
    paymentMethod: 'cash',
    fulfillmentStatus: 'pending_payment',
    fulfillmentMethod: 'pickup',
    customerIndex: 3,
    productSlots: [{ productOffset: 3, qty: 1 }],
  },
];

const SEED_CUSTOMERS = [
  { firstName: 'Sofía', lastName: 'Ramírez', phone: '3314567801', daysAgo: 0 },
  { firstName: 'Diego', lastName: 'Mendoza', phone: '3314567802', daysAgo: 1 },
  { firstName: 'Valeria', lastName: 'Castillo', phone: '3314567803', daysAgo: 2 },
  { firstName: 'Andrés', lastName: 'Morales', phone: '3314567804', daysAgo: 4 },
  { firstName: 'Camila', lastName: 'Herrera', phone: '3314567805', daysAgo: 6 },
];

function enforceDevOnlyGuard() {
  const nodeEnv = (process.env.NODE_ENV || '').trim().toLowerCase();
  const appEnv = (process.env.APP_ENV || '').trim().toLowerCase();
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim().toLowerCase();
  const bucket = (process.env.SUPABASE_STORAGE_BUCKET || '').trim().toLowerCase();
  const prodRef = (process.env.SUPABASE_PROJECT_REF_PROD || PROD_REF_GUARD).trim().toLowerCase();

  if (nodeEnv === 'production' || appEnv === 'production') {
    console.error('🛑 ABORTADO: Este script de seed está PROHIBIDO en producción (NODE_ENV/APP_ENV=production).');
    process.exit(1);
  }
  if (!supabaseUrl) {
    console.error('🛑 ABORTADO: SUPABASE_URL no está definido.');
    process.exit(1);
  }
  if (
    supabaseUrl.includes(PROD_REF_GUARD) ||
    (prodRef && supabaseUrl.includes(prodRef)) ||
    bucket.includes('prod')
  ) {
    console.error(
      `🛑 ABORTADO: Se detectó configuración de PRODUCCIÓN (${supabaseUrl} / bucket=${bucket}). Este script solo corre en heccom-dev.`
    );
    process.exit(1);
  }
}

function isoAtLocalOffset(daysAgo: number, hourLocal: number): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hourLocal, 15, 0, 0);
  // Si cayó en el futuro (ej. hoy a las 16h y son las 14h), ajústalo a hace unos minutos
  if (d.getTime() > now.getTime()) {
    return new Date(now.getTime() - 10 * 60 * 1000).toISOString();
  }
  return d.toISOString();
}

function parseCliArgs() {
  const args = process.argv.slice(2);
  const cleanOnly = args.includes('--clean');
  const tenantsFlag = args.find((a) => a.startsWith('--tenants='));
  let tenantSlugs = DEFAULT_TENANTS;

  if (tenantsFlag) {
    tenantSlugs = tenantsFlag
      .slice('--tenants='.length)
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  } else {
    const positional = args.filter((a) => !a.startsWith('--'));
    if (positional.length > 0) {
      tenantSlugs = positional
        .flatMap((p) => p.split(','))
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
    }
  }

  return { cleanOnly, tenantSlugs };
}

async function cleanTenantSeed(tenantId: string, tenantSlug: string) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) throw new Error('Supabase no configurado');

  const { data: seedOrders } = await supabase
    .from('orders')
    .select('id')
    .eq('tenant_id', tenantId)
    .ilike('notes', `%${SEED_MARKER}%`);

  const orderIds = (seedOrders ?? []).map((o) => String(o.id));
  if (orderIds.length > 0) {
    await supabase.from('order_items').delete().in('order_id', orderIds);
    await supabase.from('orders').delete().in('id', orderIds);
  }

  const { data: seedCustomers } = await supabase
    .from('customers')
    .select('id')
    .eq('tenant_id', tenantId)
    .ilike('email', `%${SEED_EMAIL_DOMAIN}`);

  const customerIds = (seedCustomers ?? []).map((c) => String(c.id));
  if (customerIds.length > 0) {
    await supabase.from('customer_sessions').delete().in('customer_id', customerIds);
    await supabase.from('customers').delete().in('id', customerIds);
  }

  console.log(
    `   🧹 [${tenantSlug}] Limpieza previa: ${orderIds.length} orden(es) y ${customerIds.length} cliente(s) ficticios eliminados.`
  );
}

async function seedTenant(tenantId: string, tenantSlug: string, currency: string) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) throw new Error('Supabase no configurado');

  // 1. Obtener productos activos comprables del tenant
  const { data: products, error: prodErr } = await supabase
    .from('products')
    .select('id, sku, name, product_type')
    .eq('tenant_id', tenantId)
    .eq('is_online', true)
    .neq('product_type', 'master')
    .order('created_at', { ascending: true })
    .limit(20);

  if (prodErr) throw new Error(`Error leyendo productos de ${tenantSlug}: ${prodErr.message}`);
  const catalog = (products ?? []) as Array<{
    id: string;
    sku: string;
    name: string;
    product_type: string;
  }>;

  if (catalog.length === 0) {
    console.warn(`   ⚠️  [${tenantSlug}] Sin productos activos; se omite.`);
    return;
  }

  // Obtener precios de pricebook_entries si existen
  const productIds = catalog.map((p) => p.id);
  const { data: priceRows } = await supabase
    .from('pricebook_entries')
    .select('product_id, price_cents')
    .eq('tenant_id', tenantId)
    .in('product_id', productIds);

  const priceByProduct = new Map<string, number>();
  for (const row of (priceRows ?? []) as Array<{ product_id: string; price_cents: number }>) {
    if (!priceByProduct.has(row.product_id) && Number(row.price_cents) > 0) {
      priceByProduct.set(row.product_id, Number(row.price_cents));
    }
  }

  // 2. Obtener siguiente consecutivo de customer_no del tenant
  const { data: existingCustomers } = await supabase
    .from('customers')
    .select('customer_no')
    .eq('tenant_id', tenantId);

  let maxCustNo = 0;
  for (const row of (existingCustomers ?? []) as Array<{ customer_no: string }>) {
    const num = Number.parseInt(String(row.customer_no || '').replace(/\D/g, ''), 10);
    if (Number.isFinite(num) && num > maxCustNo) maxCustNo = num;
  }

  // 3. Crear 5 clientes nuevos de prueba
  const seededCustomers: Array<{ id: string; name: string; email: string; phone: string }> = [];
  for (let i = 0; i < SEED_CUSTOMERS.length; i++) {
    const c = SEED_CUSTOMERS[i];
    maxCustNo += 1;
    const customerNo = String(maxCustNo).padStart(8, '0');
    const email = `cliente${i + 1}.${tenantSlug}${SEED_EMAIL_DOMAIN}`;
    const fullName = `${c.firstName} ${c.lastName}`;
    const createdAt = isoAtLocalOffset(c.daysAgo, 10 + i);

    const { data: insertedCust, error: custErr } = await supabase
      .from('customers')
      .insert({
        tenant_id: tenantId,
        customer_no: customerNo,
        enabled: true,
        first_name: c.firstName,
        last_name: c.lastName,
        name: fullName,
        email,
        phone: c.phone,
        password_hash: `scrypt:seed:${crypto.randomBytes(16).toString('hex')}`,
        role: 'customer',
        created_at: createdAt,
      })
      .select('id, name, email, phone')
      .single();

    if (custErr || !insertedCust) {
      throw new Error(`Error insertando cliente ${email}: ${custErr?.message}`);
    }
    seededCustomers.push(insertedCust as { id: string; name: string; email: string; phone: string });
  }

  // 4. Crear 18 órdenes usando el RPC real next_order_number
  let paidCount = 0;
  let pendingCount = 0;
  for (const bp of ORDER_BLUEPRINTS) {
    const { data: orderNumber, error: seqErr } = await supabase.rpc('next_order_number', {
      p_tenant_id: tenantId,
    });
    if (seqErr || !orderNumber) {
      throw new Error(`Error obteniendo next_order_number: ${seqErr?.message}`);
    }

    const cust = seededCustomers[bp.customerIndex % seededCustomers.length];
    const itemsToInsert = bp.productSlots.map((slot, idx) => {
      const prod = catalog[slot.productOffset % catalog.length];
      const unitPrice = priceByProduct.get(prod.id) ?? (49900 + idx * 15000);
      return {
        product_id: prod.id,
        sku: prod.sku,
        product_name: prod.name,
        quantity: slot.qty,
        unit_price_cents: unitPrice,
        line_total_cents: unitPrice * slot.qty,
      };
    });

    const subtotalCents = itemsToInsert.reduce((sum, it) => sum + it.line_total_cents, 0);
    const shippingCents = bp.fulfillmentMethod === 'delivery' && subtotalCents < 69900 ? 9900 : 0;
    const totalCents = subtotalCents + shippingCents;

    const createdAt = isoAtLocalOffset(bp.createdDaysAgo, bp.createdHour);
    const paidAt =
      bp.paidDaysAgo === null ? null : isoAtLocalOffset(bp.paidDaysAgo, bp.paidHour ?? 12);

    const { data: insertedOrder, error: orderErr } = await supabase
      .from('orders')
      .insert({
        tenant_id: tenantId,
        customer_id: cust.id,
        order_number: String(orderNumber),
        status: bp.fulfillmentStatus,
        payment_status: bp.paymentStatus,
        payment_method: bp.paymentMethod,
        fulfillment_method: bp.fulfillmentMethod,
        customer_name: cust.name,
        customer_email: cust.email,
        customer_phone: cust.phone,
        currency,
        subtotal_cents: subtotalCents,
        discount_cents: 0,
        shipping_cents: shippingCents,
        total_cents: totalCents,
        notes: `${SEED_MARKER} ${bp.label}`,
        created_at: createdAt,
        paid_at: paidAt,
      })
      .select('id')
      .single();

    if (orderErr || !insertedOrder) {
      throw new Error(`Error insertando orden ${orderNumber}: ${orderErr?.message}`);
    }

    const { error: itemsErr } = await supabase.from('order_items').insert(
      itemsToInsert.map((it) => ({
        tenant_id: tenantId,
        order_id: insertedOrder.id,
        ...it,
      }))
    );
    if (itemsErr) {
      throw new Error(`Error insertando items de ${orderNumber}: ${itemsErr.message}`);
    }

    if (bp.paymentStatus === 'paid') paidCount += 1;
    else pendingCount += 1;
  }

  // 5. Ajustar stock ATS de 3 productos activos a 0, 2 y 4 (Alertas de Stock Bajo / Agotado)
  const lowStockTargets = [0, 2, 4];
  const adjustedLowStock: string[] = [];
  for (let i = 0; i < Math.min(3, catalog.length); i++) {
    const prod = catalog[catalog.length - 1 - i]; // últimos 3 para no afectar productos principales
    const targetAts = lowStockTargets[i];
    const { error: invErr } = await supabase.from('inventory_records').upsert(
      {
        tenant_id: tenantId,
        product_id: prod.id,
        allocation: targetAts,
        reserved: 0,
        perpetual: false,
      },
      { onConflict: 'tenant_id,product_id' }
    );
    if (invErr) {
      throw new Error(`Error ajustando inventario de ${prod.sku}: ${invErr.message}`);
    }
    adjustedLowStock.push(`${prod.sku} (ATS=${targetAts})`);
  }

  console.log(
    `   ✅ [${tenantSlug}] Sembrado completo: ${ORDER_BLUEPRINTS.length} órdenes (${paidCount} pagadas, ${pendingCount} pendientes), ${seededCustomers.length} clientes nuevos, stock bajo en [${adjustedLowStock.join(', ')}].`
  );
}

async function main() {
  enforceDevOnlyGuard();
  const { cleanOnly, tenantSlugs } = parseCliArgs();

  console.log(
    `\n🌱 Heccom Dashboard Seed [DEV ONLY] · Modo: ${cleanOnly ? 'CLEAN (--clean)' : 'SEED'} · Tenants: ${tenantSlugs.join(', ')}`
  );
  console.log(`   Supabase: ${process.env.SUPABASE_URL}\n`);

  const supabase = getSupabaseAdminClient();
  if (!supabase) throw new Error('Supabase no configurado');

  const { data: tenants, error } = await supabase
    .from('tenants')
    .select('id, slug, name')
    .in('slug', tenantSlugs);

  if (error) throw new Error(`Error consultando tenants: ${error.message}`);
  if (!tenants || tenants.length === 0) {
    console.error(`❌ No se encontraron los tenants solicitados: ${tenantSlugs.join(', ')}`);
    process.exit(1);
  }

  for (const t of tenants) {
    await cleanTenantSeed(t.id, t.slug);
    if (!cleanOnly) {
      await seedTenant(t.id, t.slug, 'MXN');
    }
  }

  console.log('\n✨ Proceso terminado correctamente.\n');
}

main().catch((err) => {
  console.error('❌ Error en seed-dev-dashboard:', err);
  process.exit(1);
});

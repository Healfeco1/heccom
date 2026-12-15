import { randomUUID } from 'node:crypto';
import type { FulfillmentMethod, Order, OrderItem } from '../../shared/types/index.js';
import { isMockDataMode } from './runtimeMode.js';
import { getSupabaseAdminClient } from './supabaseClient.js';
import { AppError } from '../middlewares/errorHandler.js';

export interface StoredCartItem {
  id: string;
  productId: string;
  quantity: number;
}

export interface StoredCart {
  id: string;
  tenantId: string;
  sessionToken: string;
  appliedCoupons: string[];
  fulfillmentMethod: FulfillmentMethod | null;
  items: StoredCartItem[];
}

// Almacenamiento en memoria para modo mock (aislado por `${tenantId}:${sessionToken}`)
const mockCarts = new Map<string, StoredCart>();
const mockOrders = new Map<string, Order[]>();

function mockKey(tenantId: string, sessionToken: string): string {
  return `${tenantId}:${sessionToken}`;
}

export function getOrCreateMockCart(tenantId: string, sessionToken: string): StoredCart {
  const key = mockKey(tenantId, sessionToken);
  const existing = mockCarts.get(key);
  if (existing) return existing;

  const created: StoredCart = {
    id: randomUUID(),
    tenantId,
    sessionToken,
    appliedCoupons: [],
    fulfillmentMethod: null,
    items: [],
  };
  mockCarts.set(key, created);
  return created;
}

export async function getActiveCart(
  tenantId: string,
  sessionToken: string
): Promise<StoredCart> {
  if (isMockDataMode()) {
    return getOrCreateMockCart(tenantId, sessionToken);
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
  }

  const { data: existingCart, error: cartErr } = await supabase
    .from('carts')
    .select(
      'id, tenant_id, session_token, applied_coupons, fulfillment_method, cart_items(id, product_id, quantity, created_at)'
    )
    .eq('tenant_id', tenantId)
    .eq('session_token', sessionToken)
    .eq('status', 'active')
    .maybeSingle();

  if (cartErr) {
    throw new AppError(500, 'CART_LOAD_FAILED', 'Error al cargar el carrito', cartErr.message);
  }

  if (existingCart) {
    const embeddedItems = Array.isArray(existingCart.cart_items)
      ? ([...existingCart.cart_items] as Array<{
          id: string;
          product_id: string;
          quantity: number;
          created_at?: string;
        }>).sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')))
      : [];

    return {
      id: existingCart.id,
      tenantId: existingCart.tenant_id,
      sessionToken: existingCart.session_token,
      appliedCoupons: Array.isArray(existingCart.applied_coupons)
        ? (existingCart.applied_coupons as string[])
        : [],
      fulfillmentMethod: (existingCart.fulfillment_method ?? null) as FulfillmentMethod | null,
      items: embeddedItems.map((row) => ({
        id: row.id,
        productId: row.product_id,
        quantity: Number(row.quantity),
      })),
    };
  }

  let cartRow: {
    id: string;
    tenant_id: string;
    session_token: string;
    applied_coupons: unknown;
    fulfillment_method: unknown;
  } | null = null;
  if (!cartRow) {
    const { data: inserted, error: insertErr } = await supabase
      .from('carts')
      .insert({
        tenant_id: tenantId,
        session_token: sessionToken,
        applied_coupons: [],
        status: 'active',
      })
      .select('id, tenant_id, session_token, applied_coupons, fulfillment_method')
      .single();

    if (insertErr && insertErr.code === '23505') {
      // Ya existe una fila con (tenant_id, session_token): puede ser race condition o un carrito ya convertido/cerrado
      const { data: conflicting } = await supabase
        .from('carts')
        .select('id, tenant_id, session_token, applied_coupons, fulfillment_method, status')
        .eq('tenant_id', tenantId)
        .eq('session_token', sessionToken)
        .maybeSingle();

      if (conflicting && conflicting.status === 'active') {
        cartRow = conflicting;
      } else {
        if (conflicting) {
          // Archivar el session_token del carrito ya convertido/cerrado para permitir un nuevo carrito activo
          await supabase
            .from('carts')
            .update({
              session_token: `archived:${conflicting.id}:${sessionToken}`.slice(0, 250),
            })
            .eq('tenant_id', tenantId)
            .eq('id', conflicting.id);
        }

        const { data: retried, error: retryErr } = await supabase
          .from('carts')
          .insert({
            tenant_id: tenantId,
            session_token: sessionToken,
            applied_coupons: [],
            status: 'active',
          })
          .select('id, tenant_id, session_token, applied_coupons, fulfillment_method')
          .single();

        if (retryErr || !retried) {
          throw new AppError(
            500,
            'CART_CREATE_FAILED',
            'Error al inicializar el carrito',
            retryErr?.message
          );
        }
        cartRow = retried;
      }
    } else if (insertErr || !inserted) {
      throw new AppError(
        500,
        'CART_CREATE_FAILED',
        'Error al inicializar el carrito',
        insertErr?.message
      );
    } else {
      cartRow = inserted;
    }
  }

  // Carrito recién creado: no requiere consulta extra a cart_items
  return {
    id: cartRow.id,
    tenantId: cartRow.tenant_id,
    sessionToken: cartRow.session_token,
    appliedCoupons: Array.isArray(cartRow.applied_coupons)
      ? (cartRow.applied_coupons as string[])
      : [],
    fulfillmentMethod: (cartRow.fulfillment_method ?? null) as FulfillmentMethod | null,
    items: [],
  };
}

export async function upsertCartItem(
  cart: StoredCart,
  productId: string,
  quantity: number
): Promise<StoredCart> {
  if (isMockDataMode()) {
    const existing = cart.items.find((item) => item.productId === productId);
    if (quantity <= 0) {
      cart.items = cart.items.filter((item) => item.productId !== productId);
    } else if (existing) {
      existing.quantity = quantity;
    } else {
      cart.items.push({ id: randomUUID(), productId, quantity });
    }
    return cart;
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
  }

  if (quantity <= 0) {
    const { error } = await supabase
      .from('cart_items')
      .delete()
      .eq('tenant_id', cart.tenantId)
      .eq('cart_id', cart.id)
      .eq('product_id', productId);

    if (error) {
      throw new AppError(500, 'CART_ITEM_DELETE_FAILED', 'No se pudo eliminar el producto del carrito', error.message);
    }
  } else {
    const { error } = await supabase.from('cart_items').upsert(
      {
        tenant_id: cart.tenantId,
        cart_id: cart.id,
        product_id: productId,
        quantity,
      },
      { onConflict: 'tenant_id,cart_id,product_id' }
    );

    if (error) {
      throw new AppError(500, 'CART_ITEM_UPSERT_FAILED', 'No se pudo actualizar el carrito', error.message);
    }
  }

  return getActiveCart(cart.tenantId, cart.sessionToken);
}

export async function saveCartCoupons(
  cart: StoredCart,
  couponCodes: string[]
): Promise<StoredCart> {
  const unique = Array.from(new Set(couponCodes.map((c) => c.trim().toUpperCase()).filter(Boolean)));

  if (isMockDataMode()) {
    cart.appliedCoupons = unique;
    return cart;
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
  }

  const { error } = await supabase
    .from('carts')
    .update({ applied_coupons: unique })
    .eq('tenant_id', cart.tenantId)
    .eq('id', cart.id);

  if (error) {
    throw new AppError(500, 'CART_COUPON_UPDATE_FAILED', 'No se pudo actualizar el cupón del carrito', error.message);
  }

  return { ...cart, appliedCoupons: unique };
}

const inFlightCheckoutCarts = new Set<string>();

/**
 * Bloquea y convierte el carrito de forma atómica ANTES de descontar stock o crear la orden.
 * Impide race conditions por doble clic simultáneo en /api/checkout/place-order.
 */
export async function claimCartForCheckout(cart: StoredCart): Promise<boolean> {
  const lockKey = `${cart.tenantId}:${cart.id}`;
  if (inFlightCheckoutCarts.has(lockKey)) {
    return false;
  }
  inFlightCheckoutCarts.add(lockKey);

  try {
    if (isMockDataMode()) {
      return cart.items.length > 0;
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) return true;

    const convertedToken = `converted:${cart.id}:${cart.sessionToken}`.slice(0, 250);
    const { data, error } = await supabase
      .from('carts')
      .update({
        status: 'converted',
        session_token: convertedToken,
      })
      .eq('tenant_id', cart.tenantId)
      .eq('id', cart.id)
      .eq('status', 'active')
      .select('id')
      .maybeSingle();

    if (error || !data) {
      inFlightCheckoutCarts.delete(lockKey);
      return false;
    }

    return true;
  } catch (err) {
    inFlightCheckoutCarts.delete(lockKey);
    throw err;
  }
}

/**
 * Revierte el lock del carrito si falla la reserva de stock o la persistencia de la orden.
 */
export async function releaseCartFromCheckout(cart: StoredCart): Promise<void> {
  const lockKey = `${cart.tenantId}:${cart.id}`;
  inFlightCheckoutCarts.delete(lockKey);

  if (isMockDataMode()) return;
  const supabase = getSupabaseAdminClient();
  if (!supabase) return;

  await supabase
    .from('carts')
    .update({
      status: 'active',
      session_token: cart.sessionToken,
    })
    .eq('tenant_id', cart.tenantId)
    .eq('id', cart.id);
}

export async function clearCartAfterCheckout(cart: StoredCart): Promise<void> {
  const lockKey = `${cart.tenantId}:${cart.id}`;
  inFlightCheckoutCarts.delete(lockKey);

  if (isMockDataMode()) {
    cart.items = [];
    cart.appliedCoupons = [];
    cart.fulfillmentMethod = null;
    return;
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) return;

  await supabase
    .from('cart_items')
    .delete()
    .eq('tenant_id', cart.tenantId)
    .eq('cart_id', cart.id);

  await supabase
    .from('carts')
    .update({
      applied_coupons: [],
      status: 'converted',
      session_token: `converted:${cart.id}:${cart.sessionToken}`.slice(0, 250),
    })
    .eq('tenant_id', cart.tenantId)
    .eq('id', cart.id);
}

export async function persistOrder(
  order: Order,
  items: OrderItem[]
): Promise<Order> {
  if (isMockDataMode()) {
    const stored: Order = { ...order, items };
    const list = mockOrders.get(order.tenant_id) ?? [];
    list.unshift(stored);
    mockOrders.set(order.tenant_id, list);
    return stored;
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new AppError(503, 'DATABASE_NOT_CONFIGURED', 'Supabase no está configurado');
  }

  const { data: insertedOrder, error: orderErr } = await supabase
    .from('orders')
    .insert({
      id: order.id,
      tenant_id: order.tenant_id,
      order_number: order.order_number,
      status: order.status,
      payment_status: order.payment_status,
      payment_method: order.payment_method,
      fulfillment_method: order.fulfillment_method,
      customer_name: order.customer_name,
      customer_email: order.customer_email,
      customer_phone: order.customer_phone,
      shipping_address: order.shipping_address,
      currency: order.currency,
      subtotal_cents: order.subtotal_cents,
      discount_cents: order.discount_cents,
      shipping_cents: order.shipping_cents,
      total_cents: order.total_cents,
      applied_coupons: order.applied_coupons ?? [],
      notes: order.notes,
    })
    .select('*')
    .single();

  if (orderErr || !insertedOrder) {
    throw new AppError(500, 'ORDER_CREATE_FAILED', 'No se pudo registrar la orden', orderErr?.message);
  }

  const { error: itemsErr } = await supabase.from('order_items').insert(
    items.map((item) => ({
      id: item.id,
      tenant_id: order.tenant_id,
      order_id: order.id,
      product_id: item.product_id,
      sku: item.sku,
      product_name: item.product_name,
      quantity: item.quantity,
      unit_price_cents: item.unit_price_cents,
      line_total_cents: item.line_total_cents,
      variation_attributes: item.variation_attributes ?? {},
    }))
  );

  if (itemsErr) {
    throw new AppError(
      500,
      'ORDER_ITEMS_CREATE_FAILED',
      'No se pudieron guardar los productos de la orden',
      itemsErr.message
    );
  }

  return { ...(insertedOrder as Order), items };
}

export function getMockOrdersForTenant(tenantId: string): Order[] {
  return mockOrders.get(tenantId) ?? [];
}

/**
 * Vincula órdenes previas hechas como guest (mismo correo y tenant) al customerId recién registrado.
 */
export function linkGuestOrdersToCustomer(
  tenantId: string,
  email: string,
  customerId: string
): number {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return 0;
  const list = mockOrders.get(tenantId) ?? [];
  let linked = 0;
  for (const order of list) {
    if (!order.customer_id && order.customer_email?.trim().toLowerCase() === normalized) {
      order.customer_id = customerId;
      linked += 1;
    }
  }
  return linked;
}

export function listOrdersByCustomer(
  tenantId: string,
  customerId: string,
  email?: string
): Order[] {
  const normalized = email?.trim().toLowerCase() ?? '';
  const list = mockOrders.get(tenantId) ?? [];
  return list
    .filter(
      (o) =>
        o.customer_id === customerId ||
        (Boolean(normalized) && o.customer_email?.trim().toLowerCase() === normalized)
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function countOrdersByCustomer(
  tenantId: string,
  customerId: string,
  email?: string
): number {
  return listOrdersByCustomer(tenantId, customerId, email).length;
}

export function findOrderForTracking(
  tenantId: string,
  orderNumber: string,
  email: string
): Order | null {
  const cleanNum = orderNumber.trim().toUpperCase();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanNum || !cleanEmail) return null;
  const list = mockOrders.get(tenantId) ?? [];
  return (
    list.find(
      (o) =>
        o.order_number.trim().toUpperCase() === cleanNum &&
        o.customer_email?.trim().toLowerCase() === cleanEmail
    ) ?? null
  );
}

const mockOrderSeqByTenant = new Map<string, number>();

/**
 * Genera el siguiente número de orden consecutivo atómico para el tenant
 * llamando al RPC `public.next_order_number(p_tenant_id)` en Supabase.
 * Formato: `ORD-YYYY-000001`, `ORD-YYYY-000002`, etc.
 */
export async function generateOrderNumber(tenantId: string): Promise<string> {
  if (!isMockDataMode()) {
    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      throw new AppError(
        503,
        'DATABASE_NOT_CONFIGURED',
        'Supabase no está configurado para generar el consecutivo de orden'
      );
    }

    const { data, error } = await supabase.rpc('next_order_number', {
      p_tenant_id: tenantId,
    });

    if (error || typeof data !== 'string' || !data.trim()) {
      console.error('[CartRepo] Error en RPC next_order_number:', error);
      throw new AppError(
        500,
        'ORDER_NUMBER_FAILED',
        'No se pudo generar el consecutivo de la orden',
        error?.message
      );
    }

    return data.trim();
  }

  // Fallback consecutivo en memoria solo para DEV_MOCK_TENANT=true
  const next = (mockOrderSeqByTenant.get(tenantId) ?? 0) + 1;
  mockOrderSeqByTenant.set(tenantId, next);
  const year = new Date().getUTCFullYear();
  return `ORD-${year}-${String(next).padStart(6, '0')}`;
}

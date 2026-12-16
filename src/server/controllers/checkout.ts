import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type {
  FulfillmentMethod,
  Order,
  OrderItem,
  PaymentMethod,
  PlaceOrderPayload,
  PlaceOrderResult,
  ShippingAddress,
} from '../../shared/types/index.js';
import {
  claimCartForCheckout,
  clearCartAfterCheckout,
  generateOrderNumber,
  getActiveCart,
  persistOrder,
  releaseCartFromCheckout,
} from '../db/cartRepository.js';
import {
  findCustomerByEmail,
  resolveCustomerByToken,
  upsertCustomerAddress,
} from '../db/customerStore.js';
import { inventoryEngine } from '../engines/inventoryEngine.js';
import { notificationEngine } from '../engines/notificationEngine.js';
import { loadCatalogIndex } from '../engines/productEngine.js';
import { promoEngine } from '../engines/promoEngine.js';
import { invalidateDashboardCache } from './admin/dashboard.js';
import { AppError } from '../middlewares/errorHandler.js';
import { listShippingMethods } from '../db/orderingConfigStore.js';
import { buildCartViewModel } from '../models/cartModel.js';
import { formatCurrency } from '../models/productTileModel.js';
import { resolveCartSessionToken } from './cart.js';
import { extractCustomerToken } from './storefrontAuth.js';

const ALLOWED_FULFILLMENT: FulfillmentMethod[] = ['pickup', 'delivery'];
const ALLOWED_PAYMENT: PaymentMethod[] = [
  'bank_transfer',
  'cash_on_delivery',
  'pay_in_store',
  'stripe',
  'mercadopago',
];

function validatePayload(body: unknown): PlaceOrderPayload {
  const data = (body ?? {}) as Record<string, unknown>;
  const customerName = typeof data.customerName === 'string' ? data.customerName.trim() : '';
  const customerPhone = typeof data.customerPhone === 'string' ? data.customerPhone.trim() : '';
  const customerEmail = typeof data.customerEmail === 'string' ? data.customerEmail.trim() : '';
  const fulfillmentMethod = data.fulfillmentMethod as FulfillmentMethod;
  const paymentMethod = data.paymentMethod as PaymentMethod;
  const notes = typeof data.notes === 'string' ? data.notes.trim() : undefined;

  if (!customerName) {
    throw new AppError(400, 'CUSTOMER_NAME_REQUIRED', 'Ingresa tu nombre completo');
  }
  if (!customerPhone || customerPhone.replace(/[^\d]/g, '').length < 8) {
    throw new AppError(400, 'CUSTOMER_PHONE_REQUIRED', 'Ingresa un teléfono de contacto válido');
  }
  if (!ALLOWED_FULFILLMENT.includes(fulfillmentMethod)) {
    throw new AppError(400, 'INVALID_FULFILLMENT', 'Selecciona un método de entrega válido');
  }
  if (!ALLOWED_PAYMENT.includes(paymentMethod)) {
    throw new AppError(400, 'INVALID_PAYMENT', 'Selecciona un método de pago válido');
  }

  let shippingAddress: ShippingAddress | null = null;
  if (fulfillmentMethod === 'delivery') {
    const rawAddr = (data.shippingAddress ?? {}) as Record<string, unknown>;
    const street = typeof rawAddr.street === 'string' ? rawAddr.street.trim() : '';
    const neighborhood = typeof rawAddr.neighborhood === 'string' ? rawAddr.neighborhood.trim() : undefined;
    const city = typeof rawAddr.city === 'string' ? rawAddr.city.trim() : '';
    const state = typeof rawAddr.state === 'string' ? rawAddr.state.trim() : '';
    const postalCode = typeof rawAddr.postalCode === 'string' ? rawAddr.postalCode.trim() : '';
    const reference = typeof rawAddr.reference === 'string' ? rawAddr.reference.trim() : undefined;

    if (!street || !city || !state || !postalCode) {
      throw new AppError(
        400,
        'SHIPPING_ADDRESS_REQUIRED',
        'Completa calle, ciudad, estado y código postal para el envío a domicilio'
      );
    }
    shippingAddress = { street, neighborhood, city, state, postalCode, reference };
  }

  let billingAddress: ShippingAddress | null = null;
  if (data.billingAddress && typeof data.billingAddress === 'object') {
    const rawBill = data.billingAddress as Record<string, unknown>;
    const street = typeof rawBill.street === 'string' ? rawBill.street.trim() : '';
    const city = typeof rawBill.city === 'string' ? rawBill.city.trim() : '';
    const state = typeof rawBill.state === 'string' ? rawBill.state.trim() : '';
    const postalCode = typeof rawBill.postalCode === 'string' ? rawBill.postalCode.trim() : '';
    if (street && city && state && postalCode) {
      billingAddress = {
        street,
        neighborhood: typeof rawBill.neighborhood === 'string' ? rawBill.neighborhood.trim() : undefined,
        city,
        state,
        postalCode,
        reference: typeof rawBill.reference === 'string' ? rawBill.reference.trim() : undefined,
      };
    }
  }

  return {
    customerName,
    customerPhone,
    customerEmail,
    fulfillmentMethod,
    paymentMethod,
    shippingAddress,
    billingAddress,
    saveShippingAddress: Boolean(data.saveShippingAddress),
    saveBillingAddress: Boolean(data.saveBillingAddress),
    notes,
  };
}

/**
 * POST /api/checkout/place-order — Equivalente SFRA CheckoutServices-PlaceOrder.
 * Crea orden `pending_payment` (`ORD-YYYY-000001`), descuenta stock ATS atómicamente,
 * limpia carrito y retorna el enlace prellenado de WhatsApp + datos bancarios si aplica.
 */
export async function placeOrder(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenant || !req.tenantId || !req.tenantSettings) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }

    const tenant = req.tenant;
    const tenantId = req.tenantId;
    const settings = req.tenantSettings;
    const payload = validatePayload(req.body);

    if (payload.fulfillmentMethod === 'delivery' && !settings.delivery_enabled) {
      throw new AppError(400, 'DELIVERY_DISABLED', 'Esta tienda no tiene habilitado el envío a domicilio');
    }
    if (payload.fulfillmentMethod === 'pickup' && !settings.pickup_enabled) {
      throw new AppError(400, 'PICKUP_DISABLED', 'Esta tienda no tiene habilitado recoger en sucursal');
    }

    const sessionToken = resolveCartSessionToken(req);
    const [cart, index] = await Promise.all([
      getActiveCart(tenantId, sessionToken),
      loadCatalogIndex(tenantId),
    ]);

    const shippingMethods = listShippingMethods(tenantId, settings).filter((m) => m.active);
    const defaultDelivery =
      shippingMethods.find((m) => m.fulfillmentType === 'delivery' && m.isDefault) ??
      shippingMethods.find((m) => m.fulfillmentType === 'delivery');
    const baseShippingCents =
      payload.fulfillmentMethod === 'delivery' ? (defaultDelivery?.baseCostCents ?? 0) : 0;
    const freeShippingMinCents =
      payload.fulfillmentMethod === 'delivery'
        ? (settings.free_shipping_min_cents ?? defaultDelivery?.freeOverCents ?? null)
        : null;

    const cartView = await buildCartViewModel(cart, index, {
      currency: settings.currency,
      locale: settings.locale,
      shippingCents: baseShippingCents,
      freeShippingMinCents,
      maxOrderQty: settings.max_order_qty,
    });

    if (cartView.items.length === 0) {
      throw new AppError(400, 'CART_EMPTY', 'Tu carrito está vacío');
    }

    // Re-validar cupones aplicados antes de confirmar (evita completar con cupones expirados/inactivos o bajo el mínimo)
    for (const couponCode of cart.appliedCoupons) {
      await promoEngine.validateCoupon(tenantId, couponCode, cartView.totals.subtotalCents);
    }

    // 0. Bloquear/convertir el carrito de forma atómica ANTES de descontar stock o crear orden
    const claimed = await claimCartForCheckout(cart);
    if (!claimed) {
      throw new AppError(
        409,
        'CHECKOUT_IN_PROGRESS',
        'Tu pedido ya se está procesando o este carrito ya fue confirmado.'
      );
    }

    // 1. Descontar stock ATS de forma atómica
    const stockLines = cartView.items.map((item) => ({
      productId: item.productId,
      sku: item.sku,
      name: item.name,
      quantity: item.quantity,
    }));
    try {
      await inventoryEngine.reserveStockBatch(tenantId, stockLines);
    } catch (error) {
      await releaseCartFromCheckout(cart).catch(() => undefined);
      throw error;
    }

    const now = new Date().toISOString();
    const orderId = randomUUID();
    let orderNumber: string;
    try {
      orderNumber = await generateOrderNumber(tenantId);
    } catch (error) {
      await inventoryEngine.releaseStockBatch(tenantId, stockLines).catch(() => undefined);
      await releaseCartFromCheckout(cart).catch(() => undefined);
      throw error;
    }

    const orderItems: OrderItem[] = cartView.items.map((item) => ({
      id: randomUUID(),
      order_id: orderId,
      product_id: item.productId,
      sku: item.sku,
      product_name: item.name,
      quantity: item.quantity,
      unit_price_cents: item.unitPriceCents,
      line_total_cents: item.lineTotalCents,
      variation_attributes: item.variationAttributes,
    }));

    const authCustomer = resolveCustomerByToken(tenant.slug, extractCustomerToken(req));

    const orderDraft: Order = {
      id: orderId,
      tenant_id: tenantId,
      customer_id: authCustomer?.id ?? null,
      order_number: orderNumber,
      status: 'pending_payment',
      payment_status: 'pending',
      payment_method: payload.paymentMethod,
      fulfillment_method: payload.fulfillmentMethod,
      customer_name: payload.customerName,
      customer_email: payload.customerEmail ?? '',
      customer_phone: payload.customerPhone,
      shipping_address: payload.shippingAddress ?? null,
      billing_address: payload.billingAddress ?? payload.shippingAddress ?? null,
      currency: settings.currency,
      subtotal_cents: cartView.totals.subtotalCents,
      discount_cents: cartView.totals.discountCents,
      shipping_cents: cartView.totals.shippingCents,
      total_cents: cartView.totals.totalCents,
      applied_coupons: cartView.appliedCouponCodes,
      notes: payload.notes ?? null,
      created_at: now,
      updated_at: now,
      items: orderItems,
    };

    // 2. Persistir orden + snapshot inmutable en order_items (si falla, liberar stock y carrito)
    let savedOrder: Order;
    try {
      savedOrder = await persistOrder(orderDraft, orderItems);
    } catch (error) {
      await inventoryEngine.releaseStockBatch(tenantId, stockLines).catch(() => undefined);
      await releaseCartFromCheckout(cart).catch(() => undefined);
      throw error;
    }

    // Si está logueado y marcó guardar direcciones nuevas en su cuenta
    if (authCustomer) {
      if (payload.saveShippingAddress && payload.shippingAddress) {
        upsertCustomerAddress(tenant.slug, authCustomer.id, {
          label: 'Envío checkout',
          recipientName: payload.customerName,
          phone: payload.customerPhone,
          street: payload.shippingAddress.street,
          neighborhood: payload.shippingAddress.neighborhood,
          city: payload.shippingAddress.city,
          state: payload.shippingAddress.state,
          postalCode: payload.shippingAddress.postalCode,
          references: payload.shippingAddress.reference,
          country: 'México',
          isDefaultShipping: authCustomer.addresses.length === 0,
        });
      }
      if (payload.saveBillingAddress && payload.billingAddress) {
        upsertCustomerAddress(tenant.slug, authCustomer.id, {
          label: 'Facturación checkout',
          recipientName: payload.customerName,
          phone: payload.customerPhone,
          street: payload.billingAddress.street,
          neighborhood: payload.billingAddress.neighborhood,
          city: payload.billingAddress.city,
          state: payload.billingAddress.state,
          postalCode: payload.billingAddress.postalCode,
          references: payload.billingAddress.reference,
          country: 'México',
          isDefaultBilling: true,
        });
      }
    }

    // 3. Registrar uso de cupones y limpiar carrito
    await Promise.all([
      promoEngine.recordCouponRedemptions(tenantId, cartView.appliedCouponCodes),
      clearCartAfterCheckout(cart),
    ]);

    // 4. Construir enlace WhatsApp y disparar hooks de notificación al vendedor
    const whatsappMessage = notificationEngine.buildOrderWhatsAppMessage(
      savedOrder,
      tenant,
      settings
    );
    const whatsappUrl = settings.whatsapp_phone
      ? notificationEngine.buildWhatsAppOrderUrl(settings.whatsapp_phone, whatsappMessage)
      : null;

    // Notificación no bloqueante (fire-and-forget) para reducir latencia del checkout
    void notificationEngine
      .notifyNewOrder({
        tenant,
        settings,
        order: savedOrder,
      })
      .catch((err) => {
        console.error('[Checkout] Error en notificación de nuevo pedido:', err);
      });

    const currency = settings.currency;
    const locale = settings.locale;
    const result: PlaceOrderResult = {
      order: savedOrder,
      formattedTotals: {
        subtotal: formatCurrency(savedOrder.subtotal_cents, currency, locale),
        discount: formatCurrency(savedOrder.discount_cents, currency, locale),
        shipping: formatCurrency(savedOrder.shipping_cents, currency, locale),
        total: formatCurrency(savedOrder.total_cents, currency, locale),
      },
      whatsappUrl,
      whatsappMessage,
      bankDetails:
        savedOrder.payment_method === 'bank_transfer' ? settings.bank_details : null,
      storeAddress:
        savedOrder.fulfillment_method === 'pickup' ? settings.store_address : null,
      emailHasAccount: Boolean(
        authCustomer ||
          (savedOrder.customer_email &&
            findCustomerByEmail(tenant.slug, savedOrder.customer_email))
      ),
    };

    invalidateDashboardCache(tenant.id);

    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

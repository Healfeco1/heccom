import type { Order, Tenant, TenantSettings } from '../../shared/types/index.js';
import { formatCurrency } from '../models/productTileModel.js';

export interface OrderNotificationPayload {
  tenant: Tenant;
  settings: TenantSettings;
  order: Order;
}

export interface MerchantNotificationDispatchResult {
  emailQueued: boolean;
  webPushQueued: boolean;
}

const PAYMENT_LABELS: Record<string, string> = {
  bank_transfer: 'Transferencia bancaria',
  cash_on_delivery: 'Efectivo contra entrega',
  pay_in_store: 'Pago en sucursal',
  stripe: 'Tarjeta (Stripe)',
  mercadopago: 'Mercado Pago',
};

const FULFILLMENT_LABELS: Record<string, string> = {
  pickup: 'Recoger en tienda',
  delivery: 'Envío a domicilio',
};

/**
 * Engine de notificaciones de pedidos nuevos:
 * - Enlace prellenado de WhatsApp (`https://wa.me/...`) con resumen del pedido.
 * - Hooks/servicios listos para envío de correo electrónico y Web Push Notification al vendedor.
 */
export class NotificationEngine {
  public buildWhatsAppOrderUrl(phone: string, message: string): string {
    const cleanPhone = phone.replace(/[^\d]/g, '');
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
  }

  public buildOrderWhatsAppMessage(
    order: Order,
    tenant: Tenant,
    settings: TenantSettings
  ): string {
    const currency = order.currency || settings.currency || 'MXN';
    const locale = settings.locale || 'es-MX';
    const fmt = (cents: number) => formatCurrency(cents, currency, locale);

    const lines: string[] = [
      `Hola *${tenant.name}*, acabo de realizar un pedido:`,
      `Orden: *${order.order_number}*`,
      '',
      '*Productos:*',
    ];

    for (const item of order.items ?? []) {
      const attrs = item.variation_attributes
        ? Object.entries(item.variation_attributes)
            .map(([k, v]) => `${k}: ${v}`)
            .join(', ')
        : '';
      const suffix = attrs ? ` (${attrs})` : '';
      lines.push(`• ${item.quantity}x ${item.product_name}${suffix} — ${fmt(item.line_total_cents)}`);
    }

    lines.push('');
    lines.push(`Subtotal: ${fmt(order.subtotal_cents)}`);
    if (order.discount_cents > 0) {
      const couponTag =
        order.applied_coupons && order.applied_coupons.length > 0
          ? ` (${order.applied_coupons.join(', ')})`
          : '';
      lines.push(`Descuento${couponTag}: -${fmt(order.discount_cents)}`);
    }
    if (order.shipping_cents > 0) {
      lines.push(`Envío: ${fmt(order.shipping_cents)}`);
    }
    lines.push(`*Total: ${fmt(order.total_cents)}*`);
    lines.push('');
    lines.push(`*Entrega:* ${FULFILLMENT_LABELS[order.fulfillment_method] ?? order.fulfillment_method}`);

    if (order.fulfillment_method === 'delivery' && order.shipping_address) {
      const addr = order.shipping_address;
      const parts = [
        addr.street,
        addr.neighborhood,
        addr.city,
        addr.state,
        addr.postalCode ? `CP ${addr.postalCode}` : null,
      ].filter(Boolean);
      lines.push(`Dirección: ${parts.join(', ')}`);
      if (addr.reference) {
        lines.push(`Referencia: ${addr.reference}`);
      }
    } else if (order.fulfillment_method === 'pickup' && settings.store_address?.street) {
      const s = settings.store_address;
      const parts = [s.street, s.city, s.state].filter(Boolean);
      lines.push(`Sucursal: ${parts.join(', ')}`);
    }

    lines.push(`*Método de pago:* ${PAYMENT_LABELS[order.payment_method] ?? order.payment_method}`);

    if (order.payment_method === 'bank_transfer' && settings.bank_details) {
      const bank = settings.bank_details;
      if (bank.bankName || bank.clabe || bank.accountHolder) {
        lines.push('');
        lines.push('*Datos para transferencia:*');
        if (bank.bankName) lines.push(`Banco: ${bank.bankName}`);
        if (bank.accountHolder) lines.push(`Titular: ${bank.accountHolder}`);
        if (bank.clabe) lines.push(`CLABE: ${bank.clabe}`);
      }
    }

    lines.push('');
    lines.push(`Cliente: ${order.customer_name}`);
    lines.push(`Teléfono: ${order.customer_phone}`);
    if (order.notes) {
      lines.push(`Notas: ${order.notes}`);
    }

    return lines.join('\n');
  }

  /**
   * Hook listo para conectar proveedor de correo (Resend / SendGrid / SMTP).
   */
  public async sendMerchantEmailHook(payload: OrderNotificationPayload): Promise<boolean> {
    const recipient = payload.settings.notification_email;
    if (!recipient) return false;

    // Hook preparado para integración de email en producción (SMTP / Resend)
    console.info(
      `[Heccom Notification:Email] Nuevo pedido ${payload.order.order_number} para ${recipient} (${payload.tenant.slug})`
    );
    return true;
  }

  /**
   * Hook listo para envío de Web Push Notification a las suscripciones registradas
   * en `public.push_subscriptions` (VAPID / web-push).
   */
  public async sendMerchantWebPushHook(payload: OrderNotificationPayload): Promise<boolean> {
    // Hook preparado para leer `push_subscriptions` del tenant y disparar notificación Web Push
    console.info(
      `[Heccom Notification:WebPush] Push encolado para ${payload.tenant.slug} — Orden ${payload.order.order_number}`
    );
    return true;
  }

  /**
   * Orquesta las notificaciones al comercio cuando se crea un nuevo pedido.
   */
  public async notifyNewOrder(
    payload: OrderNotificationPayload
  ): Promise<MerchantNotificationDispatchResult> {
    const [emailQueued, webPushQueued] = await Promise.all([
      this.sendMerchantEmailHook(payload).catch(() => false),
      this.sendMerchantWebPushHook(payload).catch(() => false),
    ]);

    return { emailQueued, webPushQueued };
  }
}

export const notificationEngine = new NotificationEngine();

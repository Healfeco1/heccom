import type {
  PaymentMethodConfig,
  ShippingMethodConfig,
  TenantSettings,
} from '../../shared/types/index.js';
import { getSeedTenantById } from './seedData.js';

interface TenantOrderingConfig {
  shippingMethods: ShippingMethodConfig[];
  paymentMethods: PaymentMethodConfig[];
}

const store = new Map<string, TenantOrderingConfig>();

function buildInitialConfig(_tenantId: string, settings?: TenantSettings): TenantOrderingConfig {
  const bank = settings?.bank_details ?? {};
  const pm = settings?.payment_methods;

  return {
    shippingMethods: [
      {
        id: 'standard',
        name: 'Envío Estándar',
        description: 'Entrega a domicilio en 2 a 4 días hábiles.',
        baseCostCents: 9900,
        freeOverCents: settings?.free_shipping_min_cents ?? 69900,
        estimatedTime: '2-4 días hábiles',
        fulfillmentType: 'delivery',
        active: settings?.delivery_enabled ?? true,
        isDefault: true,
      },
      {
        id: 'express',
        name: 'Envío Express',
        description: 'Entrega prioritaria al día siguiente o mismo día local.',
        baseCostCents: 16900,
        freeOverCents: null,
        estimatedTime: '24 horas',
        fulfillmentType: 'delivery',
        active: settings?.delivery_enabled ?? true,
        isDefault: false,
      },
      {
        id: 'pickup',
        name: 'Recoger en tienda',
        description: 'Recoge sin costo directamente en nuestra sucursal.',
        baseCostCents: 0,
        freeOverCents: 0,
        estimatedTime: 'Listo en 2 horas',
        fulfillmentType: 'pickup',
        active: settings?.pickup_enabled ?? true,
        isDefault: false,
      },
    ],
    paymentMethods: [
      {
        id: 'spei',
        name: 'Transferencia bancaria (SPEI)',
        type: 'spei',
        checkoutCode: 'bank_transfer',
        active: pm?.bank_transfer ?? true,
        instructions:
          bank.instructions || 'Envía tu comprobante por WhatsApp indicando tu número de orden.',
        bankDetails: {
          bankName: bank.bankName ?? '',
          accountHolder: bank.accountHolder ?? '',
          clabe: bank.clabe ?? '',
          instructions: bank.instructions ?? '',
        },
      },
      {
        id: 'cash_delivery',
        name: 'Efectivo contra entrega',
        type: 'cash',
        checkoutCode: 'cash_on_delivery',
        active: pm?.cash_on_delivery ?? true,
        instructions: 'Paga en efectivo al momento de recibir tu pedido.',
      },
      {
        id: 'pay_store',
        name: 'Pago en sucursal',
        type: 'cash',
        checkoutCode: 'pay_in_store',
        active: pm?.pay_in_store ?? true,
        instructions: 'Paga en efectivo o tarjeta al recoger tu pedido en tienda.',
      },
    ],
  };
}

function ensureOrderingConfig(tenantId: string, settings?: TenantSettings): TenantOrderingConfig {
  let entry = store.get(tenantId);
  if (!entry) {
    entry = buildInitialConfig(tenantId, settings);
    store.set(tenantId, entry);
  }
  return entry;
}

function syncTenantSettingsFromOrdering(tenantId: string, config: TenantOrderingConfig): void {
  const seed = getSeedTenantById(tenantId);
  if (!seed) return;

  seed.settings.delivery_enabled = config.shippingMethods.some(
    (m) => m.active && m.fulfillmentType === 'delivery'
  );
  seed.settings.pickup_enabled = config.shippingMethods.some(
    (m) => m.active && m.fulfillmentType === 'pickup'
  );

  const speiMethod = config.paymentMethods.find((m) => m.checkoutCode === 'bank_transfer');
  seed.settings.payment_methods.bank_transfer = Boolean(speiMethod?.active);
  seed.settings.payment_methods.cash_on_delivery = config.paymentMethods.some(
    (m) => m.active && m.checkoutCode === 'cash_on_delivery'
  );
  seed.settings.payment_methods.pay_in_store = config.paymentMethods.some(
    (m) => m.active && m.checkoutCode === 'pay_in_store'
  );
  seed.settings.payment_methods.stripe = config.paymentMethods.some(
    (m) => m.active && m.checkoutCode === 'stripe'
  );

  if (speiMethod?.bankDetails) {
    seed.settings.bank_details = {
      ...seed.settings.bank_details,
      ...speiMethod.bankDetails,
      instructions: speiMethod.instructions || speiMethod.bankDetails.instructions,
    };
  }
}

export function listShippingMethods(
  tenantId: string,
  settings?: TenantSettings
): ShippingMethodConfig[] {
  return [...ensureOrderingConfig(tenantId, settings).shippingMethods];
}

export function saveShippingMethod(
  tenantId: string,
  method: ShippingMethodConfig,
  settings?: TenantSettings
): ShippingMethodConfig[] {
  const cfg = ensureOrderingConfig(tenantId, settings);
  let next = [...cfg.shippingMethods];
  if (method.isDefault) {
    next = next.map((m) => ({ ...m, isDefault: false }));
  }
  const idx = next.findIndex((m) => m.id === method.id);
  if (idx >= 0) next[idx] = method;
  else next.push(method);
  cfg.shippingMethods = next;
  syncTenantSettingsFromOrdering(tenantId, cfg);
  return [...cfg.shippingMethods];
}

export function deleteShippingMethod(
  tenantId: string,
  id: string,
  settings?: TenantSettings
): ShippingMethodConfig[] | null {
  const cfg = ensureOrderingConfig(tenantId, settings);
  const before = cfg.shippingMethods.length;
  cfg.shippingMethods = cfg.shippingMethods.filter((m) => m.id !== id);
  if (cfg.shippingMethods.length === before) return null;
  syncTenantSettingsFromOrdering(tenantId, cfg);
  return [...cfg.shippingMethods];
}

export function listPaymentMethods(
  tenantId: string,
  settings?: TenantSettings
): PaymentMethodConfig[] {
  return [...ensureOrderingConfig(tenantId, settings).paymentMethods];
}

export function savePaymentMethod(
  tenantId: string,
  method: PaymentMethodConfig,
  settings?: TenantSettings
): PaymentMethodConfig[] {
  const cfg = ensureOrderingConfig(tenantId, settings);
  const next = [...cfg.paymentMethods];
  const idx = next.findIndex((m) => m.id === method.id);
  if (idx >= 0) next[idx] = method;
  else next.push(method);
  cfg.paymentMethods = next;
  syncTenantSettingsFromOrdering(tenantId, cfg);
  return [...cfg.paymentMethods];
}

export function deletePaymentMethod(
  tenantId: string,
  id: string,
  settings?: TenantSettings
): PaymentMethodConfig[] | null {
  const cfg = ensureOrderingConfig(tenantId, settings);
  const before = cfg.paymentMethods.length;
  cfg.paymentMethods = cfg.paymentMethods.filter((m) => m.id !== id);
  if (cfg.paymentMethods.length === before) return null;
  syncTenantSettingsFromOrdering(tenantId, cfg);
  return [...cfg.paymentMethods];
}

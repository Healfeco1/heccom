import type { NextFunction, Request, Response } from 'express';
import type {
  AdminPaymentKind,
  PaymentMethodConfig,
  ShippingMethodConfig,
} from '../../../shared/types/index.js';
import {
  deletePaymentMethod,
  deleteShippingMethod,
  listPaymentMethods,
  listShippingMethods,
  savePaymentMethod,
  saveShippingMethod,
} from '../../db/orderingConfigStore.js';
import { AppError } from '../../middlewares/errorHandler.js';
import { clearTenantCache } from '../../middlewares/tenantResolver.js';

function sanitizeId(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-');
}

export function getShippingMethods(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    res.json({ methods: listShippingMethods(req.tenantId, req.tenantSettings) });
  } catch (error) {
    next(error);
  }
}

export function upsertShippingMethod(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId || !req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const id = sanitizeId(req.params.id ?? body.id);
    const name = String(body.name ?? '').trim();
    if (!id) throw new AppError(400, 'ID_REQUIRED', 'El ID del método de envío es obligatorio');
    if (!name) throw new AppError(400, 'NAME_REQUIRED', 'El nombre del método de envío es obligatorio');

    const baseCostCents = Math.max(0, Math.round(Number(body.baseCostCents ?? 0) || 0));
    const freeOverCents =
      body.freeOverCents === null || body.freeOverCents === undefined || body.freeOverCents === ''
        ? null
        : Math.max(0, Math.round(Number(body.freeOverCents) || 0));

    const method: ShippingMethodConfig = {
      id,
      name,
      description: String(body.description ?? '').trim(),
      baseCostCents,
      freeOverCents,
      estimatedTime: String(body.estimatedTime ?? '').trim() || '2-4 días hábiles',
      fulfillmentType: body.fulfillmentType === 'pickup' ? 'pickup' : 'delivery',
      active: typeof body.active === 'boolean' ? body.active : true,
      isDefault: Boolean(body.isDefault),
    };

    const methods = saveShippingMethod(req.tenantId, method, req.tenantSettings);
    clearTenantCache(req.tenant.slug);
    res.status(req.method === 'POST' ? 201 : 200).json({ methods });
  } catch (error) {
    next(error);
  }
}

export function removeShippingMethod(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId || !req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const methods = deleteShippingMethod(req.tenantId, String(req.params.id ?? ''), req.tenantSettings);
    if (!methods) throw new AppError(404, 'SHIPPING_METHOD_NOT_FOUND', 'Método de envío no encontrado');
    clearTenantCache(req.tenant.slug);
    res.json({ deleted: true, methods });
  } catch (error) {
    next(error);
  }
}

export function getPaymentMethods(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    res.json({ methods: listPaymentMethods(req.tenantId, req.tenantSettings) });
  } catch (error) {
    next(error);
  }
}

export function upsertPaymentMethod(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId || !req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const id = sanitizeId(req.params.id ?? body.id);
    const name = String(body.name ?? '').trim();
    if (!id) throw new AppError(400, 'ID_REQUIRED', 'El ID del método de pago es obligatorio');
    if (!name) throw new AppError(400, 'NAME_REQUIRED', 'El nombre del método de pago es obligatorio');

    const type: AdminPaymentKind =
      body.type === 'spei' || body.type === 'card' ? body.type : 'cash';

    const checkoutCode: PaymentMethodConfig['checkoutCode'] =
      body.checkoutCode === 'bank_transfer' ||
      body.checkoutCode === 'cash_on_delivery' ||
      body.checkoutCode === 'pay_in_store' ||
      body.checkoutCode === 'stripe' ||
      body.checkoutCode === 'mercadopago'
        ? body.checkoutCode
        : type === 'spei'
          ? 'bank_transfer'
          : type === 'card'
            ? 'stripe'
            : id.includes('store') || id.includes('sucursal')
              ? 'pay_in_store'
              : 'cash_on_delivery';

    const rawBank = (body.bankDetails ?? {}) as Record<string, unknown>;
    const method: PaymentMethodConfig = {
      id,
      name,
      type,
      checkoutCode,
      active: typeof body.active === 'boolean' ? body.active : true,
      instructions: String(body.instructions ?? '').trim(),
      bankDetails:
        type === 'spei'
          ? {
              bankName: String(rawBank.bankName ?? '').trim(),
              accountHolder: String(rawBank.accountHolder ?? '').trim(),
              clabe: String(rawBank.clabe ?? '').trim(),
              instructions: String(body.instructions ?? '').trim(),
            }
          : undefined,
    };

    const methods = savePaymentMethod(req.tenantId, method, req.tenantSettings);
    clearTenantCache(req.tenant.slug);
    res.status(req.method === 'POST' ? 201 : 200).json({ methods });
  } catch (error) {
    next(error);
  }
}

export function removePaymentMethod(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId || !req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const methods = deletePaymentMethod(req.tenantId, String(req.params.id ?? ''), req.tenantSettings);
    if (!methods) throw new AppError(404, 'PAYMENT_METHOD_NOT_FOUND', 'Método de pago no encontrado');
    clearTenantCache(req.tenant.slug);
    res.json({ deleted: true, methods });
  } catch (error) {
    next(error);
  }
}

import type { Request, Response } from 'express';

/**
 * GET /api/tenant — datos públicos de la tienda (branding y ajustes de presentación).
 * Nunca expone datos bancarios ni credenciales.
 */
export function getPublicTenant(req: Request, res: Response): void {
  const tenant = req.tenant;
  const settings = req.tenantSettings;

  res.json({
    tenant: tenant
      ? {
          id: tenant.id,
          slug: tenant.slug,
          name: tenant.name,
          branding: settings?.branding ?? {},
          currency: settings?.currency ?? 'MXN',
          locale: settings?.locale ?? 'es-MX',
          plpPageSize: settings?.plp_page_size ?? 12,
          whatsappPhone: settings?.whatsapp_phone ?? null,
          pickupEnabled: settings?.pickup_enabled ?? true,
          deliveryEnabled: settings?.delivery_enabled ?? true,
          storeAddress: settings?.store_address ?? {},
          paymentMethods: settings?.payment_methods ?? {
            bank_transfer: true,
            cash_on_delivery: true,
            pay_in_store: true,
            stripe: false,
            mercadopago: false,
          },
        }
      : null,
  });
}

import type { NextFunction, Request, Response } from 'express';
import {
  getContentAssetById,
  isContentAssetEffectivelyOnline,
} from '../db/contentAssetsStore.js';
import { AppError } from '../middlewares/errorHandler.js';

/**
 * GET /api/content/:id — Endpoint público para que el Storefront consuma
 * cualquier Content Asset / Slot activo dentro de su vigencia [onlineFrom, onlineTo].
 */
export function getPublicContentAsset(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    }
    const asset = getContentAssetById(
      req.tenantId,
      String(req.params.id ?? ''),
      req.tenant,
      req.tenantSettings
    );
    if (!asset || !isContentAssetEffectivelyOnline(asset)) {
      throw new AppError(404, 'CONTENT_ASSET_NOT_FOUND', 'Contenido no disponible');
    }

    const fieldsMap = Object.fromEntries(asset.customFields.map((f) => [f.key, f.value]));

    res.json({
      content: {
        id: asset.id,
        name: asset.name,
        slotType: asset.slotType,
        body: asset.body,
        fields: fieldsMap,
        customFields: asset.customFields,
        customAttributes: asset.customAttributes,
        updatedAt: asset.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
}

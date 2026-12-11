import type { NextFunction, Request, Response } from 'express';
import type {
  ContentAsset,
  ContentAssetCustomField,
  ContentAssetFieldType,
} from '../../../shared/types/index.js';
import {
  deleteContentAsset,
  getContentAssetById,
  listContentAssets,
  resolveContentAssetStatus,
  upsertContentAsset,
} from '../../db/contentAssetsStore.js';
import { AppError } from '../../middlewares/errorHandler.js';

const VALID_FIELD_TYPES = new Set<ContentAssetFieldType>([
  'text',
  'textarea',
  'html',
  'url',
  'image',
  'boolean',
  'number',
]);

function sanitizeAssetId(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function sanitizeCustomFields(raw: unknown): ContentAssetCustomField[] {
  if (!Array.isArray(raw)) return [];
  const fields: ContentAssetCustomField[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const key = String(obj.key ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_');
    if (!key) continue;
    const rawType = String(obj.type ?? 'text') as ContentAssetFieldType;
    const type: ContentAssetFieldType = VALID_FIELD_TYPES.has(rawType) ? rawType : 'text';
    fields.push({
      key,
      label: String(obj.label ?? key).trim() || key,
      type,
      value: obj.value ?? (type === 'boolean' ? false : ''),
    });
  }
  return fields;
}

export function getAdminContentAssets(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const all = listContentAssets(req.tenantId, req.tenant, req.tenantSettings);
    const filtered = q
      ? all.filter((a) => `${a.id} ${a.name} ${a.slotType}`.toLowerCase().includes(q))
      : all;

    res.json({
      items: filtered.map((a) => ({
        ...a,
        status: resolveContentAssetStatus(a),
      })),
    });
  } catch (error) {
    next(error);
  }
}

export function getAdminContentAsset(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const asset = getContentAssetById(
      req.tenantId,
      String(req.params.id ?? ''),
      req.tenant,
      req.tenantSettings
    );
    if (!asset) throw new AppError(404, 'CONTENT_ASSET_NOT_FOUND', 'Content Asset no encontrado');
    res.json({ asset });
  } catch (error) {
    next(error);
  }
}

export function createAdminContentAsset(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const id = sanitizeAssetId(body.id);
    const name = String(body.name ?? '').trim();
    if (!id) throw new AppError(400, 'ID_REQUIRED', 'El ID del Content Asset es obligatorio');
    if (!name) throw new AppError(400, 'NAME_REQUIRED', 'El nombre es obligatorio');

    const existing = getContentAssetById(req.tenantId, id, req.tenant, req.tenantSettings);
    if (existing) {
      throw new AppError(409, 'DUPLICATE_ID', `Ya existe un Content Asset con el ID "${id}"`);
    }

    const now = new Date().toISOString();
    const asset: ContentAsset = {
      id,
      name,
      description: String(body.description ?? '').trim(),
      slotType: String(body.slotType ?? 'Custom Slot').trim() || 'Custom Slot',
      isOnline: typeof body.isOnline === 'boolean' ? body.isOnline : true,
      onlineFrom: typeof body.onlineFrom === 'string' && body.onlineFrom.trim() ? body.onlineFrom.trim() : null,
      onlineTo: typeof body.onlineTo === 'string' && body.onlineTo.trim() ? body.onlineTo.trim() : null,
      customFields: sanitizeCustomFields(body.customFields),
      customAttributes:
        body.customAttributes && typeof body.customAttributes === 'object'
          ? (body.customAttributes as Record<string, unknown>)
          : {},
      body: String(body.body ?? ''),
      createdAt: now,
      updatedAt: now,
    };

    upsertContentAsset(req.tenantId, asset, req.tenant, req.tenantSettings);
    res.status(201).json({ asset });
  } catch (error) {
    next(error);
  }
}

export function updateAdminContentAsset(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const id = String(req.params.id ?? '');
    const existing = getContentAssetById(req.tenantId, id, req.tenant, req.tenantSettings);
    if (!existing) throw new AppError(404, 'CONTENT_ASSET_NOT_FOUND', 'Content Asset no encontrado');

    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = String(body.name ?? existing.name).trim();
    if (!name) throw new AppError(400, 'NAME_REQUIRED', 'El nombre es obligatorio');

    const updated: ContentAsset = {
      ...existing,
      name,
      description:
        body.description !== undefined ? String(body.description).trim() : existing.description,
      slotType:
        body.slotType !== undefined
          ? String(body.slotType).trim() || 'Custom Slot'
          : existing.slotType,
      isOnline: typeof body.isOnline === 'boolean' ? body.isOnline : existing.isOnline,
      onlineFrom:
        body.onlineFrom !== undefined
          ? typeof body.onlineFrom === 'string' && body.onlineFrom.trim()
            ? body.onlineFrom.trim()
            : null
          : existing.onlineFrom,
      onlineTo:
        body.onlineTo !== undefined
          ? typeof body.onlineTo === 'string' && body.onlineTo.trim()
            ? body.onlineTo.trim()
            : null
          : existing.onlineTo,
      customFields:
        body.customFields !== undefined
          ? sanitizeCustomFields(body.customFields)
          : existing.customFields,
      customAttributes:
        body.customAttributes && typeof body.customAttributes === 'object'
          ? (body.customAttributes as Record<string, unknown>)
          : existing.customAttributes,
      body: body.body !== undefined ? String(body.body) : existing.body,
      updatedAt: new Date().toISOString(),
    };

    upsertContentAsset(req.tenantId, updated, req.tenant, req.tenantSettings);
    res.json({ asset: updated });
  } catch (error) {
    next(error);
  }
}

export function copyAdminContentAsset(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const source = getContentAssetById(
      req.tenantId,
      String(req.params.id ?? ''),
      req.tenant,
      req.tenantSettings
    );
    if (!source) throw new AppError(404, 'CONTENT_ASSET_NOT_FOUND', 'Content Asset no encontrado');

    const suffix = Math.random().toString(36).slice(2, 6);
    const now = new Date().toISOString();
    const copied: ContentAsset = {
      ...source,
      id: `${source.id}-copy-${suffix}`,
      name: `${source.name} (Copia)`,
      isOnline: false,
      customFields: source.customFields.map((f) => ({ ...f })),
      customAttributes: { ...source.customAttributes },
      createdAt: now,
      updatedAt: now,
    };

    upsertContentAsset(req.tenantId, copied, req.tenant, req.tenantSettings);
    res.status(201).json({ asset: copied });
  } catch (error) {
    next(error);
  }
}

export function removeAdminContentAsset(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const deleted = deleteContentAsset(
      req.tenantId,
      String(req.params.id ?? ''),
      req.tenant,
      req.tenantSettings
    );
    if (!deleted) throw new AppError(404, 'CONTENT_ASSET_NOT_FOUND', 'Content Asset no encontrado');
    res.json({ deleted: true, id: req.params.id });
  } catch (error) {
    next(error);
  }
}

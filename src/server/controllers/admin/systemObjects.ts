import type { NextFunction, Request, Response } from 'express';
import type {
  AttributeDefinition,
  AttributeEnumOption,
  AttributeGroupDefinition,
  CustomAttributeType,
} from '../../../shared/types/index.js';
import {
  VALID_ATTRIBUTE_TYPES,
  addSystemObjectAttribute,
  deleteSystemObjectAttribute,
  deleteSystemObjectGroup,
  getSystemObjectDetail,
  isValidSystemObjectType,
  listSystemObjects,
  reorderSystemObjectGroups,
  updateSystemObjectAttribute,
  upsertSystemObjectGroup,
} from '../../db/systemObjectsStore.js';
import { AppError } from '../../middlewares/errorHandler.js';

const SLUG_ID_RE = /^[a-z][a-z0-9_-]{1,63}$/;

function parseAttributePayload(
  raw: Record<string, unknown>,
  fallbackId?: string
): AttributeDefinition {
  const id = String(raw.id ?? fallbackId ?? '')
    .trim()
    .toLowerCase();
  if (!SLUG_ID_RE.test(id)) {
    throw new AppError(
      400,
      'INVALID_ATTRIBUTE_ID',
      'El ID técnico debe empezar con letra y usar solo minúsculas, números, guion o guion bajo.'
    );
  }

  const label = String(raw.label ?? '').trim();
  if (!label) {
    throw new AppError(400, 'LABEL_REQUIRED', 'El Display Name es obligatorio.');
  }

  const type = String(raw.type ?? 'string') as CustomAttributeType;
  if (!VALID_ATTRIBUTE_TYPES.includes(type)) {
    throw new AppError(400, 'INVALID_ATTRIBUTE_TYPE', `Tipo de atributo inválido: ${type}`);
  }

  let enumValues: string[] | undefined;
  let enumOptions: AttributeEnumOption[] | undefined;
  if (type === 'enum' || type === 'enum_of_strings') {
    if (Array.isArray(raw.enumOptions) && raw.enumOptions.length > 0) {
      enumOptions = raw.enumOptions
        .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
        .map((o) => ({
          value: String(o.value ?? '').trim(),
          label: String(o.label ?? o.value ?? '').trim(),
        }))
        .filter((o) => o.value.length > 0);
      enumValues = enumOptions.map((o) => o.label);
    } else {
      const rawValues = Array.isArray(raw.enumValues)
        ? raw.enumValues
        : typeof raw.enumValues === 'string'
          ? raw.enumValues.split(/[\n,]+/)
          : [];
      enumValues = rawValues.map((v) => String(v).trim()).filter(Boolean);
      enumOptions = enumValues.map((v) => ({ value: v, label: v }));
    }

    if (!enumOptions || enumOptions.length === 0) {
      throw new AppError(
        400,
        'ENUM_VALUES_REQUIRED',
        'Los atributos de tipo Enum requieren al menos una opción.'
      );
    }
  }

  const group = typeof raw.group === 'string' && raw.group.trim() ? raw.group.trim() : undefined;
  const helpText =
    typeof raw.helpText === 'string' && raw.helpText.trim() ? raw.helpText.trim() : undefined;

  return {
    id,
    label,
    helpText,
    type,
    enumValues,
    enumOptions,
    required: Boolean(raw.required),
    defaultValue: raw.defaultValue === '' ? undefined : raw.defaultValue,
    group,
  };
}

export function getSystemObjects(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    res.json({ objects: listSystemObjects(req.tenantId) });
  } catch (error) {
    next(error);
  }
}

export function getSystemObject(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    const objectType = String(req.params.objectType ?? '');
    if (!isValidSystemObjectType(objectType)) {
      throw new AppError(404, 'SYSTEM_OBJECT_NOT_FOUND', `Objeto de sistema no válido: ${objectType}`);
    }
    res.json({ object: getSystemObjectDetail(req.tenantId, objectType) });
  } catch (error) {
    next(error);
  }
}

export function createSystemObjectAttribute(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    const objectType = String(req.params.objectType ?? '');
    if (!isValidSystemObjectType(objectType)) {
      throw new AppError(404, 'SYSTEM_OBJECT_NOT_FOUND', `Objeto de sistema no válido: ${objectType}`);
    }

    const attr = parseAttributePayload((req.body ?? {}) as Record<string, unknown>);
    const existing = getSystemObjectDetail(req.tenantId, objectType);
    if (existing.attributeDefinitions.some((a) => a.id === attr.id)) {
      throw new AppError(
        409,
        'DUPLICATE_ATTRIBUTE_ID',
        `Ya existe un atributo con el ID "${attr.id}" en ${objectType}.`
      );
    }

    const object = addSystemObjectAttribute(req.tenantId, objectType, attr);
    res.status(201).json({ object });
  } catch (error) {
    next(error);
  }
}

export function putSystemObjectAttribute(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    const objectType = String(req.params.objectType ?? '');
    const attrId = String(req.params.attrId ?? '');
    if (!isValidSystemObjectType(objectType)) {
      throw new AppError(404, 'SYSTEM_OBJECT_NOT_FOUND', `Objeto de sistema no válido: ${objectType}`);
    }

    const attr = parseAttributePayload((req.body ?? {}) as Record<string, unknown>, attrId);
    const updated = updateSystemObjectAttribute(req.tenantId, objectType, attrId, attr);
    if (!updated) {
      throw new AppError(
        404,
        'ATTRIBUTE_NOT_EDITABLE',
        `Atributo "${attrId}" no encontrado o es un atributo nativo protegido.`
      );
    }

    res.json({ object: updated });
  } catch (error) {
    next(error);
  }
}

export function removeSystemObjectAttribute(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    const objectType = String(req.params.objectType ?? '');
    const attrId = String(req.params.attrId ?? '');
    if (!isValidSystemObjectType(objectType)) {
      throw new AppError(404, 'SYSTEM_OBJECT_NOT_FOUND', `Objeto de sistema no válido: ${objectType}`);
    }

    const deleted = deleteSystemObjectAttribute(req.tenantId, objectType, attrId);
    if (!deleted) {
      throw new AppError(
        404,
        'ATTRIBUTE_NOT_DELETABLE',
        `Atributo "${attrId}" no encontrado o es un atributo nativo protegido.`
      );
    }

    res.json({ deleted: true, object: getSystemObjectDetail(req.tenantId, objectType) });
  } catch (error) {
    next(error);
  }
}

export function upsertGroup(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    const objectType = String(req.params.objectType ?? '');
    if (!isValidSystemObjectType(objectType)) {
      throw new AppError(404, 'SYSTEM_OBJECT_NOT_FOUND', `Objeto de sistema no válido: ${objectType}`);
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const id = String(req.params.groupId ?? body.id ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_');
    const name = String(body.name ?? '').trim();
    if (!id) throw new AppError(400, 'GROUP_ID_REQUIRED', 'El ID del grupo es obligatorio.');
    if (!name) throw new AppError(400, 'GROUP_NAME_REQUIRED', 'El nombre del grupo es obligatorio.');

    const existing = getSystemObjectDetail(req.tenantId, objectType).groups.find((g) => g.id === id);
    const group: AttributeGroupDefinition = {
      id,
      name,
      description:
        body.description !== undefined
          ? String(body.description).trim()
          : existing?.description ?? '',
      attributeIds: Array.isArray(body.attributeIds)
        ? body.attributeIds.map((v) => String(v))
        : existing?.attributeIds ?? [],
    };

    const object = upsertSystemObjectGroup(req.tenantId, objectType, group);
    res.status(req.method === 'POST' ? 201 : 200).json({ object });
  } catch (error) {
    next(error);
  }
}

export function reorderGroups(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    const objectType = String(req.params.objectType ?? '');
    if (!isValidSystemObjectType(objectType)) {
      throw new AppError(404, 'SYSTEM_OBJECT_NOT_FOUND', `Objeto de sistema no válido: ${objectType}`);
    }
    const orderedIds = Array.isArray(req.body?.orderedIds)
      ? (req.body.orderedIds as unknown[]).map((v) => String(v))
      : [];
    const object = reorderSystemObjectGroups(req.tenantId, objectType, orderedIds);
    res.json({ object });
  } catch (error) {
    next(error);
  }
}

export function removeGroup(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenantId) throw new AppError(400, 'TENANT_REQUIRED', 'Contexto de tenant no resuelto');
    const objectType = String(req.params.objectType ?? '');
    const groupId = String(req.params.groupId ?? '');
    if (!isValidSystemObjectType(objectType)) {
      throw new AppError(404, 'SYSTEM_OBJECT_NOT_FOUND', `Objeto de sistema no válido: ${objectType}`);
    }
    const deleted = deleteSystemObjectGroup(req.tenantId, objectType, groupId);
    if (!deleted) throw new AppError(404, 'GROUP_NOT_FOUND', 'Grupo no encontrado');
    res.json({ deleted: true, object: getSystemObjectDetail(req.tenantId, objectType) });
  } catch (error) {
    next(error);
  }
}

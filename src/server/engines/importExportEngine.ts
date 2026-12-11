import crypto from 'node:crypto';
import type {
  ContentAsset,
  Customer,
  SystemObjectType,
  Tenant,
  TenantSettings,
} from '../../shared/types/index.js';
import { getMockOrdersForTenant } from '../db/cartRepository.js';
import { invalidateCatalogCache } from '../db/catalogRepository.js';
import { listContentAssets, upsertContentAsset } from '../db/contentAssetsStore.js';
import {
  createCustomerRecord,
  findCustomerByEmail,
  getCustomerGroups,
  getCustomerStore,
  toPublicCustomer,
  updateCustomerRecord,
  upsertCustomerGroup,
} from '../db/customerStore.js';
import { getSeedTenantById } from '../db/seedData.js';
import {
  addSystemObjectAttribute,
  getSystemObjectDetail,
  isValidSystemObjectType,
  listSystemObjects,
  updateSystemObjectAttribute,
  upsertSystemObjectGroup,
} from '../db/systemObjectsStore.js';

export type ImportExportEntity =
  | 'products'
  | 'categories'
  | 'customers'
  | 'customer_groups'
  | 'coupons'
  | 'content_assets'
  | 'orders'
  | 'system_objects';

export type ImportMode = 'merge' | 'create_only' | 'update_only';

export interface ImportRowError {
  index: number;
  identifier: string;
  field: string;
  message: string;
}

export interface ImportValidationResult {
  valid: boolean;
  entity: ImportExportEntity;
  fatalError?: string;
  summary: {
    totalRows: number;
    toCreate: number;
    toUpdate: number;
    unchanged: number;
    errorsCount: number;
  };
  rowErrors: ImportRowError[];
}

export interface ImportExportJob {
  id: string;
  tenant: string;
  process: 'export' | 'import';
  entity: ImportExportEntity;
  format: 'json' | 'csv';
  filename: string;
  mode?: ImportMode;
  resultSummary: string;
  status: 'completed' | 'failed';
  createdAt: string;
}

export interface EntitySchemaMeta {
  entity: ImportExportEntity;
  label: string;
  keyField: string;
  requiredColumns: string[];
  allowImport: boolean;
  supportsCsv: boolean;
  templateItem: Record<string, unknown>;
}

export const ENTITY_SCHEMAS: Record<ImportExportEntity, EntitySchemaMeta> = {
  products: {
    entity: 'products',
    label: 'Productos',
    keyField: 'sku',
    requiredColumns: ['sku', 'name'],
    allowImport: true,
    supportsCsv: true,
    templateItem: {
      sku: 'DEMO-SKU-001',
      name: 'Producto Ejemplo',
      slug: 'producto-ejemplo',
      type: 'standard',
      isOnline: true,
      listCents: 49900,
      saleCents: null,
      atsQuantity: 25,
      perpetual: false,
      shortDescription: 'Descripción corta del producto',
    },
  },
  categories: {
    entity: 'categories',
    label: 'Catálogos y Categorías',
    keyField: 'slug',
    requiredColumns: ['slug', 'name'],
    allowImport: true,
    supportsCsv: true,
    templateItem: {
      id: 'cat-demo',
      slug: 'nueva-categoria',
      name: 'Nueva Categoría',
      parentId: null,
      sortOrder: 10,
    },
  },
  customers: {
    entity: 'customers',
    label: 'Clientes',
    keyField: 'email',
    requiredColumns: ['email'],
    allowImport: true,
    supportsCsv: true,
    templateItem: {
      customerNo: '00002099',
      enabled: true,
      firstName: 'Ana',
      lastName: 'Pérez',
      email: 'ana.perez@correo.mx',
      phone: '3312345678',
      groups: ['vip'],
    },
  },
  customer_groups: {
    entity: 'customer_groups',
    label: 'Grupos de clientes',
    keyField: 'id',
    requiredColumns: ['id', 'name'],
    allowImport: true,
    supportsCsv: true,
    templateItem: {
      id: 'embajadores',
      name: 'Embajadores',
      description: 'Clientes embajadores de marca',
    },
  },
  coupons: {
    entity: 'coupons',
    label: 'Cupones',
    keyField: 'code',
    requiredColumns: ['code'],
    allowImport: true,
    supportsCsv: true,
    templateItem: {
      code: 'PROMO15',
      promotion_id: '',
      is_active: true,
      max_redemptions: 100,
      starts_at: null,
      ends_at: null,
    },
  },
  content_assets: {
    entity: 'content_assets',
    label: 'Content Assets / Slots',
    keyField: 'id',
    requiredColumns: ['id', 'name'],
    allowImport: true,
    supportsCsv: false,
    templateItem: {
      id: 'promo-banner-custom',
      name: 'Banner Personalizado',
      description: 'Slot personalizado de campaña',
      slotType: 'Home Slot',
      isOnline: true,
      body: '<p>Mensaje promocional</p>',
      customFields: [],
    },
  },
  orders: {
    entity: 'orders',
    label: 'Pedidos',
    keyField: 'order_number',
    requiredColumns: ['order_number'],
    allowImport: false,
    supportsCsv: true,
    templateItem: {
      order_number: 'ORD-2026-1001',
      status: 'pending_payment',
      customer_name: 'Cliente Demo',
      customer_email: 'cliente@correo.mx',
      total_cents: 59900,
    },
  },
  system_objects: {
    entity: 'system_objects',
    label: 'System Object Types',
    keyField: 'objectType',
    requiredColumns: ['objectType'],
    allowImport: true,
    supportsCsv: false,
    templateItem: {
      objectType: 'Product',
      attributeDefinitions: [
        {
          id: 'custom_material',
          label: 'Material principal',
          type: 'string',
          group: 'general',
        },
      ],
      groups: [
        {
          id: 'general',
          name: 'General',
          attributeIds: ['custom_material'],
        },
      ],
    },
  },
};

export function isValidImportExportEntity(val: string): val is ImportExportEntity {
  return Object.prototype.hasOwnProperty.call(ENTITY_SCHEMAS, val);
}

const jobsByTenant = new Map<string, ImportExportJob[]>();

export function recordImportExportJob(
  tenantSlug: string,
  job: Omit<ImportExportJob, 'id' | 'tenant' | 'createdAt'>
): ImportExportJob {
  const key = tenantSlug.toLowerCase();
  const list = jobsByTenant.get(key) ?? [];
  const entry: ImportExportJob = {
    id: `JOB-${Date.now().toString(36).toUpperCase()}`,
    tenant: key,
    ...job,
    createdAt: new Date().toISOString(),
  };
  list.unshift(entry);
  if (list.length > 100) list.pop();
  jobsByTenant.set(key, list);
  return entry;
}

export function listImportExportJobs(
  tenantSlug: string,
  entityFilter?: string
): ImportExportJob[] {
  const list = jobsByTenant.get(tenantSlug.toLowerCase()) ?? [];
  if (!entityFilter) return list;
  const allowed = new Set(entityFilter.split(',').map((s) => s.trim()));
  return list.filter((j) => allowed.has(j.entity));
}

// ---------------------------------------------------------------------------
// CSV Helpers
// ---------------------------------------------------------------------------

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeToCsv(items: Array<Record<string, unknown>>, fallbackColumns: string[]): string {
  const colSet = new Set<string>(fallbackColumns);
  for (const row of items) {
    for (const k of Object.keys(row)) {
      if (typeof row[k] !== 'object' || row[k] === null || Array.isArray(row[k])) {
        colSet.add(k);
      }
    }
  }
  const cols = [...colSet];
  const header = cols.map(escapeCsvCell).join(',');
  const lines = items.map((row) => cols.map((c) => escapeCsvCell(row[c])).join(','));
  return [header, ...lines].join('\n');
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}

function parseCsvContent(content: string): { headers: string[]; rows: Array<Record<string, unknown>> } {
  const lines = content
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 1; i < lines.length; i += 1) {
    const values = parseCsvLine(lines[i]);
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      const raw = (values[idx] ?? '').trim();
      if (raw === 'true') obj[h] = true;
      else if (raw === 'false') obj[h] = false;
      else if (raw === 'null' || raw === '') obj[h] = '';
      else if (/^-?\d+(\.\d+)?$/.test(raw) && !h.toLowerCase().includes('phone') && !h.toLowerCase().includes('no') && !h.toLowerCase().includes('postal') && !h.toLowerCase().includes('sku')) {
        obj[h] = Number(raw);
      } else {
        obj[h] = raw;
      }
    });
    rows.push(obj);
  }
  return { headers, rows };
}

// ---------------------------------------------------------------------------
// Exportación de datos por entidad
// ---------------------------------------------------------------------------

export function extractEntityItems(
  tenant: Tenant,
  settings: TenantSettings | undefined,
  entity: ImportExportEntity
): Array<Record<string, unknown>> {
  const seed = getSeedTenantById(tenant.id);

  switch (entity) {
    case 'products': {
      if (!seed) return [];
      return seed.catalog.products.map((p) => {
        const price = seed.catalog.prices[p.id];
        const inv = seed.catalog.inventory[p.id];
        return {
          id: p.id,
          sku: p.sku,
          slug: p.slug,
          name: p.name,
          type: p.type,
          masterId: p.masterId,
          isOnline: p.isOnline,
          isSearchable: p.isSearchable,
          shortDescription: p.shortDescription ?? '',
          description: p.description ?? '',
          brand: p.brand ?? '',
          listCents: price?.listCents ?? null,
          saleCents: price?.saleCents ?? null,
          atsQuantity: inv?.atsQuantity ?? 0,
          perpetual: inv?.perpetual ?? false,
        };
      });
    }
    case 'categories': {
      if (!seed) return [];
      return seed.catalog.categories.map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        parentId: c.parentId,
        sortOrder: c.sortOrder,
      }));
    }
    case 'customers': {
      return getCustomerStore(tenant.slug).map((c) => {
        const pub = toPublicCustomer(c);
        return {
          customerNo: pub.customerNo,
          enabled: pub.enabled,
          firstName: pub.firstName,
          lastName: pub.lastName,
          name: pub.name,
          email: pub.email,
          phone: pub.phone,
          groups: pub.groups,
          addresses: pub.addresses,
          customAttributes: pub.customAttributes,
        };
      });
    }
    case 'customer_groups': {
      return getCustomerGroups(tenant.slug).map((g) => ({
        id: g.id,
        name: g.name,
        description: g.description ?? '',
      }));
    }
    case 'coupons': {
      if (!seed) return [];
      return seed.coupons.map((c) => ({
        id: c.id,
        code: c.code,
        promotion_id: c.promotion_id,
        max_redemptions: c.max_redemptions,
        redemptions_count: c.redemptions_count,
        is_active: c.is_active,
        starts_at: c.starts_at,
        ends_at: c.ends_at,
      }));
    }
    case 'content_assets': {
      return listContentAssets(tenant.id, tenant, settings).map((a) => ({
        id: a.id,
        name: a.name,
        description: a.description,
        slotType: a.slotType,
        isOnline: a.isOnline,
        onlineFrom: a.onlineFrom,
        onlineTo: a.onlineTo,
        body: a.body,
        customFields: a.customFields,
      }));
    }
    case 'orders': {
      return getMockOrdersForTenant(tenant.id).map((o) => ({
        order_number: o.order_number,
        status: o.status,
        payment_status: o.payment_status,
        payment_method: o.payment_method,
        fulfillment_method: o.fulfillment_method,
        customer_name: o.customer_name,
        customer_email: o.customer_email,
        customer_phone: o.customer_phone,
        subtotal_cents: o.subtotal_cents,
        discount_cents: o.discount_cents,
        shipping_cents: o.shipping_cents,
        total_cents: o.total_cents,
        currency: o.currency,
        created_at: o.created_at,
      }));
    }
    case 'system_objects': {
      return listSystemObjects(tenant.id).map((s) => {
        const detail = getSystemObjectDetail(tenant.id, s.objectType);
        return {
          objectType: detail.objectType,
          attributeDefinitions: detail.attributeDefinitions.filter((a) => !a.isSystem),
          groups: detail.groups,
        };
      });
    }
  }
}

export function buildExportEnvelope(
  tenantSlug: string,
  entity: ImportExportEntity,
  items: Array<Record<string, unknown>>
) {
  return {
    $schema: 'heccom-bm-export',
    schemaVersion: '1.0',
    $entity: entity,
    tenant: tenantSlug,
    exportedAt: new Date().toISOString(),
    count: items.length,
    items,
  };
}

// ---------------------------------------------------------------------------
// Validación estricta (Dry-Run) y Ejecución Atómica
// ---------------------------------------------------------------------------

function parseIncomingPayload(
  targetEntity: ImportExportEntity,
  format: 'json' | 'csv',
  content: string
): { items: Array<Record<string, unknown>>; fatalError?: string } {
  const schema = ENTITY_SCHEMAS[targetEntity];
  if (!schema.allowImport) {
    return {
      items: [],
      fatalError: `La entidad "${schema.label}" es de solo exportación y no permite importación directa.`,
    };
  }

  if (!content || !content.trim()) {
    return { items: [], fatalError: 'El archivo está vacío.' };
  }

  if (format === 'json') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      return { items: [], fatalError: 'El archivo JSON está mal formado y no se puede leer.' };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        items: [],
        fatalError:
          'Formato JSON inválido: debe incluir el sobre oficial de Heccom ($schema, $entity, items).',
      };
    }

    const envelope = parsed as Record<string, unknown>;
    if (envelope.$schema !== 'heccom-bm-export') {
      return {
        items: [],
        fatalError:
          'Firma de esquema inválida: falta "$schema": "heccom-bm-export". Usa un archivo exportado o la plantilla oficial.',
      };
    }

    if (envelope.$entity !== targetEntity) {
      const incomingEntity = String(envelope.$entity ?? 'desconocida');
      return {
        items: [],
        fatalError: `Archivo incompatible: este archivo pertenece a la entidad "${incomingEntity}" y estás intentando importarlo en "${targetEntity}". Operación bloqueada por seguridad.`,
      };
    }

    if (!Array.isArray(envelope.items)) {
      return { items: [], fatalError: 'El sobre JSON no contiene un arreglo válido en "items".' };
    }

    return { items: envelope.items as Array<Record<string, unknown>> };
  }

  // CSV
  if (!schema.supportsCsv) {
    return {
      items: [],
      fatalError: `La entidad "${schema.label}" solo soporta importación en formato JSON.`,
    };
  }

  const { headers, rows } = parseCsvContent(content);
  if (headers.length === 0) {
    return { items: [], fatalError: 'El archivo CSV no tiene encabezados.' };
  }
  const missing = schema.requiredColumns.filter((col) => !headers.includes(col));
  if (missing.length > 0) {
    return {
      items: [],
      fatalError: `Columnas obligatorias faltantes para "${targetEntity}": ${missing.join(', ')}. Verifica que el archivo corresponda a esta entidad.`,
    };
  }

  return { items: rows };
}

function getExistingKeySet(
  tenant: Tenant,
  settings: TenantSettings | undefined,
  entity: ImportExportEntity
): Set<string> {
  const existing = extractEntityItems(tenant, settings, entity);
  const keyField = ENTITY_SCHEMAS[entity].keyField;
  const set = new Set<string>();
  for (const row of existing) {
    const val = String(row[keyField] ?? '').trim().toLowerCase();
    if (val) set.add(val);
  }
  return set;
}

export function validateImportPayload(
  tenant: Tenant,
  settings: TenantSettings | undefined,
  entity: ImportExportEntity,
  format: 'json' | 'csv',
  content: string,
  mode: ImportMode = 'merge'
): { report: ImportValidationResult; parsedItems: Array<Record<string, unknown>> } {
  const { items, fatalError } = parseIncomingPayload(entity, format, content);
  if (fatalError) {
    return {
      parsedItems: [],
      report: {
        valid: false,
        entity,
        fatalError,
        summary: { totalRows: 0, toCreate: 0, toUpdate: 0, unchanged: 0, errorsCount: 1 },
        rowErrors: [],
      },
    };
  }

  const existingKeys = getExistingKeySet(tenant, settings, entity);
  const rowErrors: ImportRowError[] = [];
  let toCreate = 0;
  let toUpdate = 0;
  let unchanged = 0;

  items.forEach((row, idx) => {
    const keyField = ENTITY_SCHEMAS[entity].keyField;
    const rawKey = String(row?.[keyField] ?? '').trim();
    const idLabel = rawKey || `Fila ${idx + 1}`;

    if (!row || typeof row !== 'object') {
      rowErrors.push({ index: idx + 1, identifier: idLabel, field: '*', message: 'Registro inválido' });
      return;
    }

    // Validación por entidad
    let hasErr = false;
    for (const reqCol of ENTITY_SCHEMAS[entity].requiredColumns) {
      const val = row[reqCol];
      if (val === undefined || val === null || String(val).trim() === '') {
        rowErrors.push({
          index: idx + 1,
          identifier: idLabel,
          field: reqCol,
          message: `El campo "${reqCol}" es obligatorio`,
        });
        hasErr = true;
      }
    }

    if (entity === 'customers' && row.email) {
      if (!String(row.email).includes('@')) {
        rowErrors.push({
          index: idx + 1,
          identifier: idLabel,
          field: 'email',
          message: 'Formato de correo inválido',
        });
        hasErr = true;
      }
    }

    if (entity === 'products' && row.listCents !== undefined && row.listCents !== null && row.listCents !== '') {
      const n = Number(row.listCents);
      if (!Number.isFinite(n) || n < 0) {
        rowErrors.push({
          index: idx + 1,
          identifier: idLabel,
          field: 'listCents',
          message: 'listCents debe ser un número >= 0',
        });
        hasErr = true;
      }
    }

    if (entity === 'system_objects' && row.objectType) {
      if (!isValidSystemObjectType(String(row.objectType))) {
        rowErrors.push({
          index: idx + 1,
          identifier: idLabel,
          field: 'objectType',
          message: `System Object Type no reconocido: ${String(row.objectType)}`,
        });
        hasErr = true;
      }
    }

    if (hasErr) return;

    const exists = existingKeys.has(rawKey.toLowerCase());
    if (exists) {
      if (mode === 'create_only') unchanged += 1;
      else toUpdate += 1;
    } else {
      if (mode === 'update_only') unchanged += 1;
      else toCreate += 1;
    }
  });

  return {
    parsedItems: items,
    report: {
      valid: rowErrors.length === 0,
      entity,
      summary: {
        totalRows: items.length,
        toCreate,
        toUpdate,
        unchanged,
        errorsCount: rowErrors.length,
      },
      rowErrors,
    },
  };
}

export function executeImportPayload(
  tenant: Tenant,
  settings: TenantSettings | undefined,
  entity: ImportExportEntity,
  format: 'json' | 'csv',
  content: string,
  mode: ImportMode,
  filename: string
): { report: ImportValidationResult; job: ImportExportJob } {
  const { report, parsedItems } = validateImportPayload(
    tenant,
    settings,
    entity,
    format,
    content,
    mode
  );

  if (!report.valid) {
    const job = recordImportExportJob(tenant.slug, {
      process: 'import',
      entity,
      format,
      filename,
      mode,
      resultSummary: report.fatalError || `${report.summary.errorsCount} error(es) de validación`,
      status: 'failed',
    });
    return { report, job };
  }

  const seed = getSeedTenantById(tenant.id);

  switch (entity) {
    case 'products': {
      if (seed) {
        for (const row of parsedItems) {
          const sku = String(row.sku).trim();
          const existing = seed.catalog.products.find(
            (p) => p.sku.toLowerCase() === sku.toLowerCase()
          );
          if (existing) {
            if (mode === 'create_only') continue;
            if (row.name) existing.name = String(row.name).trim();
            if (row.shortDescription !== undefined) {
              existing.shortDescription = String(row.shortDescription);
            }
            if (row.description !== undefined) existing.description = String(row.description);
            if (typeof row.isOnline === 'boolean') existing.isOnline = row.isOnline;
            if (row.listCents !== undefined && row.listCents !== '') {
              seed.catalog.prices[existing.id] = {
                productId: existing.id,
                listCents: row.listCents === null ? null : Number(row.listCents),
                saleCents:
                  row.saleCents !== undefined && row.saleCents !== ''
                    ? row.saleCents === null
                      ? null
                      : Number(row.saleCents)
                    : seed.catalog.prices[existing.id]?.saleCents ?? null,
              };
            }
            if (row.atsQuantity !== undefined && row.atsQuantity !== '') {
              seed.catalog.inventory[existing.id] = {
                productId: existing.id,
                atsQuantity: Math.max(0, Number(row.atsQuantity) || 0),
                perpetual:
                  typeof row.perpetual === 'boolean'
                    ? row.perpetual
                    : seed.catalog.inventory[existing.id]?.perpetual ?? false,
              };
            }
          } else {
            if (mode === 'update_only') continue;
            const newId = crypto.randomUUID();
            const slug = String(row.slug || sku).toLowerCase().replace(/[^a-z0-9-]+/g, '-');
            seed.catalog.products.unshift({
              id: newId,
              type: row.type === 'master' ? 'master' : 'standard',
              masterId: null,
              sku,
              slug,
              name: String(row.name).trim(),
              shortDescription: String(row.shortDescription ?? ''),
              description: String(row.description ?? ''),
              brand: String(row.brand ?? tenant.name),
              primaryImagePath: null,
              videoPath: null,
              variationAttributes: {},
              isOnline: typeof row.isOnline === 'boolean' ? row.isOnline : true,
              isSearchable: true,
              createdAt: new Date().toISOString(),
            });
            seed.catalog.prices[newId] = {
              productId: newId,
              listCents:
                row.listCents !== undefined && row.listCents !== '' ? Number(row.listCents) : 0,
              saleCents:
                row.saleCents !== undefined && row.saleCents !== '' && row.saleCents !== null
                  ? Number(row.saleCents)
                  : null,
            };
            seed.catalog.inventory[newId] = {
              productId: newId,
              atsQuantity: Math.max(0, Number(row.atsQuantity) || 0),
              perpetual: Boolean(row.perpetual),
            };
          }
        }
        invalidateCatalogCache(tenant.id);
      }
      break;
    }

    case 'categories': {
      if (seed) {
        for (const row of parsedItems) {
          const slug = String(row.slug).trim().toLowerCase();
          const existing = seed.catalog.categories.find((c) => c.slug.toLowerCase() === slug);
          if (existing) {
            if (mode === 'create_only') continue;
            existing.name = String(row.name).trim();
            if (row.sortOrder !== undefined && row.sortOrder !== '') {
              existing.sortOrder = Number(row.sortOrder) || existing.sortOrder;
            }
          } else {
            if (mode === 'update_only') continue;
            seed.catalog.categories.push({
              id: String(row.id || crypto.randomUUID()),
              slug,
              name: String(row.name).trim(),
              description: row.description ? String(row.description) : null,
              imagePath: row.imagePath ? String(row.imagePath) : null,
              parentId: row.parentId ? String(row.parentId) : null,
              sortOrder: Number(row.sortOrder) || seed.catalog.categories.length + 1,
            });
          }
        }
        invalidateCatalogCache(tenant.id);
      }
      break;
    }

    case 'customers': {
      for (const row of parsedItems) {
        const email = String(row.email).trim().toLowerCase();
        const existing = findCustomerByEmail(tenant.slug, email);
        const groups = Array.isArray(row.groups)
          ? (row.groups as string[])
          : typeof row.groups === 'string' && row.groups.trim()
            ? row.groups.split(',').map((s) => s.trim()).filter(Boolean)
            : undefined;
        if (existing) {
          if (mode === 'create_only') continue;
          updateCustomerRecord(tenant.slug, existing.id, {
            customerNo: row.customerNo ? String(row.customerNo) : undefined,
            enabled: typeof row.enabled === 'boolean' ? row.enabled : undefined,
            firstName: row.firstName !== undefined ? String(row.firstName) : undefined,
            lastName: row.lastName !== undefined ? String(row.lastName) : undefined,
            name: row.name !== undefined ? String(row.name) : undefined,
            phone: row.phone !== undefined ? String(row.phone) : undefined,
            groups,
          });
        } else {
          if (mode === 'update_only') continue;
          createCustomerRecord(tenant.slug, {
            customerNo: row.customerNo ? String(row.customerNo) : undefined,
            enabled: typeof row.enabled === 'boolean' ? row.enabled : true,
            firstName: row.firstName ? String(row.firstName) : '',
            lastName: row.lastName ? String(row.lastName) : '',
            name: row.name ? String(row.name) : undefined,
            email,
            phone: row.phone ? String(row.phone) : '',
            groups: groups ?? [],
            addresses: Array.isArray(row.addresses) ? (row.addresses as Customer['addresses']) : [],
          });
        }
      }
      break;
    }

    case 'customer_groups': {
      const existing = getCustomerGroups(tenant.slug);
      for (const row of parsedItems) {
        const id = String(row.id).trim();
        const exists = existing.some((g) => g.id === id);
        if (exists && mode === 'create_only') continue;
        if (!exists && mode === 'update_only') continue;
        upsertCustomerGroup(tenant.slug, {
          id,
          name: String(row.name).trim(),
          description: row.description ? String(row.description) : '',
        });
      }
      break;
    }

    case 'coupons': {
      if (seed) {
        const defaultPromoId = seed.promotions[0]?.id ?? crypto.randomUUID();
        for (const row of parsedItems) {
          const code = String(row.code).trim().toUpperCase();
          const existing = seed.coupons.find((c) => c.code.toUpperCase() === code);
          if (existing) {
            if (mode === 'create_only') continue;
            if (typeof row.is_active === 'boolean') existing.is_active = row.is_active;
            if (row.max_redemptions !== undefined && row.max_redemptions !== '') {
              existing.max_redemptions =
                row.max_redemptions === null ? null : Number(row.max_redemptions);
            }
            if (row.starts_at !== undefined) {
              existing.starts_at = row.starts_at ? String(row.starts_at) : null;
            }
            if (row.ends_at !== undefined) {
              existing.ends_at = row.ends_at ? String(row.ends_at) : null;
            }
          } else {
            if (mode === 'update_only') continue;
            seed.coupons.push({
              id: crypto.randomUUID(),
              tenant_id: tenant.id,
              promotion_id:
                row.promotion_id && String(row.promotion_id).trim()
                  ? String(row.promotion_id).trim()
                  : defaultPromoId,
              code,
              max_redemptions:
                row.max_redemptions !== undefined &&
                row.max_redemptions !== '' &&
                row.max_redemptions !== null
                  ? Number(row.max_redemptions)
                  : null,
              redemptions_count: 0,
              is_active: typeof row.is_active === 'boolean' ? row.is_active : true,
              starts_at: row.starts_at ? String(row.starts_at) : null,
              ends_at: row.ends_at ? String(row.ends_at) : null,
            });
          }
        }
      }
      break;
    }

    case 'content_assets': {
      const existing = listContentAssets(tenant.id, tenant, settings);
      const now = new Date().toISOString();
      for (const row of parsedItems) {
        const id = String(row.id).trim();
        const current = existing.find((a) => a.id === id);
        if (current && mode === 'create_only') continue;
        if (!current && mode === 'update_only') continue;
        upsertContentAsset(
          tenant.id,
          {
            id,
            name: String(row.name).trim(),
            description: String(row.description ?? ''),
            slotType: String(row.slotType ?? 'Custom Slot'),
            isOnline: typeof row.isOnline === 'boolean' ? row.isOnline : true,
            onlineFrom: row.onlineFrom ? String(row.onlineFrom) : null,
            onlineTo: row.onlineTo ? String(row.onlineTo) : null,
            body: String(row.body ?? ''),
            customFields: Array.isArray(row.customFields)
              ? (row.customFields as ContentAsset['customFields'])
              : [],
            customAttributes: {},
            createdAt: current?.createdAt ?? now,
            updatedAt: now,
          },
          tenant,
          settings
        );
      }
      break;
    }

    case 'system_objects': {
      for (const row of parsedItems) {
        const objType = String(row.objectType) as SystemObjectType;
        const currentDetail = getSystemObjectDetail(tenant.id, objType);
        if (Array.isArray(row.groups)) {
          for (const g of row.groups as Array<Record<string, unknown>>) {
            if (g.id && g.name) {
              upsertSystemObjectGroup(tenant.id, objType, {
                id: String(g.id),
                name: String(g.name),
                description: g.description ? String(g.description) : undefined,
                attributeIds: Array.isArray(g.attributeIds) ? (g.attributeIds as string[]) : [],
              });
            }
          }
        }
        if (Array.isArray(row.attributeDefinitions)) {
          for (const attr of row.attributeDefinitions as Array<Record<string, unknown>>) {
            if (attr.id && attr.label) {
              const attrId = String(attr.id);
              const def = {
                id: attrId,
                label: String(attr.label),
                type: (attr.type as 'string') || 'string',
                helpText: attr.helpText ? String(attr.helpText) : undefined,
                group: attr.group ? String(attr.group) : 'general',
                required: Boolean(attr.required),
              };
              const existsAttr = currentDetail.attributeDefinitions.some((a) => a.id === attrId);
              if (existsAttr) {
                updateSystemObjectAttribute(tenant.id, objType, attrId, def);
              } else {
                addSystemObjectAttribute(tenant.id, objType, def);
              }
            }
          }
        }
      }
      break;
    }

    case 'orders':
      break;
  }

  const job = recordImportExportJob(tenant.slug, {
    process: 'import',
    entity,
    format,
    filename,
    mode,
    resultSummary: `${report.summary.toCreate} creados · ${report.summary.toUpdate} actualizados · ${report.summary.unchanged} omitidos`,
    status: 'completed',
  });

  return { report, job };
}

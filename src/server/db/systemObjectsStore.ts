import type {
  AttributeDefinition,
  AttributeGroupDefinition,
  CustomAttributeType,
  SystemObjectDetail,
  SystemObjectSummary,
  SystemObjectType,
} from '../../shared/types/index.js';

export const SYSTEM_OBJECT_META: Record<
  SystemObjectType,
  { label: string; description: string }
> = {
  Product: {
    label: 'Product',
    description: 'Atributos personalizados para productos Standard, Master y Variaciones.',
  },
  Category: {
    label: 'Category',
    description: 'Atributos extendidos para categorías y navegación del catálogo.',
  },
  Customer: {
    label: 'Customer',
    description: 'Atributos personalizados del perfil de cliente (RFC, fecha de nacimiento, nivel, etc.).',
  },
  Basket: {
    label: 'Basket',
    description: 'Atributos personalizados del carrito activo (notas de regalo, empaque, etc.).',
  },
  Order: {
    label: 'Order',
    description: 'Campos adicionales para órdenes de clientes, logística y seguimiento.',
  },
  SitePreferences: {
    label: 'SitePreferences',
    description: 'Preferencias personalizadas globales por tienda en el Business Manager.',
  },
  ContentAsset: {
    label: 'ContentAsset',
    description: 'Atributos globales compartidos para Content Assets y Slots de contenido.',
  },
};

export const VALID_SYSTEM_OBJECT_TYPES: SystemObjectType[] = [
  'Product',
  'Category',
  'Customer',
  'Basket',
  'Order',
  'SitePreferences',
  'ContentAsset',
];

export const VALID_ATTRIBUTE_TYPES: CustomAttributeType[] = [
  'string',
  'text',
  'html',
  'integer',
  'number',
  'boolean',
  'date',
  'datetime',
  'image',
  'email',
  'url',
  'set_of_strings',
  'enum_of_strings',
  'enum',
];

interface ObjectBucket {
  attributes: AttributeDefinition[];
  groups: AttributeGroupDefinition[];
}

function buildDefaults(): Record<SystemObjectType, ObjectBucket> {
  return {
    Product: {
      attributes: [
        {
          id: 'id',
          label: 'ID / SKU',
          type: 'string',
          group: 'general',
          required: true,
          isSystem: true,
        },
        {
          id: 'name',
          label: 'Nombre',
          type: 'string',
          group: 'general',
          required: true,
          isSystem: true,
        },
        {
          id: 'online',
          label: 'Online',
          type: 'boolean',
          group: 'general',
          defaultValue: true,
          isSystem: true,
        },
        {
          id: 'is_fragile',
          label: 'Producto frágil',
          helpText: 'Marca si el envío requiere empaque especial.',
          type: 'boolean',
          defaultValue: false,
          group: 'logistica',
        },
        {
          id: 'care_instructions',
          label: 'Instrucciones de cuidado / uso',
          helpText: 'Recomendaciones de lavado, almacenamiento o consumo.',
          type: 'text',
          group: 'general',
        },
      ],
      groups: [
        {
          id: 'general',
          name: 'General',
          description: 'Información general y cuidados del producto.',
          attributeIds: ['care_instructions'],
        },
        {
          id: 'logistica',
          name: 'Logística',
          description: 'Atributos de empaque y envío.',
          attributeIds: ['is_fragile'],
        },
        {
          id: 'marketing',
          name: 'Marketing',
          description: 'Badges, etiquetas y atributos promocionales.',
          attributeIds: [],
        },
      ],
    },
    Category: {
      attributes: [
        { id: 'id', label: 'ID', type: 'string', group: 'general', required: true, isSystem: true },
        { id: 'name', label: 'Nombre', type: 'string', group: 'general', required: true, isSystem: true },
      ],
      groups: [
        { id: 'general', name: 'General', description: 'Atributos generales de categoría.', attributeIds: [] },
      ],
    },
    Basket: {
      attributes: [
        {
          id: 'gift_note',
          label: 'Nota de regalo',
          helpText: 'Mensaje opcional incluido en el paquete.',
          type: 'text',
          group: 'marketing',
        },
      ],
      groups: [
        { id: 'general', name: 'General', description: 'Datos adicionales del carrito.', attributeIds: [] },
        { id: 'marketing', name: 'Marketing', description: 'Notas y promociones.', attributeIds: ['gift_note'] },
      ],
    },
    Order: {
      attributes: [
        {
          id: 'delivery_window',
          label: 'Horario preferido de entrega',
          helpText: 'Franja horaria solicitada por el cliente.',
          type: 'enum_of_strings',
          enumValues: ['Mañana (9-13h)', 'Tarde (13-18h)', 'Noche (18-21h)'],
          enumOptions: [
            { value: 'morning', label: 'Mañana (9-13h)' },
            { value: 'afternoon', label: 'Tarde (13-18h)' },
            { value: 'evening', label: 'Noche (18-21h)' },
          ],
          group: 'logistica',
        },
      ],
      groups: [
        { id: 'general', name: 'General', description: 'Datos generales de la orden.', attributeIds: [] },
        { id: 'logistica', name: 'Logística', description: 'Entrega y seguimiento.', attributeIds: ['delivery_window'] },
      ],
    },
    SitePreferences: {
      attributes: [
        {
          id: 'announcement_accent_tag',
          label: 'Etiqueta destacada de campaña',
          helpText: 'Texto corto promocional reutilizable en la tienda.',
          type: 'string',
          group: 'marketing',
        },
      ],
      groups: [
        { id: 'general', name: 'General', description: 'Preferencias personalizadas generales.', attributeIds: [] },
        { id: 'marketing', name: 'Marketing', description: 'Campañas y etiquetas.', attributeIds: ['announcement_accent_tag'] },
      ],
    },
    ContentAsset: {
      attributes: [],
      groups: [
        { id: 'general', name: 'General', description: 'Atributos globales de slots de contenido.', attributeIds: [] },
      ],
    },
    Customer: {
      attributes: [
        {
          id: 'customerNo',
          label: 'Customer No.',
          type: 'string',
          group: 'general',
          required: true,
          isSystem: true,
        },
        {
          id: 'email',
          label: 'Email',
          type: 'email',
          group: 'general',
          required: true,
          isSystem: true,
        },
        {
          id: 'tax_rfc',
          label: 'RFC (Facturación)',
          helpText: 'RFC opcional para emisión de facturas.',
          type: 'string',
          group: 'general',
        },
      ],
      groups: [
        {
          id: 'general',
          name: 'General',
          description: 'Atributos personalizados del perfil de cliente.',
          attributeIds: ['tax_rfc'],
        },
      ],
    },
  };
}

// tenantId -> objectType -> ObjectBucket
const store = new Map<string, Record<SystemObjectType, ObjectBucket>>();

function ensureTenantStore(tenantId: string): Record<SystemObjectType, ObjectBucket> {
  let bucket = store.get(tenantId);
  if (!bucket) {
    bucket = buildDefaults();
    store.set(tenantId, bucket);
  }
  return bucket;
}

export function isValidSystemObjectType(value: string): value is SystemObjectType {
  return (VALID_SYSTEM_OBJECT_TYPES as string[]).includes(value);
}

export function listSystemObjects(tenantId: string): SystemObjectSummary[] {
  const bucket = ensureTenantStore(tenantId);
  return VALID_SYSTEM_OBJECT_TYPES.map((objectType) => ({
    objectType,
    label: SYSTEM_OBJECT_META[objectType].label,
    description: SYSTEM_OBJECT_META[objectType].description,
    attributeCount: bucket[objectType].attributes.length,
  }));
}

export function getSystemObjectDetail(
  tenantId: string,
  objectType: SystemObjectType
): SystemObjectDetail {
  const entry = ensureTenantStore(tenantId)[objectType];
  return {
    objectType,
    label: SYSTEM_OBJECT_META[objectType].label,
    description: SYSTEM_OBJECT_META[objectType].description,
    attributeCount: entry.attributes.length,
    attributeDefinitions: entry.attributes.map((a) => ({ ...a })),
    groups: entry.groups.map((g) => ({ ...g, attributeIds: [...g.attributeIds] })),
  };
}

function syncAttributeGroupMembership(entry: ObjectBucket, attr: AttributeDefinition): void {
  const targetGroupId = attr.group || '';
  for (const g of entry.groups) {
    g.attributeIds = g.attributeIds.filter((id) => id !== attr.id);
    if (g.id === targetGroupId && !attr.isSystem) {
      g.attributeIds.push(attr.id);
    }
  }
}

export function addSystemObjectAttribute(
  tenantId: string,
  objectType: SystemObjectType,
  attr: AttributeDefinition
): SystemObjectDetail {
  const entry = ensureTenantStore(tenantId)[objectType];
  entry.attributes = [...entry.attributes, attr];
  syncAttributeGroupMembership(entry, attr);
  return getSystemObjectDetail(tenantId, objectType);
}

export function updateSystemObjectAttribute(
  tenantId: string,
  objectType: SystemObjectType,
  attrId: string,
  updated: AttributeDefinition
): SystemObjectDetail | null {
  const entry = ensureTenantStore(tenantId)[objectType];
  const idx = entry.attributes.findIndex((a) => a.id === attrId);
  if (idx < 0) return null;
  if (entry.attributes[idx].isSystem) return null;
  const copy = [...entry.attributes];
  copy[idx] = updated;
  entry.attributes = copy;
  syncAttributeGroupMembership(entry, updated);
  return getSystemObjectDetail(tenantId, objectType);
}

export function deleteSystemObjectAttribute(
  tenantId: string,
  objectType: SystemObjectType,
  attrId: string
): boolean {
  const entry = ensureTenantStore(tenantId)[objectType];
  const target = entry.attributes.find((a) => a.id === attrId);
  if (!target || target.isSystem) return false;
  entry.attributes = entry.attributes.filter((a) => a.id !== attrId);
  for (const g of entry.groups) {
    g.attributeIds = g.attributeIds.filter((id) => id !== attrId);
  }
  return true;
}

export function upsertSystemObjectGroup(
  tenantId: string,
  objectType: SystemObjectType,
  group: AttributeGroupDefinition
): SystemObjectDetail {
  const entry = ensureTenantStore(tenantId)[objectType];
  const idx = entry.groups.findIndex((g) => g.id === group.id);
  if (idx >= 0) {
    entry.groups[idx] = { ...group, attributeIds: [...group.attributeIds] };
  } else {
    entry.groups.push({ ...group, attributeIds: [...group.attributeIds] });
  }
  // Sincronizar `attr.group` con los attributeIds asignados
  for (const attr of entry.attributes) {
    if (attr.isSystem) continue;
    if (group.attributeIds.includes(attr.id)) {
      attr.group = group.id;
      for (const other of entry.groups) {
        if (other.id !== group.id) {
          other.attributeIds = other.attributeIds.filter((id) => id !== attr.id);
        }
      }
    } else if (attr.group === group.id) {
      attr.group = undefined;
    }
  }
  return getSystemObjectDetail(tenantId, objectType);
}

export function reorderSystemObjectGroups(
  tenantId: string,
  objectType: SystemObjectType,
  orderedIds: string[]
): SystemObjectDetail {
  const entry = ensureTenantStore(tenantId)[objectType];
  const byId = new Map(entry.groups.map((g) => [g.id, g]));
  const next: AttributeGroupDefinition[] = [];
  for (const id of orderedIds) {
    const found = byId.get(id);
    if (found) {
      next.push(found);
      byId.delete(id);
    }
  }
  for (const remaining of byId.values()) next.push(remaining);
  entry.groups = next;
  return getSystemObjectDetail(tenantId, objectType);
}

export function deleteSystemObjectGroup(
  tenantId: string,
  objectType: SystemObjectType,
  groupId: string
): boolean {
  const entry = ensureTenantStore(tenantId)[objectType];
  const before = entry.groups.length;
  entry.groups = entry.groups.filter((g) => g.id !== groupId);
  if (entry.groups.length === before) return false;
  for (const attr of entry.attributes) {
    if (attr.group === groupId) attr.group = undefined;
  }
  return true;
}

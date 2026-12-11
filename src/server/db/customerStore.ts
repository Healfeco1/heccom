import crypto from 'node:crypto';
import type {
  Customer,
  CustomerAddress,
  CustomerGroup,
  PublicCustomer,
} from '../../shared/types/customer.js';

const customersByTenant = new Map<string, Customer[]>();
const groupsByTenant = new Map<string, CustomerGroup[]>();
const sessionsByToken = new Map<string, { tenant: string; customerId: string; createdAt: number }>();
const resetTokens = new Map<
  string,
  { tenant: string; customerId: string; email: string; expiresAt: number }
>();

function computeNextCustomerNoFromList(list: Customer[]): string {
  let maxNum = 0;
  for (const c of list) {
    const parsed = Number.parseInt(String(c.customerNo ?? '').replace(/[^\d]/g, ''), 10);
    if (Number.isFinite(parsed) && parsed > maxNum) {
      maxNum = parsed;
    }
  }
  return String(maxNum + 1).padStart(8, '0');
}

export function generateCustomerNo(tenantSlug: string): string {
  const list = getCustomerStore(tenantSlug);
  return computeNextCustomerNoFromList(list);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function toPublicCustomer(c: Customer): PublicCustomer {
  const { passwordHash: _omit, ...rest } = c;
  return {
    ...rest,
    groups: [...rest.groups],
    addresses: rest.addresses.map((a) => ({ ...a })),
    customAttributes: { ...rest.customAttributes },
  };
}

function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function seedGroups(): CustomerGroup[] {
  const now = new Date().toISOString();
  return [
    { id: 'vip', name: 'VIP', description: 'Clientes frecuentes con beneficios preferenciales.', createdAt: now },
    { id: 'mayoristas', name: 'Mayoristas', description: 'Compras por volumen o distribuidores.', createdAt: now },
    { id: 'frecuentes', name: 'Frecuentes', description: 'Clientes con más de 2 compras.', createdAt: now },
  ];
}

function seedCustomers(tenantSlug: string): Customer[] {
  const now = new Date().toISOString();
  const demoPass = hashPassword('Demo1234!');
  return [
    {
      id: crypto.randomUUID(),
      tenant: tenantSlug,
      customerNo: '00000001',
      enabled: true,
      firstName: 'Sofía',
      lastName: 'Ramírez',
      name: 'Sofía Ramírez',
      email: 'sofia.demo@correo.mx',
      phone: '3312345678',
      passwordHash: demoPass,
      groups: ['vip', 'frecuentes'],
      addresses: [
        {
          id: 'casa',
          label: 'Casa',
          recipientName: 'Sofía Ramírez',
          firstName: 'Sofía',
          lastName: 'Ramírez',
          phone: '3312345678',
          street: 'Av. Vallarta',
          extNumber: '2450',
          intNumber: 'Depto 4B',
          neighborhood: 'Arcos Vallarta',
          city: 'Guadalajara',
          state: 'Jalisco',
          postalCode: '44130',
          country: 'México',
          references: 'Edificio blanco junto al café',
          rfc: '',
          isDefaultShipping: true,
          isDefaultBilling: true,
        },
      ],
      customAttributes: {},
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function getCustomerStore(tenantSlug: string): Customer[] {
  const key = tenantSlug.toLowerCase();
  let list = customersByTenant.get(key);
  if (!list) {
    list = seedCustomers(key);
    customersByTenant.set(key, list);
  }
  return list;
}

export function getCustomerGroups(tenantSlug: string): CustomerGroup[] {
  const key = tenantSlug.toLowerCase();
  let list = groupsByTenant.get(key);
  if (!list) {
    list = seedGroups();
    groupsByTenant.set(key, list);
  }
  return list;
}

export function upsertCustomerGroup(
  tenantSlug: string,
  input: { id?: string; name: string; description?: string }
): CustomerGroup {
  const list = getCustomerGroups(tenantSlug);
  const id = (
    input.id?.trim() ||
    input.name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
  );
  const existingIdx = list.findIndex((g) => g.id === id);
  const now = new Date().toISOString();
  const record: CustomerGroup = {
    id: id || `group-${Date.now().toString(36)}`,
    name: input.name.trim(),
    description: input.description?.trim() ?? '',
    createdAt: existingIdx >= 0 ? list[existingIdx].createdAt : now,
  };
  if (existingIdx >= 0) list[existingIdx] = record;
  else list.push(record);
  return record;
}

export function deleteCustomerGroup(tenantSlug: string, groupId: string): boolean {
  const list = getCustomerGroups(tenantSlug);
  const idx = list.findIndex((g) => g.id === groupId);
  if (idx < 0) return false;
  list.splice(idx, 1);
  // Quitar referencia del grupo en los clientes
  for (const c of getCustomerStore(tenantSlug)) {
    c.groups = c.groups.filter((g) => g !== groupId);
  }
  return true;
}

export function findCustomerByEmail(tenantSlug: string, email: string): Customer | null {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  return (
    getCustomerStore(tenantSlug).find((c) => c.email.trim().toLowerCase() === normalized) ?? null
  );
}

export function findCustomerById(tenantSlug: string, id: string): Customer | null {
  return getCustomerStore(tenantSlug).find((c) => c.id === id) ?? null;
}

export function createCustomerRecord(
  tenantSlug: string,
  input: {
    customerNo?: string;
    enabled?: boolean;
    firstName?: string;
    lastName?: string;
    name?: string;
    email: string;
    phone?: string;
    password?: string;
    groups?: string[];
    addresses?: CustomerAddress[];
    customAttributes?: Record<string, unknown>;
  }
): Customer {
  const list = getCustomerStore(tenantSlug);
  const now = new Date().toISOString();
  const split = input.firstName || input.lastName
    ? { firstName: input.firstName?.trim() ?? '', lastName: input.lastName?.trim() ?? '' }
    : splitName(input.name ?? '');
  const fullName =
    input.name?.trim() || [split.firstName, split.lastName].filter(Boolean).join(' ') || input.email;

  const customer: Customer = {
    id: crypto.randomUUID(),
    tenant: tenantSlug.toLowerCase(),
    customerNo: input.customerNo?.trim() || generateCustomerNo(tenantSlug),
    enabled: input.enabled ?? true,
    firstName: split.firstName,
    lastName: split.lastName,
    name: fullName,
    email: input.email.trim().toLowerCase(),
    phone: input.phone?.trim() ?? '',
    passwordHash: hashPassword(input.password || crypto.randomBytes(12).toString('hex')),
    groups: Array.isArray(input.groups) ? [...input.groups] : [],
    addresses: Array.isArray(input.addresses) ? input.addresses.map((a) => ({ ...a })) : [],
    customAttributes: input.customAttributes ? { ...input.customAttributes } : {},
    lastLoginAt: null,
    createdAt: now,
    updatedAt: now,
  };

  list.unshift(customer);
  return customer;
}

export function updateCustomerRecord(
  tenantSlug: string,
  id: string,
  patch: {
    customerNo?: string;
    enabled?: boolean;
    firstName?: string;
    lastName?: string;
    name?: string;
    email?: string;
    phone?: string;
    password?: string;
    groups?: string[];
    customAttributes?: Record<string, unknown>;
    lastLoginAt?: string | null;
  }
): Customer | null {
  const customer = findCustomerById(tenantSlug, id);
  if (!customer) return null;

  if (patch.customerNo !== undefined && patch.customerNo.trim()) {
    customer.customerNo = patch.customerNo.trim();
  }
  if (patch.enabled !== undefined) customer.enabled = patch.enabled;
  if (patch.email !== undefined && patch.email.trim()) {
    customer.email = patch.email.trim().toLowerCase();
  }
  if (patch.phone !== undefined) customer.phone = patch.phone.trim();

  if (patch.firstName !== undefined || patch.lastName !== undefined) {
    customer.firstName = patch.firstName !== undefined ? patch.firstName.trim() : customer.firstName;
    customer.lastName = patch.lastName !== undefined ? patch.lastName.trim() : customer.lastName;
    customer.name = [customer.firstName, customer.lastName].filter(Boolean).join(' ') || customer.name;
  } else if (patch.name !== undefined && patch.name.trim()) {
    const split = splitName(patch.name);
    customer.firstName = split.firstName;
    customer.lastName = split.lastName;
    customer.name = patch.name.trim();
  }

  if (patch.password && patch.password.trim()) {
    customer.passwordHash = hashPassword(patch.password.trim());
  }
  if (patch.groups !== undefined) {
    customer.groups = [...patch.groups];
  }
  if (patch.customAttributes !== undefined) {
    customer.customAttributes = { ...customer.customAttributes, ...patch.customAttributes };
  }
  if (patch.lastLoginAt !== undefined) {
    customer.lastLoginAt = patch.lastLoginAt;
  }

  customer.updatedAt = new Date().toISOString();
  return customer;
}

export function deleteCustomerRecord(tenantSlug: string, id: string): boolean {
  const list = getCustomerStore(tenantSlug);
  const idx = list.findIndex((c) => c.id === id);
  if (idx < 0) return false;
  list.splice(idx, 1);
  return true;
}

/**
 * Crea o actualiza una dirección respetando exclusividad de isDefaultShipping / isDefaultBilling.
 */
export function upsertCustomerAddress(
  tenantSlug: string,
  customerId: string,
  input: Partial<CustomerAddress> & { id?: string }
): CustomerAddress | null {
  const customer = findCustomerById(tenantSlug, customerId);
  if (!customer) return null;

  const existingIdx = input.id ? customer.addresses.findIndex((a) => a.id === input.id) : -1;
  const existing = existingIdx >= 0 ? customer.addresses[existingIdx] : null;

  const isFirst = customer.addresses.length === 0;
  const isDefaultShipping =
    input.isDefaultShipping !== undefined
      ? Boolean(input.isDefaultShipping)
      : existing
        ? existing.isDefaultShipping
        : isFirst;
  const isDefaultBilling =
    input.isDefaultBilling !== undefined
      ? Boolean(input.isDefaultBilling)
      : existing
        ? existing.isDefaultBilling
        : isFirst;

  if (isDefaultShipping) {
    for (const a of customer.addresses) a.isDefaultShipping = false;
  }
  if (isDefaultBilling) {
    for (const a of customer.addresses) a.isDefaultBilling = false;
  }

  const addrId =
    input.id?.trim() ||
    existing?.id ||
    `addr-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;

  const firstName = input.firstName !== undefined ? input.firstName.trim() : existing?.firstName ?? customer.firstName;
  const lastName = input.lastName !== undefined ? input.lastName.trim() : existing?.lastName ?? customer.lastName;
  const recipientName =
    input.recipientName?.trim() ||
    [firstName, lastName].filter(Boolean).join(' ') ||
    existing?.recipientName ||
    customer.name;

  const record: CustomerAddress = {
    id: addrId,
    label: input.label?.trim() || existing?.label || addrId,
    recipientName,
    firstName,
    lastName,
    phone: input.phone !== undefined ? input.phone.trim() : existing?.phone ?? customer.phone,
    street: input.street !== undefined ? input.street.trim() : existing?.street ?? '',
    extNumber: input.extNumber !== undefined ? input.extNumber.trim() : existing?.extNumber ?? '',
    intNumber: input.intNumber !== undefined ? input.intNumber.trim() : existing?.intNumber ?? '',
    neighborhood:
      input.neighborhood !== undefined ? input.neighborhood.trim() : existing?.neighborhood ?? '',
    city: input.city !== undefined ? input.city.trim() : existing?.city ?? '',
    state: input.state !== undefined ? input.state.trim() : existing?.state ?? '',
    postalCode: input.postalCode !== undefined ? input.postalCode.trim() : existing?.postalCode ?? '',
    country: input.country?.trim() || existing?.country || 'México',
    references: input.references !== undefined ? input.references.trim() : existing?.references ?? '',
    rfc: input.rfc !== undefined ? input.rfc.trim().toUpperCase() : existing?.rfc ?? '',
    isDefaultShipping,
    isDefaultBilling,
  };

  if (existingIdx >= 0) customer.addresses[existingIdx] = record;
  else customer.addresses.push(record);

  customer.updatedAt = new Date().toISOString();
  return record;
}

export function deleteCustomerAddress(
  tenantSlug: string,
  customerId: string,
  addressId: string
): boolean {
  const customer = findCustomerById(tenantSlug, customerId);
  if (!customer) return false;
  const idx = customer.addresses.findIndex((a) => a.id === addressId);
  if (idx < 0) return false;
  const [removed] = customer.addresses.splice(idx, 1);
  if (removed.isDefaultShipping && customer.addresses[0]) {
    customer.addresses[0].isDefaultShipping = true;
  }
  if (removed.isDefaultBilling && customer.addresses[0]) {
    customer.addresses[0].isDefaultBilling = true;
  }
  customer.updatedAt = new Date().toISOString();
  return true;
}

// ---------------------------------------------------------------------------
// Sesiones de cliente y tokens de restablecimiento (30 min)
// ---------------------------------------------------------------------------

export function createCustomerSession(tenantSlug: string, customerId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessionsByToken.set(token, {
    tenant: tenantSlug.toLowerCase(),
    customerId,
    createdAt: Date.now(),
  });
  return token;
}

export function resolveCustomerByToken(tenantSlug: string, token: string | null): Customer | null {
  if (!token) return null;
  const session = sessionsByToken.get(token.trim());
  if (!session || session.tenant !== tenantSlug.toLowerCase()) return null;
  const customer = findCustomerById(tenantSlug, session.customerId);
  if (!customer || !customer.enabled) return null;
  return customer;
}

export function createPasswordResetToken(
  tenantSlug: string,
  customer: Customer
): { token: string; expiresAt: number } {
  const token = crypto.randomBytes(24).toString('hex');
  const expiresAt = Date.now() + 30 * 60 * 1000; // 30 minutos
  resetTokens.set(token, {
    tenant: tenantSlug.toLowerCase(),
    customerId: customer.id,
    email: customer.email,
    expiresAt,
  });
  return { token, expiresAt };
}

export function consumePasswordResetToken(
  tenantSlug: string,
  token: string,
  newPassword: string
): Customer | null {
  const entry = resetTokens.get(token.trim());
  if (!entry) return null;
  if (entry.tenant !== tenantSlug.toLowerCase() || Date.now() > entry.expiresAt) {
    resetTokens.delete(token.trim());
    return null;
  }
  const updated = updateCustomerRecord(tenantSlug, entry.customerId, { password: newPassword });
  resetTokens.delete(token.trim());
  return updated;
}

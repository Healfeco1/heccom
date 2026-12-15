import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Customer,
  CustomerAddress,
  UserRole,
} from '../../shared/types/customer.js';
import { AppError } from '../middlewares/errorHandler.js';
import {
  ACCOUNT_LOCKOUT_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
  resolveBmSessionTtlMs,
  SF_SESSION_IDLE_MS,
} from '../security/authSecurity.js';
import {
  createCustomerRecord as createCustomerMock,
  createCustomerSession as createCustomerSessionMock,
  deleteCustomerAddress as deleteCustomerAddressMock,
  deleteCustomerRecord as deleteCustomerMock,
  findCustomerByEmail as findCustomerByEmailMock,
  findCustomerById as findCustomerByIdMock,
  generateCustomerNo as generateCustomerNoMock,
  getCustomerStore as getCustomerStoreMock,
  hashPassword,
  isCustomerLocked,
  recordFailedLoginAttempt as recordFailedLoginMock,
  resetFailedLoginAttempts as resetFailedLoginMock,
  resolveCustomerSessionStatus as resolveCustomerSessionMock,
  updateCustomerRecord as updateCustomerMock,
  upsertCustomerAddress as upsertCustomerAddressMock,
} from './customerStore.js';
import { isMockDataMode } from './runtimeMode.js';
import { getSupabaseAdminClient } from './supabaseClient.js';

export type SessionScope = 'sf' | 'bm';

export type PersistedSessionResolution =
  | { status: 'ok'; customer: Customer; sessionTenantId: string; sessionTenantSlug: string }
  | { status: 'disabled'; customer: Customer }
  | { status: 'locked'; customer: Customer }
  | { status: 'tenant_mismatch'; customer: Customer }
  | { status: 'invalid' };

function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production';
}

function getDbClientOrThrow(): SupabaseClient | null {
  const client = getSupabaseAdminClient();
  if (client) return client;
  if (isProductionRuntime() || !isMockDataMode()) {
    throw new AppError(
      503,
      'DATABASE_NOT_CONFIGURED',
      'Supabase no está configurado en el servidor para persistir clientes y sesiones.'
    );
  }
  return null;
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

function normalizeUserRole(raw: unknown): UserRole {
  if (
    raw === 'store_admin' ||
    raw === 'super_admin' ||
    raw === 'merchandiser' ||
    raw === 'support' ||
    raw === 'customer'
  ) {
    return raw;
  }
  return 'customer';
}

function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function mapAddressRow(row: Record<string, unknown>): CustomerAddress {
  return {
    id: String(row.id ?? ''),
    label: String(row.label ?? ''),
    recipientName: String(row.recipient_name ?? ''),
    firstName: String(row.first_name ?? ''),
    lastName: String(row.last_name ?? ''),
    phone: String(row.phone ?? ''),
    street: String(row.street ?? ''),
    extNumber: String(row.ext_number ?? ''),
    intNumber: String(row.int_number ?? ''),
    neighborhood: String(row.neighborhood ?? ''),
    city: String(row.city ?? ''),
    state: String(row.state ?? ''),
    postalCode: String(row.postal_code ?? ''),
    country: String(row.country ?? 'México'),
    references: String(row.references_note ?? ''),
    rfc: String(row.rfc ?? ''),
    isDefaultShipping: Boolean(row.is_default_shipping),
    isDefaultBilling: Boolean(row.is_default_billing),
  };
}

function mapCustomerRow(
  row: Record<string, unknown>,
  tenantSlug: string,
  addresses: CustomerAddress[] = [],
  groups: string[] = []
): Customer {
  return {
    id: String(row.id),
    tenant: tenantSlug.toLowerCase(),
    customerNo: String(row.customer_no ?? '00000001'),
    enabled: row.enabled !== false,
    role: normalizeUserRole(row.role),
    failedLoginAttempts: Number(row.failed_login_attempts ?? 0) || 0,
    lockedUntil: typeof row.locked_until === 'string' ? row.locked_until : null,
    firstName: String(row.first_name ?? ''),
    lastName: String(row.last_name ?? ''),
    name: String(row.name ?? row.email ?? ''),
    email: String(row.email ?? '').trim().toLowerCase(),
    phone: String(row.phone ?? ''),
    passwordHash: String(row.password_hash ?? ''),
    groups,
    addresses,
    customAttributes:
      row.custom_attributes && typeof row.custom_attributes === 'object'
        ? (row.custom_attributes as Record<string, unknown>)
        : {},
    lastLoginAt: typeof row.last_login_at === 'string' ? row.last_login_at : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

async function fetchCustomerRelations(
  supabase: SupabaseClient,
  tenantId: string,
  customerId: string
): Promise<{ addresses: CustomerAddress[]; groups: string[] }> {
  const [addrRes, grpRes] = await Promise.all([
    supabase
      .from('customer_addresses')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('customer_id', customerId)
      .order('created_at', { ascending: true }),
    supabase
      .from('customer_group_members')
      .select('group_id')
      .eq('tenant_id', tenantId)
      .eq('customer_id', customerId),
  ]);

  const addresses = (addrRes.data ?? []).map((r) => mapAddressRow(r as Record<string, unknown>));
  const groups = (grpRes.data ?? []).map((r) => String((r as Record<string, unknown>).group_id));
  return { addresses, groups };
}

export async function generateCustomerNoDb(
  tenantId: string,
  tenantSlug: string
): Promise<string> {
  const supabase = getDbClientOrThrow();
  if (!supabase) return generateCustomerNoMock(tenantSlug);

  const { data, error } = await supabase
    .from('customers')
    .select('customer_no')
    .eq('tenant_id', tenantId);

  if (error) {
    console.error('[CustomerRepo] Error generando customer_no:', error);
    throw new AppError(500, 'CUSTOMER_NO_FAILED', 'No se pudo generar el número de cliente', error.message);
  }

  let maxNum = 0;
  for (const row of data ?? []) {
    const parsed = Number.parseInt(
      String((row as Record<string, unknown>).customer_no ?? '').replace(/[^\d]/g, ''),
      10
    );
    if (Number.isFinite(parsed) && parsed > maxNum) {
      maxNum = parsed;
    }
  }
  return String(maxNum + 1).padStart(8, '0');
}

export async function findCustomerByEmailDb(
  tenantId: string,
  tenantSlug: string,
  email: string
): Promise<Customer | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;

  const supabase = getDbClientOrThrow();
  if (!supabase) return findCustomerByEmailMock(tenantSlug, normalized);

  const { data, error } = await supabase
    .from('customers')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('email', normalized)
    .maybeSingle<Record<string, unknown>>();

  if (error) {
    console.error('[CustomerRepo] Error buscando cliente por email:', error);
    throw new AppError(500, 'CUSTOMER_LOOKUP_FAILED', 'Error al consultar la cuenta', error.message);
  }

  if (!data) return null;
  const rel = await fetchCustomerRelations(supabase, tenantId, String(data.id));
  return mapCustomerRow(data, tenantSlug, rel.addresses, rel.groups);
}

export async function findCustomerByIdDb(
  tenantId: string,
  tenantSlug: string,
  customerId: string
): Promise<Customer | null> {
  const supabase = getDbClientOrThrow();
  if (!supabase) return findCustomerByIdMock(tenantSlug, customerId);

  const { data, error } = await supabase
    .from('customers')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('id', customerId)
    .maybeSingle<Record<string, unknown>>();

  if (error) {
    console.error('[CustomerRepo] Error buscando cliente por ID:', error);
    throw new AppError(500, 'CUSTOMER_LOOKUP_FAILED', 'Error al consultar el cliente', error.message);
  }

  if (!data) return null;
  const rel = await fetchCustomerRelations(supabase, tenantId, String(data.id));
  return mapCustomerRow(data, tenantSlug, rel.addresses, rel.groups);
}

export async function listCustomersDb(
  tenantId: string,
  tenantSlug: string
): Promise<Customer[]> {
  const supabase = getDbClientOrThrow();
  if (!supabase) return getCustomerStoreMock(tenantSlug);

  const [custRes, addrRes, grpRes] = await Promise.all([
    supabase
      .from('customers')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false }),
    supabase.from('customer_addresses').select('*').eq('tenant_id', tenantId),
    supabase.from('customer_group_members').select('customer_id, group_id').eq('tenant_id', tenantId),
  ]);

  if (custRes.error) {
    console.error('[CustomerRepo] Error listando clientes:', custRes.error);
    throw new AppError(500, 'CUSTOMERS_LIST_FAILED', 'No se pudo cargar la lista de clientes', custRes.error.message);
  }

  const addrByCustomer = new Map<string, CustomerAddress[]>();
  for (const row of addrRes.data ?? []) {
    const r = row as Record<string, unknown>;
    const cid = String(r.customer_id);
    const list = addrByCustomer.get(cid) ?? [];
    list.push(mapAddressRow(r));
    addrByCustomer.set(cid, list);
  }

  const grpByCustomer = new Map<string, string[]>();
  for (const row of grpRes.data ?? []) {
    const r = row as Record<string, unknown>;
    const cid = String(r.customer_id);
    const list = grpByCustomer.get(cid) ?? [];
    list.push(String(r.group_id));
    grpByCustomer.set(cid, list);
  }

  return (custRes.data ?? []).map((row) => {
    const r = row as Record<string, unknown>;
    const cid = String(r.id);
    return mapCustomerRow(r, tenantSlug, addrByCustomer.get(cid) ?? [], grpByCustomer.get(cid) ?? []);
  });
}

export async function createCustomerDb(
  tenantId: string,
  tenantSlug: string,
  input: {
    customerNo?: string;
    enabled?: boolean;
    role?: UserRole;
    firstName?: string;
    lastName?: string;
    name?: string;
    email: string;
    phone?: string;
    password?: string;
    groups?: string[];
    customAttributes?: Record<string, unknown>;
    lastLoginAt?: string | null;
  }
): Promise<Customer> {
  const supabase = getDbClientOrThrow();
  if (!supabase) {
    return createCustomerMock(tenantSlug, input);
  }

  const email = input.email.trim().toLowerCase();
  const split =
    input.firstName || input.lastName
      ? { firstName: input.firstName?.trim() ?? '', lastName: input.lastName?.trim() ?? '' }
      : splitName(input.name ?? '');
  const fullName =
    input.name?.trim() || [split.firstName, split.lastName].filter(Boolean).join(' ') || email;
  const customerNo = input.customerNo?.trim() || (await generateCustomerNoDb(tenantId, tenantSlug));
  const passwordHash = hashPassword(input.password || crypto.randomBytes(16).toString('hex'));

  const insertPayload: Record<string, unknown> = {
    tenant_id: tenantId,
    customer_no: customerNo,
    enabled: input.enabled ?? true,
    role: input.role ?? 'customer',
    failed_login_attempts: 0,
    locked_until: null,
    first_name: split.firstName,
    last_name: split.lastName,
    name: fullName,
    email,
    phone: input.phone?.trim() ?? '',
    password_hash: passwordHash,
    custom_attributes: input.customAttributes ?? {},
    last_login_at: input.lastLoginAt ?? null,
  };

  const { data, error } = await supabase
    .from('customers')
    .insert(insertPayload)
    .select('*')
    .single<Record<string, unknown>>();

  if (error || !data) {
    console.error('[CustomerRepo] Error insertando en public.customers:', error);
    if (error?.code === '23505') {
      throw new AppError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'Ya existe una cuenta registrada con este correo en esta tienda'
      );
    }
    throw new AppError(
      500,
      'CUSTOMER_CREATE_FAILED',
      'No se pudo registrar la cuenta en la base de datos',
      error?.message
    );
  }

  const groups = Array.isArray(input.groups) ? input.groups.filter(Boolean) : [];
  if (groups.length > 0) {
    await supabase.from('customer_group_members').upsert(
      groups.map((gid) => ({
        tenant_id: tenantId,
        customer_id: String(data.id),
        group_id: gid,
      })),
      { onConflict: 'tenant_id,customer_id,group_id' }
    );
  }

  return mapCustomerRow(data, tenantSlug, [], groups);
}

export async function updateCustomerDb(
  tenantId: string,
  tenantSlug: string,
  customerId: string,
  patch: {
    customerNo?: string;
    enabled?: boolean;
    role?: UserRole;
    failedLoginAttempts?: number;
    lockedUntil?: string | null;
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
): Promise<Customer | null> {
  const supabase = getDbClientOrThrow();
  if (!supabase) {
    return updateCustomerMock(tenantSlug, customerId, patch);
  }

  const existing = await findCustomerByIdDb(tenantId, tenantSlug, customerId);
  if (!existing) return null;

  const dbPatch: Record<string, unknown> = {};
  if (patch.customerNo !== undefined && patch.customerNo.trim()) {
    dbPatch.customer_no = patch.customerNo.trim();
  }
  if (patch.enabled !== undefined) dbPatch.enabled = patch.enabled;
  if (patch.role !== undefined) dbPatch.role = patch.role;
  if (patch.failedLoginAttempts !== undefined) {
    dbPatch.failed_login_attempts = Math.max(0, patch.failedLoginAttempts);
  }
  if (patch.lockedUntil !== undefined) dbPatch.locked_until = patch.lockedUntil;
  if (patch.email !== undefined && patch.email.trim()) {
    dbPatch.email = patch.email.trim().toLowerCase();
  }
  if (patch.phone !== undefined) dbPatch.phone = patch.phone.trim();

  if (patch.firstName !== undefined || patch.lastName !== undefined) {
    const fn = patch.firstName !== undefined ? patch.firstName.trim() : existing.firstName;
    const ln = patch.lastName !== undefined ? patch.lastName.trim() : existing.lastName;
    dbPatch.first_name = fn;
    dbPatch.last_name = ln;
    dbPatch.name = [fn, ln].filter(Boolean).join(' ') || existing.name;
  } else if (patch.name !== undefined && patch.name.trim()) {
    const split = splitName(patch.name);
    dbPatch.first_name = split.firstName;
    dbPatch.last_name = split.lastName;
    dbPatch.name = patch.name.trim();
  }

  if (patch.password && patch.password.trim()) {
    dbPatch.password_hash = hashPassword(patch.password.trim());
  }
  if (patch.customAttributes !== undefined) {
    dbPatch.custom_attributes = { ...existing.customAttributes, ...patch.customAttributes };
  }
  if (patch.lastLoginAt !== undefined) {
    dbPatch.last_login_at = patch.lastLoginAt;
  }

  let updatedRow: Record<string, unknown> | null = null;
  if (Object.keys(dbPatch).length > 0) {
    const { data, error } = await supabase
      .from('customers')
      .update(dbPatch)
      .eq('tenant_id', tenantId)
      .eq('id', customerId)
      .select('*')
      .single<Record<string, unknown>>();

    if (error || !data) {
      console.error('[CustomerRepo] Error actualizando public.customers:', error);
      if (error?.code === '23505') {
        throw new AppError(409, 'EMAIL_EXISTS', 'Ese correo o número de cliente ya está en uso');
      }
      throw new AppError(500, 'CUSTOMER_UPDATE_FAILED', 'No se pudo actualizar el cliente', error?.message);
    }
    updatedRow = data;
  }

  if (patch.groups !== undefined) {
    await supabase
      .from('customer_group_members')
      .delete()
      .eq('tenant_id', tenantId)
      .eq('customer_id', customerId);
    const cleanGroups = patch.groups.filter(Boolean);
    if (cleanGroups.length > 0) {
      await supabase.from('customer_group_members').insert(
        cleanGroups.map((gid) => ({
          tenant_id: tenantId,
          customer_id: customerId,
          group_id: gid,
        }))
      );
    }
  }

  // Si un administrador deshabilita la cuenta, revocar inmediatamente TODAS sus sesiones activas
  if (patch.enabled === false) {
    await revokeAllCustomerSessionsDb(tenantId, customerId);
  }

  const rel = await fetchCustomerRelations(supabase, tenantId, customerId);
  if (updatedRow) {
    return mapCustomerRow(updatedRow, tenantSlug, rel.addresses, rel.groups);
  }
  return findCustomerByIdDb(tenantId, tenantSlug, customerId);
}

export async function deleteCustomerDb(
  tenantId: string,
  tenantSlug: string,
  customerId: string
): Promise<boolean> {
  const supabase = getDbClientOrThrow();
  if (!supabase) return deleteCustomerMock(tenantSlug, customerId);

  const { error, count } = await supabase
    .from('customers')
    .delete({ count: 'exact' })
    .eq('tenant_id', tenantId)
    .eq('id', customerId);

  if (error) {
    console.error('[CustomerRepo] Error eliminando cliente:', error);
    throw new AppError(500, 'CUSTOMER_DELETE_FAILED', 'No se pudo eliminar el cliente', error.message);
  }
  return (count ?? 0) > 0;
}

export async function upsertCustomerAddressDb(
  tenantId: string,
  tenantSlug: string,
  customerId: string,
  input: Partial<CustomerAddress> & { id?: string }
): Promise<CustomerAddress | null> {
  const supabase = getDbClientOrThrow();
  if (!supabase) return upsertCustomerAddressMock(tenantSlug, customerId, input);

  const existingCustomer = await findCustomerByIdDb(tenantId, tenantSlug, customerId);
  if (!existingCustomer) return null;

  const existingAddr = input.id
    ? existingCustomer.addresses.find((a) => a.id === input.id)
    : undefined;
  const isFirst = existingCustomer.addresses.length === 0;
  const isDefaultShipping =
    input.isDefaultShipping !== undefined
      ? Boolean(input.isDefaultShipping)
      : existingAddr
        ? existingAddr.isDefaultShipping
        : isFirst;
  const isDefaultBilling =
    input.isDefaultBilling !== undefined
      ? Boolean(input.isDefaultBilling)
      : existingAddr
        ? existingAddr.isDefaultBilling
        : isFirst;

  if (isDefaultShipping) {
    await supabase
      .from('customer_addresses')
      .update({ is_default_shipping: false })
      .eq('tenant_id', tenantId)
      .eq('customer_id', customerId);
  }
  if (isDefaultBilling) {
    await supabase
      .from('customer_addresses')
      .update({ is_default_billing: false })
      .eq('tenant_id', tenantId)
      .eq('customer_id', customerId);
  }

  const addrId =
    input.id?.trim() || existingAddr?.id || `addr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const payload = {
    id: addrId,
    tenant_id: tenantId,
    customer_id: customerId,
    label: input.label?.trim() ?? existingAddr?.label ?? 'Dirección',
    recipient_name: input.recipientName?.trim() ?? existingAddr?.recipientName ?? existingCustomer.name,
    first_name: input.firstName?.trim() ?? existingAddr?.firstName ?? existingCustomer.firstName,
    last_name: input.lastName?.trim() ?? existingAddr?.lastName ?? existingCustomer.lastName,
    phone: input.phone?.trim() ?? existingAddr?.phone ?? existingCustomer.phone,
    street: input.street?.trim() ?? existingAddr?.street ?? '',
    ext_number: input.extNumber?.trim() ?? existingAddr?.extNumber ?? '',
    int_number: input.intNumber?.trim() ?? existingAddr?.intNumber ?? '',
    neighborhood: input.neighborhood?.trim() ?? existingAddr?.neighborhood ?? '',
    city: input.city?.trim() ?? existingAddr?.city ?? '',
    state: input.state?.trim() ?? existingAddr?.state ?? '',
    postal_code: input.postalCode?.trim() ?? existingAddr?.postalCode ?? '',
    country: input.country?.trim() ?? existingAddr?.country ?? 'México',
    references_note: input.references?.trim() ?? existingAddr?.references ?? '',
    rfc: input.rfc?.trim() ?? existingAddr?.rfc ?? '',
    is_default_shipping: isDefaultShipping,
    is_default_billing: isDefaultBilling,
  };

  const { data, error } = await supabase
    .from('customer_addresses')
    .upsert(payload, { onConflict: 'tenant_id,customer_id,id' })
    .select('*')
    .single<Record<string, unknown>>();

  if (error || !data) {
    console.error('[CustomerRepo] Error guardando dirección:', error);
    throw new AppError(500, 'ADDRESS_SAVE_FAILED', 'No se pudo guardar la dirección', error?.message);
  }

  return mapAddressRow(data);
}

export async function deleteCustomerAddressDb(
  tenantId: string,
  tenantSlug: string,
  customerId: string,
  addressId: string
): Promise<boolean> {
  const supabase = getDbClientOrThrow();
  if (!supabase) return deleteCustomerAddressMock(tenantSlug, customerId, addressId);

  const { error, count } = await supabase
    .from('customer_addresses')
    .delete({ count: 'exact' })
    .eq('tenant_id', tenantId)
    .eq('customer_id', customerId)
    .eq('id', addressId);

  if (error) {
    console.error('[CustomerRepo] Error eliminando dirección:', error);
    throw new AppError(500, 'ADDRESS_DELETE_FAILED', 'No se pudo eliminar la dirección', error.message);
  }
  return (count ?? 0) > 0;
}

export async function recordFailedLoginDb(
  tenantId: string,
  tenantSlug: string,
  customer: Customer
): Promise<{ locked: boolean; lockedUntil: string | null; attempts: number }> {
  const supabase = getDbClientOrThrow();
  if (!supabase) {
    return recordFailedLoginMock(tenantId, tenantSlug, customer);
  }

  const nextAttempts = (customer.failedLoginAttempts || 0) + 1;
  const shouldLock = nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS;
  const lockedUntil = shouldLock ? new Date(Date.now() + ACCOUNT_LOCKOUT_MS).toISOString() : null;

  await supabase
    .from('customers')
    .update({
      failed_login_attempts: nextAttempts,
      locked_until: lockedUntil,
    })
    .eq('tenant_id', tenantId)
    .eq('id', customer.id);

  return { locked: shouldLock, lockedUntil, attempts: nextAttempts };
}

export async function resetFailedLoginDb(
  tenantId: string,
  tenantSlug: string,
  customer: Customer
): Promise<void> {
  const supabase = getDbClientOrThrow();
  if (!supabase) {
    return resetFailedLoginMock(tenantId, tenantSlug, customer);
  }

  if (customer.failedLoginAttempts === 0 && !customer.lockedUntil) return;

  await supabase
    .from('customers')
    .update({
      failed_login_attempts: 0,
      locked_until: null,
    })
    .eq('tenant_id', tenantId)
    .eq('id', customer.id);
}

// ---------------------------------------------------------------------------
// Sesiones persistidas en public.customer_sessions (Vercel Serverless safe)
// ---------------------------------------------------------------------------

export async function createSessionDb(
  tenantId: string,
  tenantSlug: string,
  customer: Customer,
  scope: SessionScope,
  bmSessionTimeoutMinutes?: number | null
): Promise<string> {
  const supabase = getDbClientOrThrow();
  if (!supabase) {
    return createCustomerSessionMock(tenantSlug, customer.id, tenantId, customer);
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const ttlMs =
    scope === 'bm'
      ? resolveBmSessionTtlMs(bmSessionTimeoutMinutes)
      : SF_SESSION_IDLE_MS;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();

  const { error } = await supabase.from('customer_sessions').insert({
    tenant_id: tenantId,
    customer_id: customer.id,
    scope,
    token_hash: tokenHash,
    expires_at: expiresAt,
    last_activity_at: new Date().toISOString(),
  });

  if (error) {
    console.error('[CustomerRepo] Error creando sesión en public.customer_sessions:', error);
    throw new AppError(
      500,
      'SESSION_CREATE_FAILED',
      'No se pudo inicializar la sesión en la base de datos',
      error.message
    );
  }

  return rawToken;
}

const BM_SESSION_CACHE_TTL_MS = 15_000;
const bmSessionCache = new Map<
  string,
  { result: PersistedSessionResolution; customerId: string; expiresAt: number }
>();

function pruneBmSessionCache() {
  const now = Date.now();
  for (const [key, entry] of bmSessionCache.entries()) {
    if (entry.expiresAt <= now) bmSessionCache.delete(key);
  }
}

export async function resolveSessionDb(
  reqTenantId: string,
  reqTenantSlug: string,
  rawToken: string | null,
  expectedScope: SessionScope,
  bmSessionTimeoutMinutes?: number | null
): Promise<PersistedSessionResolution> {
  if (!rawToken || !rawToken.trim()) return { status: 'invalid' };

  const supabase = getDbClientOrThrow();
  if (!supabase) {
    const mockRes = await resolveCustomerSessionMock(reqTenantId, reqTenantSlug, rawToken);
    if (mockRes.status === 'ok') {
      return {
        status: 'ok',
        customer: mockRes.customer,
        sessionTenantId: reqTenantId,
        sessionTenantSlug: reqTenantSlug,
      };
    }
    return mockRes;
  }

  const tokenHash = hashSessionToken(rawToken);
  const cacheKey = `${tokenHash}:${reqTenantId}`;

  if (expectedScope === 'bm') {
    const cached = bmSessionCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
  }

  const { data: sessionRow, error: sessionErr } = await supabase
    .from('customer_sessions')
    .select(
      'id, tenant_id, customer_id, scope, expires_at, revoked_at, customer:customers(id, tenant_id, customer_no, enabled, first_name, last_name, name, email, phone, password_hash, role, failed_login_attempts, locked_until, last_login_at, created_at, updated_at, custom_attributes)'
    )
    .eq('token_hash', tokenHash)
    .eq('scope', expectedScope)
    .maybeSingle<Record<string, unknown>>();

  if (sessionErr) {
    console.error('[CustomerRepo] Error consultando public.customer_sessions:', sessionErr);
    return { status: 'invalid' };
  }

  if (!sessionRow || sessionRow.revoked_at) {
    return { status: 'invalid' };
  }

  const expiresAtMs = new Date(String(sessionRow.expires_at)).getTime();
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) {
    return { status: 'invalid' };
  }

  const sessionTenantId = String(sessionRow.tenant_id);
  const customerId = String(sessionRow.customer_id);

  // En Storefront, el tenant de la sesión debe coincidir estrictamente con el tenant actual
  if (expectedScope === 'sf' && sessionTenantId !== reqTenantId) {
    return { status: 'invalid' };
  }

  const embeddedCustomer = Array.isArray(sessionRow.customer)
    ? (sessionRow.customer[0] as Record<string, unknown> | undefined)
    : (sessionRow.customer as Record<string, unknown> | null | undefined);

  let customerRow: Record<string, unknown> | null = embeddedCustomer ?? null;
  if (!customerRow) {
    const { data: fallbackRow, error: custErr } = await supabase
      .from('customers')
      .select('*')
      .eq('tenant_id', sessionTenantId)
      .eq('id', customerId)
      .maybeSingle<Record<string, unknown>>();
    if (custErr || !fallbackRow) {
      return { status: 'invalid' };
    }
    customerRow = fallbackRow;
  }

  // Obtener slug del tenant dueño de la sesión si difiere del actual
  let sessionTenantSlug = reqTenantSlug;
  if (sessionTenantId !== reqTenantId) {
    const { data: tenantRow } = await supabase
      .from('tenants')
      .select('slug')
      .eq('id', sessionTenantId)
      .maybeSingle<{ slug: string }>();
    if (tenantRow?.slug) sessionTenantSlug = tenantRow.slug;
  }

  // En BM no necesitamos cargar direcciones ni grupos del usuario en cada request
  const rel =
    expectedScope === 'bm'
      ? { addresses: [], groups: [] }
      : await fetchCustomerRelations(supabase, sessionTenantId, customerId);
  const customer = mapCustomerRow(customerRow, sessionTenantSlug, rel.addresses, rel.groups);

  if (!customer.enabled) {
    await supabase
      .from('customer_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', String(sessionRow.id));
    return { status: 'disabled', customer };
  }

  if (isCustomerLocked(customer)) {
    await supabase
      .from('customer_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', String(sessionRow.id));
    return { status: 'locked', customer };
  }

  // En BM: solo super_admin puede cambiar de tienda; roles de tienda (store_admin, merchandiser, support) quedan aislados a su tenant
  if (
    expectedScope === 'bm' &&
    customer.role !== 'super_admin' &&
    sessionTenantId !== reqTenantId
  ) {
    return { status: 'tenant_mismatch', customer };
  }

  const okResult: PersistedSessionResolution = {
    status: 'ok',
    customer,
    sessionTenantId,
    sessionTenantSlug,
  };

  // Ventana deslizante por inactividad en BM (sliding expiration configurable por tenant) + micro-caché 15s
  if (expectedScope === 'bm') {
    const ttlMs = resolveBmSessionTtlMs(bmSessionTimeoutMinutes);
    const nextExp = new Date(Date.now() + ttlMs).toISOString();
    supabase
      .from('customer_sessions')
      .update({ last_activity_at: new Date().toISOString(), expires_at: nextExp })
      .eq('id', String(sessionRow.id))
      .then(
        () => undefined,
        () => undefined
      );

    pruneBmSessionCache();
    bmSessionCache.set(cacheKey, {
      result: okResult,
      customerId,
      expiresAt: Date.now() + BM_SESSION_CACHE_TTL_MS,
    });
  }

  return okResult;
}

export async function revokeSessionDb(rawToken: string | null): Promise<void> {
  if (!rawToken || !rawToken.trim()) return;
  const tokenHash = hashSessionToken(rawToken);
  for (const key of bmSessionCache.keys()) {
    if (key.startsWith(`${tokenHash}:`)) bmSessionCache.delete(key);
  }
  const supabase = getSupabaseAdminClient();
  if (!supabase) return;
  await supabase
    .from('customer_sessions')
    .update({ revoked_at: new Date().toISOString() })
    .eq('token_hash', tokenHash)
    .is('revoked_at', null);
}

export async function revokeAllCustomerSessionsDb(
  tenantId: string,
  customerId: string
): Promise<void> {
  for (const [key, entry] of bmSessionCache.entries()) {
    if (entry.customerId === customerId) bmSessionCache.delete(key);
  }
  const supabase = getSupabaseAdminClient();
  if (!supabase) return;
  await supabase
    .from('customer_sessions')
    .update({ revoked_at: new Date().toISOString() })
    .eq('tenant_id', tenantId)
    .eq('customer_id', customerId)
    .is('revoked_at', null);
}

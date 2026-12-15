import type { NextFunction, Request, Response } from 'express';
import {
  validateEmailAddress,
  validateFullName,
  validatePhoneNumber,
} from '../../shared/helpers/authValidation.js';
import {
  findOrderForTracking,
  linkGuestOrdersToCustomer,
  listOrdersByCustomer,
} from '../db/cartRepository.js';
import {
  createCustomerDb,
  createSessionDb,
  deleteCustomerAddressDb,
  findCustomerByEmailDb,
  recordFailedLoginDb,
  resetFailedLoginDb,
  resolveSessionDb,
  revokeSessionDb,
  updateCustomerDb,
  upsertCustomerAddressDb,
} from '../db/customerRepository.js';
import {
  consumePasswordResetToken,
  createPasswordResetToken,
  isCustomerLocked,
  toPublicCustomer,
  verifyPassword,
} from '../db/customerStore.js';
import { getSupabaseAdminClient } from '../db/supabaseClient.js';
import { AppError } from '../middlewares/errorHandler.js';
import {
  clearSessionCookie,
  DISABLED_ACCOUNT_MESSAGE,
  formatLockoutMessage,
  INVALID_CREDENTIALS_MESSAGE,
  parseCookies,
  recordSecurityAudit,
  revokeSessionToken,
  setSessionCookie,
  SF_COOKIE_NAME,
  SF_SESSION_IDLE_MS,
  validatePasswordPolicy,
} from '../security/authSecurity.js';

export function extractCustomerToken(req: Request): string | null {
  const headerToken = req.header('x-customer-token')?.trim();
  if (headerToken) return headerToken;
  const auth = req.header('authorization')?.trim();
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const cookies = parseCookies(req);
  return cookies[SF_COOKIE_NAME] || null;
}

async function requireAuthenticatedCustomer(req: Request, res: Response) {
  if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
  const token = extractCustomerToken(req);
  const resolved = await resolveSessionDb(req.tenant.id, req.tenant.slug, token, 'sf');
  if (resolved.status === 'disabled') {
    await revokeSessionDb(token);
    revokeSessionToken(token);
    clearSessionCookie(res, SF_COOKIE_NAME, 'Lax');
    throw new AppError(403, 'ACCOUNT_DISABLED', DISABLED_ACCOUNT_MESSAGE);
  }
  if (resolved.status === 'locked') {
    await revokeSessionDb(token);
    revokeSessionToken(token);
    clearSessionCookie(res, SF_COOKIE_NAME, 'Lax');
    throw new AppError(423, 'ACCOUNT_LOCKED', formatLockoutMessage(resolved.customer.lockedUntil!));
  }
  if (resolved.status !== 'ok') {
    throw new AppError(401, 'UNAUTHORIZED', 'Inicia sesión para continuar');
  }
  return { tenant: req.tenant, customer: resolved.customer };
}

/**
 * POST /api/storefront/auth/register
 * Crea cuenta por tenant en public.customers, hashea contraseña (scrypt), crea sesión en public.customer_sessions y vincula órdenes guest previas.
 */
export async function registerCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawName = typeof body.name === 'string' ? body.name : '';
    const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
    const lastName = typeof body.lastName === 'string' ? body.lastName.trim() : '';
    const rawEmail = typeof body.email === 'string' ? body.email : '';
    const rawPhone = typeof body.phone === 'string' ? body.phone : '';
    const password = typeof body.password === 'string' ? body.password : '';

    const fullNameCandidate = rawName.trim() || `${firstName} ${lastName}`.trim();
    const nameCheck = validateFullName(fullNameCandidate);
    if (!nameCheck.ok || !nameCheck.normalized) {
      throw new AppError(400, 'INVALID_NAME', nameCheck.error || 'Ingresa un nombre válido');
    }

    const emailCheck = validateEmailAddress(rawEmail);
    if (!emailCheck.ok || !emailCheck.normalized) {
      throw new AppError(400, 'INVALID_EMAIL', emailCheck.error || 'Ingresa un correo electrónico válido');
    }
    const email = emailCheck.normalized;

    const phoneCheck = validatePhoneNumber(rawPhone, { required: false });
    if (!phoneCheck.ok) {
      throw new AppError(400, 'INVALID_PHONE', phoneCheck.error || 'Teléfono inválido');
    }
    const phone = phoneCheck.normalized ?? '';

    const pwdCheck = validatePasswordPolicy(password);
    if (!pwdCheck.ok) {
      throw new AppError(400, 'WEAK_PASSWORD', pwdCheck.message || 'Contraseña demasiado débil');
    }

    const existing = await findCustomerByEmailDb(req.tenant.id, req.tenant.slug, email);
    if (existing) {
      throw new AppError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'Ya existe una cuenta registrada con este correo en esta tienda'
      );
    }

    const now = new Date().toISOString();
    const customer = await createCustomerDb(req.tenant.id, req.tenant.slug, {
      name: nameCheck.normalized,
      firstName: firstName || undefined,
      lastName: lastName || undefined,
      email,
      phone,
      password,
      lastLoginAt: now,
    });

    // Vincular pedidos previos hechos como invitado con ese correo y tenant
    const linkedOrdersCount = linkGuestOrdersToCustomer(req.tenant.id, email, customer.id);
    const token = await createSessionDb(req.tenant.id, req.tenant.slug, customer, 'sf');
    setSessionCookie(res, SF_COOKIE_NAME, token, SF_SESSION_IDLE_MS, 'Lax');

    res.status(201).json({
      token,
      customer: toPublicCustomer(customer),
      linkedOrdersCount,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/storefront/auth/login
 */
export async function loginCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      throw new AppError(400, 'CREDENTIALS_REQUIRED', 'Ingresa tu correo y contraseña');
    }

    const customer = await findCustomerByEmailDb(req.tenant.id, req.tenant.slug, email);

    if (customer && isCustomerLocked(customer)) {
      await recordSecurityAudit({
        req,
        tenantId: req.tenant.id,
        userId: customer.id,
        userEmail: customer.email,
        userRole: customer.role,
        scope: 'sf',
        action: 'sf.login.locked',
      });
      throw new AppError(423, 'ACCOUNT_LOCKED', formatLockoutMessage(customer.lockedUntil!));
    }

    if (!customer || !verifyPassword(password, customer.passwordHash)) {
      if (customer) {
        const lockResult = await recordFailedLoginDb(req.tenant.id, req.tenant.slug, customer);
        await recordSecurityAudit({
          req,
          tenantId: req.tenant.id,
          userId: customer.id,
          userEmail: customer.email,
          userRole: customer.role,
          scope: 'sf',
          action: lockResult.locked ? 'sf.login.locked' : 'sf.login.failed',
          details: { attempts: lockResult.attempts },
        });
        if (lockResult.locked && lockResult.lockedUntil) {
          throw new AppError(423, 'ACCOUNT_LOCKED', formatLockoutMessage(lockResult.lockedUntil));
        }
      }
      throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
    }

    if (!customer.enabled) {
      await recordSecurityAudit({
        req,
        tenantId: req.tenant.id,
        userId: customer.id,
        userEmail: customer.email,
        userRole: customer.role,
        scope: 'sf',
        action: 'sf.login.disabled',
      });
      throw new AppError(403, 'ACCOUNT_DISABLED', DISABLED_ACCOUNT_MESSAGE);
    }

    await resetFailedLoginDb(req.tenant.id, req.tenant.slug, customer);
    const now = new Date().toISOString();
    const updatedCustomer =
      (await updateCustomerDb(req.tenant.id, req.tenant.slug, customer.id, { lastLoginAt: now })) ??
      customer;
    linkGuestOrdersToCustomer(req.tenant.id, email, updatedCustomer.id);
    const token = await createSessionDb(req.tenant.id, req.tenant.slug, updatedCustomer, 'sf');
    setSessionCookie(res, SF_COOKIE_NAME, token, SF_SESSION_IDLE_MS, 'Lax');

    res.json({
      token,
      customer: toPublicCustomer(updatedCustomer),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/storefront/auth/logout
 */
export async function logoutCustomer(req: Request, res: Response): Promise<void> {
  const token = extractCustomerToken(req);
  if (token) {
    await revokeSessionDb(token);
    revokeSessionToken(token);
  }
  clearSessionCookie(res, SF_COOKIE_NAME, 'Lax');
  res.json({ ok: true });
}

/**
 * POST /api/storefront/auth/forgot-password
 */
export async function forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!email || !email.includes('@')) {
      throw new AppError(400, 'INVALID_EMAIL', 'Ingresa un correo electrónico válido');
    }

    const customer = await findCustomerByEmailDb(req.tenant.id, req.tenant.slug, email);
    let devResetUrl: string | undefined;

    if (customer) {
      const { token } = createPasswordResetToken(req.tenant.slug, customer);
      const origin = req.header('origin') || 'http://localhost:5173';
      const url = `${origin}/reset-password?token=${encodeURIComponent(token)}&tenant=${encodeURIComponent(req.tenant.slug)}`;
      if (process.env.NODE_ENV !== 'production') {
        devResetUrl = url;
        console.log(`[Heccom Auth] Enlace de restablecimiento (${req.tenant.slug} / ${email}): ${url}`);
      }
    }

    res.json({
      ok: true,
      message:
        'Si el correo está registrado, recibirás un enlace para restablecer tu contraseña (válido por 30 minutos).',
      ...(devResetUrl ? { devResetUrl } : {}),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/storefront/auth/reset-password
 */
export function resetPassword(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const newPassword = typeof body.password === 'string' ? body.password : '';

    if (!token) {
      throw new AppError(400, 'TOKEN_REQUIRED', 'Falta el token de restablecimiento');
    }
    const pwdCheck = validatePasswordPolicy(newPassword);
    if (!pwdCheck.ok) {
      throw new AppError(400, 'WEAK_PASSWORD', pwdCheck.message || 'Contraseña demasiado débil');
    }

    const updated = consumePasswordResetToken(req.tenant.slug, token, newPassword);
    if (!updated) {
      throw new AppError(
        400,
        'INVALID_OR_EXPIRED_TOKEN',
        'El enlace de restablecimiento es inválido o ya expiró. Solicita uno nuevo.'
      );
    }

    res.json({ ok: true, message: 'Contraseña actualizada correctamente.' });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/storefront/account/me
 */
export async function getAccountMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { customer } = await requireAuthenticatedCustomer(req, res);
    res.json({ customer: toPublicCustomer(customer) });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/storefront/account/me
 */
export async function updateAccountMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { tenant, customer } = await requireAuthenticatedCustomer(req, res);
    const body = (req.body ?? {}) as Record<string, unknown>;

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : undefined;
    if (email && email !== customer.email) {
      if (!email.includes('@')) {
        throw new AppError(400, 'INVALID_EMAIL', 'Correo electrónico inválido');
      }
      const existing = await findCustomerByEmailDb(tenant.id, tenant.slug, email);
      if (existing && existing.id !== customer.id) {
        throw new AppError(409, 'EMAIL_TAKEN', 'Ese correo ya está registrado en otra cuenta');
      }
    }

    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (newPassword) {
      const pwdCheck = validatePasswordPolicy(newPassword);
      if (!pwdCheck.ok) {
        throw new AppError(400, 'WEAK_PASSWORD', pwdCheck.message || 'Contraseña demasiado débil');
      }
      if (typeof body.currentPassword === 'string' && body.currentPassword) {
        if (!verifyPassword(body.currentPassword, customer.passwordHash)) {
          throw new AppError(400, 'WRONG_CURRENT_PASSWORD', 'Tu contraseña actual no coincide');
        }
      }
    }

    const updated = await updateCustomerDb(tenant.id, tenant.slug, customer.id, {
      name: typeof body.name === 'string' ? body.name : undefined,
      firstName: typeof body.firstName === 'string' ? body.firstName : undefined,
      lastName: typeof body.lastName === 'string' ? body.lastName : undefined,
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      email,
      password: newPassword || undefined,
    });

    res.json({ customer: toPublicCustomer(updated!) });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/storefront/account/orders
 */
export async function getAccountOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { tenant, customer } = await requireAuthenticatedCustomer(req, res);
    const supabase = getSupabaseAdminClient();
    if (supabase) {
      const { data: rows, error } = await supabase
        .from('orders')
        .select(
          'id, order_number, status, payment_status, payment_method, fulfillment_method, currency, subtotal_cents, discount_cents, shipping_cents, total_cents, review_token, created_at, order_items(id, product_id, sku, product_name, quantity, unit_price_cents, line_total_cents)'
        )
        .eq('tenant_id', tenant.id)
        .or(`customer_id.eq.${customer.id},customer_email.ilike.${customer.email}`)
        .order('created_at', { ascending: false })
        .limit(50);

      if (!error && rows) {
        const orders = (rows as Array<Record<string, unknown>>).map((o) => ({
          id: String(o.id),
          order_number: String(o.order_number),
          status: String(o.status),
          payment_status: String(o.payment_status),
          payment_method: String(o.payment_method),
          fulfillment_method: String(o.fulfillment_method),
          currency: String(o.currency ?? 'MXN'),
          subtotal_cents: Number(o.subtotal_cents ?? 0),
          discount_cents: Number(o.discount_cents ?? 0),
          shipping_cents: Number(o.shipping_cents ?? 0),
          total_cents: Number(o.total_cents ?? 0),
          review_token: o.review_token ? String(o.review_token) : null,
          created_at: String(o.created_at),
          items: Array.isArray(o.order_items) ? o.order_items : [],
        }));
        res.json({ orders });
        return;
      }
    }

    const orders = listOrdersByCustomer(tenant.id, customer.id, customer.email);
    res.json({ orders });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/storefront/account/addresses
 * PATCH /api/storefront/account/addresses/:addressId
 */
export async function saveAccountAddress(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { tenant, customer } = await requireAuthenticatedCustomer(req, res);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const addressId = req.params.addressId || (typeof body.id === 'string' ? body.id : undefined);

    const saved = await upsertCustomerAddressDb(tenant.id, tenant.slug, customer.id, {
      id: addressId,
      label: typeof body.label === 'string' ? body.label : undefined,
      recipientName: typeof body.recipientName === 'string' ? body.recipientName : undefined,
      firstName: typeof body.firstName === 'string' ? body.firstName : undefined,
      lastName: typeof body.lastName === 'string' ? body.lastName : undefined,
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      street: typeof body.street === 'string' ? body.street : undefined,
      extNumber: typeof body.extNumber === 'string' ? body.extNumber : undefined,
      intNumber: typeof body.intNumber === 'string' ? body.intNumber : undefined,
      neighborhood: typeof body.neighborhood === 'string' ? body.neighborhood : undefined,
      city: typeof body.city === 'string' ? body.city : undefined,
      state: typeof body.state === 'string' ? body.state : undefined,
      postalCode: typeof body.postalCode === 'string' ? body.postalCode : undefined,
      country: typeof body.country === 'string' ? body.country : undefined,
      references: typeof body.references === 'string' ? body.references : undefined,
      rfc: typeof body.rfc === 'string' ? body.rfc : undefined,
      isDefaultShipping:
        typeof body.isDefaultShipping === 'boolean' ? body.isDefaultShipping : undefined,
      isDefaultBilling:
        typeof body.isDefaultBilling === 'boolean' ? body.isDefaultBilling : undefined,
    });

    if (!saved) {
      throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente no encontrado');
    }

    const refreshed = (await findCustomerByEmailDb(tenant.id, tenant.slug, customer.email)) ?? customer;
    res.status(req.method === 'POST' ? 201 : 200).json({
      address: saved,
      customer: toPublicCustomer(refreshed),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/storefront/account/addresses/:addressId
 */
export async function removeAccountAddress(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { tenant, customer } = await requireAuthenticatedCustomer(req, res);
    const ok = await deleteCustomerAddressDb(tenant.id, tenant.slug, customer.id, req.params.addressId);
    if (!ok) {
      throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Dirección no encontrada');
    }
    const refreshed = (await findCustomerByEmailDb(tenant.id, tenant.slug, customer.email)) ?? customer;
    res.json({ deleted: true, customer: toPublicCustomer(refreshed) });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/storefront/orders/track
 * Rastreo de pedido para invitados por orderNumber + email.
 */
export function trackGuestOrder(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const orderNumber = typeof body.orderNumber === 'string' ? body.orderNumber.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!orderNumber || !email) {
      throw new AppError(
        400,
        'TRACK_FIELDS_REQUIRED',
        'Ingresa tu número de orden y correo electrónico'
      );
    }

    const order = findOrderForTracking(req.tenant.id, orderNumber, email);
    if (!order) {
      throw new AppError(
        404,
        'ORDER_NOT_FOUND',
        'No encontramos un pedido con ese número y correo en esta tienda.'
      );
    }

    res.json({ order });
  } catch (error) {
    next(error);
  }
}

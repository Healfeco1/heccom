import type { NextFunction, Request, Response } from 'express';
import {
  findOrderForTracking,
  linkGuestOrdersToCustomer,
  listOrdersByCustomer,
} from '../db/cartRepository.js';
import {
  consumePasswordResetToken,
  createCustomerRecord,
  createCustomerSession,
  createPasswordResetToken,
  deleteCustomerAddress,
  findCustomerByEmail,
  resolveCustomerByToken,
  toPublicCustomer,
  updateCustomerRecord,
  upsertCustomerAddress,
  verifyPassword,
} from '../db/customerStore.js';
import { AppError } from '../middlewares/errorHandler.js';

export function extractCustomerToken(req: Request): string | null {
  const headerToken = req.header('x-customer-token')?.trim();
  if (headerToken) return headerToken;
  const auth = req.header('authorization')?.trim();
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

function requireAuthenticatedCustomer(req: Request) {
  if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
  const token = extractCustomerToken(req);
  const customer = resolveCustomerByToken(req.tenant.slug, token);
  if (!customer) {
    throw new AppError(401, 'UNAUTHORIZED', 'Inicia sesión para continuar');
  }
  return { tenant: req.tenant, customer };
}

/**
 * POST /api/storefront/auth/register
 * Crea cuenta por tenant, hashea contraseña, inicia sesión y vincula órdenes guest previas.
 */
export function registerCustomer(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
    const lastName = typeof body.lastName === 'string' ? body.lastName.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !email.includes('@')) {
      throw new AppError(400, 'INVALID_EMAIL', 'Ingresa un correo electrónico válido');
    }
    if (!name && !firstName) {
      throw new AppError(400, 'NAME_REQUIRED', 'Ingresa tu nombre');
    }
    if (password.length < 6) {
      throw new AppError(400, 'WEAK_PASSWORD', 'La contraseña debe tener al menos 6 caracteres');
    }

    if (findCustomerByEmail(req.tenant.slug, email)) {
      throw new AppError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'Ya existe una cuenta registrada con este correo en esta tienda'
      );
    }

    const customer = createCustomerRecord(req.tenant.slug, {
      name: name || `${firstName} ${lastName}`.trim(),
      firstName: firstName || undefined,
      lastName: lastName || undefined,
      email,
      phone,
      password,
    });

    const now = new Date().toISOString();
    updateCustomerRecord(req.tenant.slug, customer.id, { lastLoginAt: now });

    // Vincular pedidos previos hechos como invitado con ese correo y tenant
    const linkedOrdersCount = linkGuestOrdersToCustomer(req.tenant.id, email, customer.id);
    const token = createCustomerSession(req.tenant.slug, customer.id);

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
export function loginCustomer(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      throw new AppError(400, 'CREDENTIALS_REQUIRED', 'Ingresa tu correo y contraseña');
    }

    const customer = findCustomerByEmail(req.tenant.slug, email);
    if (!customer || !verifyPassword(password, customer.passwordHash)) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos');
    }

    if (!customer.enabled) {
      throw new AppError(
        403,
        'ACCOUNT_DISABLED',
        'Esta cuenta está desactivada. Contacta a soporte de la tienda.'
      );
    }

    const now = new Date().toISOString();
    updateCustomerRecord(req.tenant.slug, customer.id, { lastLoginAt: now });
    linkGuestOrdersToCustomer(req.tenant.id, email, customer.id);
    const token = createCustomerSession(req.tenant.slug, customer.id);

    res.json({
      token,
      customer: toPublicCustomer(customer),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/storefront/auth/forgot-password
 */
export function forgotPassword(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!email || !email.includes('@')) {
      throw new AppError(400, 'INVALID_EMAIL', 'Ingresa un correo electrónico válido');
    }

    const customer = findCustomerByEmail(req.tenant.slug, email);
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
    if (newPassword.length < 6) {
      throw new AppError(400, 'WEAK_PASSWORD', 'La nueva contraseña debe tener al menos 6 caracteres');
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
export function getAccountMe(req: Request, res: Response, next: NextFunction): void {
  try {
    const { customer } = requireAuthenticatedCustomer(req);
    res.json({ customer: toPublicCustomer(customer) });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/storefront/account/me
 */
export function updateAccountMe(req: Request, res: Response, next: NextFunction): void {
  try {
    const { tenant, customer } = requireAuthenticatedCustomer(req);
    const body = (req.body ?? {}) as Record<string, unknown>;

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : undefined;
    if (email && email !== customer.email) {
      if (!email.includes('@')) {
        throw new AppError(400, 'INVALID_EMAIL', 'Correo electrónico inválido');
      }
      const existing = findCustomerByEmail(tenant.slug, email);
      if (existing && existing.id !== customer.id) {
        throw new AppError(409, 'EMAIL_TAKEN', 'Ese correo ya está registrado en otra cuenta');
      }
    }

    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (newPassword) {
      if (newPassword.length < 6) {
        throw new AppError(400, 'WEAK_PASSWORD', 'La nueva contraseña debe tener al menos 6 caracteres');
      }
      if (typeof body.currentPassword === 'string' && body.currentPassword) {
        if (!verifyPassword(body.currentPassword, customer.passwordHash)) {
          throw new AppError(400, 'WRONG_CURRENT_PASSWORD', 'Tu contraseña actual no coincide');
        }
      }
    }

    const updated = updateCustomerRecord(tenant.slug, customer.id, {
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
export function getAccountOrders(req: Request, res: Response, next: NextFunction): void {
  try {
    const { tenant, customer } = requireAuthenticatedCustomer(req);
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
export function saveAccountAddress(req: Request, res: Response, next: NextFunction): void {
  try {
    const { tenant, customer } = requireAuthenticatedCustomer(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const addressId = req.params.addressId || (typeof body.id === 'string' ? body.id : undefined);

    const saved = upsertCustomerAddress(tenant.slug, customer.id, {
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

    res.status(req.method === 'POST' ? 201 : 200).json({
      address: saved,
      customer: toPublicCustomer(customer),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/storefront/account/addresses/:addressId
 */
export function removeAccountAddress(req: Request, res: Response, next: NextFunction): void {
  try {
    const { tenant, customer } = requireAuthenticatedCustomer(req);
    const ok = deleteCustomerAddress(tenant.slug, customer.id, req.params.addressId);
    if (!ok) {
      throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Dirección no encontrada');
    }
    res.json({ deleted: true, customer: toPublicCustomer(customer) });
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

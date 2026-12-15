import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../../../shared/types/customer.js';
import { countOrdersByCustomer, listOrdersByCustomer } from '../../db/cartRepository.js';
import {
  createCustomerDb,
  deleteCustomerAddressDb,
  deleteCustomerDb,
  findCustomerByEmailDb,
  findCustomerByIdDb,
  generateCustomerNoDb,
  listCustomersDb,
  updateCustomerDb,
  upsertCustomerAddressDb,
} from '../../db/customerRepository.js';
import {
  deleteCustomerGroup,
  getCustomerGroups,
  toPublicCustomer,
  upsertCustomerGroup,
} from '../../db/customerStore.js';
import { AppError } from '../../middlewares/errorHandler.js';
import { assertValidUuid } from '../../utils/uuid.js';
import { recordSecurityAudit, validatePasswordPolicy } from '../../security/authSecurity.js';

export async function getNextAdminCustomerNo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const customerNo = await generateCustomerNoDb(req.tenant.id, req.tenant.slug);
    res.json({ customerNo });
  } catch (error) {
    next(error);
  }
}

export async function listAdminCustomers(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const enabledFilter = typeof req.query.enabled === 'string' ? req.query.enabled.trim() : '';
    const groupFilter = typeof req.query.group === 'string' ? req.query.group.trim() : '';
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const rawPageSize = String(req.query.pageSize ?? '10');
    const pageSize = rawPageSize === 'all' ? 10000 : Math.max(1, Number.parseInt(rawPageSize, 10) || 10);

    const all = await listCustomersDb(req.tenant.id, req.tenant.slug);
    const filtered = all.filter((c) => {
      if (enabledFilter === 'true' && !c.enabled) return false;
      if (enabledFilter === 'false' && c.enabled) return false;
      if (groupFilter && !c.groups.includes(groupFilter)) return false;
      if (q) {
        const postalCodes = c.addresses.map((a) => a.postalCode).join(' ');
        const hay = `${c.customerNo} ${c.firstName} ${c.lastName} ${c.name} ${c.email} ${c.phone} ${postalCodes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    const slice = filtered.slice(start, start + pageSize);

    const items = slice.map((c) => ({
      ...toPublicCustomer(c),
      ordersCount: countOrdersByCustomer(req.tenant!.id, c.id, c.email),
    }));

    res.json({
      items,
      total,
      page: safePage,
      pageSize,
      totalPages,
      groups: getCustomerGroups(req.tenant.slug),
    });
  } catch (error) {
    next(error);
  }
}

export async function getAdminCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const customerId = assertValidUuid(req.params.id, 'cliente');
    const customer = await findCustomerByIdDb(req.tenant.id, req.tenant.slug, customerId);
    if (!customer) {
      throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente no encontrado');
    }
    res.json({
      customer: toPublicCustomer(customer),
      orders: listOrdersByCustomer(req.tenant.id, customer.id, customer.email),
      groups: getCustomerGroups(req.tenant.slug),
    });
  } catch (error) {
    next(error);
  }
}

export async function createAdminCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email || !email.includes('@')) {
      throw new AppError(400, 'INVALID_EMAIL', 'El correo electrónico es obligatorio y debe ser válido');
    }
    if (await findCustomerByEmailDb(req.tenant.id, req.tenant.slug, email)) {
      throw new AppError(409, 'EMAIL_EXISTS', 'Ya existe un cliente con este correo en la tienda');
    }

    const customer = await createCustomerDb(req.tenant.id, req.tenant.slug, {
      customerNo: typeof body.customerNo === 'string' && body.customerNo.trim()
        ? body.customerNo.trim()
        : undefined,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : true,
      role:
        body.role === 'store_admin' || body.role === 'super_admin' || body.role === 'customer'
          ? body.role
          : 'customer',
      firstName: typeof body.firstName === 'string' ? body.firstName : '',
      lastName: typeof body.lastName === 'string' ? body.lastName : '',
      name: typeof body.name === 'string' ? body.name : undefined,
      email,
      phone: typeof body.phone === 'string' ? body.phone : '',
      password: typeof body.password === 'string' && body.password.trim() ? body.password : undefined,
      groups: Array.isArray(body.groups) ? (body.groups as string[]) : [],
      customAttributes:
        body.customAttributes && typeof body.customAttributes === 'object'
          ? (body.customAttributes as Record<string, unknown>)
          : {},
    });

    res.status(201).json({ customer: toPublicCustomer(customer) });
  } catch (error) {
    next(error);
  }
}

export async function patchAdminCustomer(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const id = assertValidUuid(req.params.id, 'cliente');
    const existing = await findCustomerByIdDb(req.tenant.id, req.tenant.slug, id);
    if (!existing) {
      throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente no encontrado');
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : undefined;
    if (email && email !== existing.email) {
      const clash = await findCustomerByEmailDb(req.tenant.id, req.tenant.slug, email);
      if (clash && clash.id !== id) {
        throw new AppError(409, 'EMAIL_EXISTS', 'Ese correo ya pertenece a otro cliente');
      }
    }

    const newPassword =
      typeof body.password === 'string' && body.password.trim() ? body.password.trim() : undefined;
    if (newPassword) {
      const pwdCheck = validatePasswordPolicy(newPassword);
      if (!pwdCheck.ok) {
        throw new AppError(400, 'WEAK_PASSWORD', pwdCheck.message || 'Contraseña demasiado débil');
      }
    }

    let nextRole: UserRole | undefined;
    if (body.role === 'customer' || body.role === 'store_admin' || body.role === 'super_admin') {
      if (body.role === 'super_admin' && req.adminUser?.role !== 'super_admin') {
        throw new AppError(
          403,
          'ADMIN_ROLE_FORBIDDEN',
          'Solo un super_admin puede asignar el rol super_admin.'
        );
      }
      nextRole = body.role;
    }

    const prevEnabled = existing.enabled;
    const prevRole = existing.role;
    const shouldUnlock = body.unlock === true;

    const updated = await updateCustomerDb(req.tenant.id, req.tenant.slug, id, {
      customerNo: typeof body.customerNo === 'string' ? body.customerNo : undefined,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      role: nextRole,
      ...(shouldUnlock ? { failedLoginAttempts: 0, lockedUntil: null } : {}),
      firstName: typeof body.firstName === 'string' ? body.firstName : undefined,
      lastName: typeof body.lastName === 'string' ? body.lastName : undefined,
      name: typeof body.name === 'string' ? body.name : undefined,
      email,
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      password: newPassword,
      groups: Array.isArray(body.groups) ? (body.groups as string[]) : undefined,
      customAttributes:
        body.customAttributes && typeof body.customAttributes === 'object'
          ? (body.customAttributes as Record<string, unknown>)
          : undefined,
    });

    if (updated) {
      if (typeof body.enabled === 'boolean' && body.enabled !== prevEnabled) {
        await recordSecurityAudit({
          req,
          tenantId: req.tenantId,
          userId: req.adminUser?.userId,
          userEmail: req.adminUser?.email,
          userRole: req.adminUser?.role,
          scope: 'bm',
          action: body.enabled ? 'bm.customer.enabled' : 'bm.customer.disabled',
          targetId: updated.id,
          details: { targetEmail: updated.email },
        });
      }

      if (nextRole && nextRole !== prevRole) {
        await recordSecurityAudit({
          req,
          tenantId: req.tenantId,
          userId: req.adminUser?.userId,
          userEmail: req.adminUser?.email,
          userRole: req.adminUser?.role,
          scope: 'bm',
          action: 'bm.customer.role_changed',
          targetId: updated.id,
          details: { targetEmail: updated.email, from: prevRole, to: nextRole },
        });
      }

      if (shouldUnlock) {
        await recordSecurityAudit({
          req,
          tenantId: req.tenantId,
          userId: req.adminUser?.userId,
          userEmail: req.adminUser?.email,
          userRole: req.adminUser?.role,
          scope: 'bm',
          action: 'bm.customer.unlocked',
          targetId: updated.id,
          details: { targetEmail: updated.email },
        });
      }
    }

    res.json({ customer: toPublicCustomer(updated!) });
  } catch (error) {
    next(error);
  }
}

export async function deleteAdminCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const customerId = assertValidUuid(req.params.id, 'cliente');
    const ok = await deleteCustomerDb(req.tenant.id, req.tenant.slug, customerId);
    if (!ok) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente no encontrado');
    res.json({ deleted: true, id: customerId });
  } catch (error) {
    next(error);
  }
}

export async function saveAdminCustomerAddress(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const customerId = assertValidUuid(req.params.id, 'cliente');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const addressId = req.params.addressId || (typeof body.id === 'string' ? body.id : undefined);
    const saved = await upsertCustomerAddressDb(req.tenant.id, req.tenant.slug, customerId, {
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
    if (!saved) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente no encontrado');
    const customer = (await findCustomerByIdDb(req.tenant.id, req.tenant.slug, req.params.id))!;
    res.status(req.method === 'POST' ? 201 : 200).json({
      address: saved,
      customer: toPublicCustomer(customer),
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteAdminCustomerAddress(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const ok = await deleteCustomerAddressDb(
      req.tenant.id,
      req.tenant.slug,
      req.params.id,
      req.params.addressId
    );
    if (!ok) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Dirección no encontrada');
    const customer = (await findCustomerByIdDb(req.tenant.id, req.tenant.slug, req.params.id))!;
    res.json({ deleted: true, customer: toPublicCustomer(customer) });
  } catch (error) {
    next(error);
  }
}

// ---------------------------------------------------------------------------
// Customer Groups
// ---------------------------------------------------------------------------

export async function listAdminCustomerGroups(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const groups = getCustomerGroups(req.tenant.slug);
    const customers = await listCustomersDb(req.tenant.id, req.tenant.slug);
    res.json({
      groups: groups.map((g) => ({
        ...g,
        memberCount: customers.filter((c) => c.groups.includes(g.id)).length,
      })),
    });
  } catch (error) {
    next(error);
  }
}

export function saveAdminCustomerGroup(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) throw new AppError(400, 'GROUP_NAME_REQUIRED', 'El nombre del grupo es obligatorio');
    const group = upsertCustomerGroup(req.tenant.slug, {
      id: typeof body.id === 'string' ? body.id : undefined,
      name,
      description: typeof body.description === 'string' ? body.description : '',
    });
    res.status(201).json({ group });
  } catch (error) {
    next(error);
  }
}

export function removeAdminCustomerGroup(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const ok = deleteCustomerGroup(req.tenant.slug, req.params.groupId);
    if (!ok) throw new AppError(404, 'GROUP_NOT_FOUND', 'Grupo no encontrado');
    res.json({ deleted: true });
  } catch (error) {
    next(error);
  }
}

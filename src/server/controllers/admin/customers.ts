import type { NextFunction, Request, Response } from 'express';
import { countOrdersByCustomer, listOrdersByCustomer } from '../../db/cartRepository.js';
import {
  createCustomerRecord,
  deleteCustomerAddress,
  deleteCustomerGroup,
  deleteCustomerRecord,
  findCustomerByEmail,
  findCustomerById,
  generateCustomerNo,
  getCustomerGroups,
  getCustomerStore,
  toPublicCustomer,
  updateCustomerRecord,
  upsertCustomerAddress,
  upsertCustomerGroup,
} from '../../db/customerStore.js';
import { AppError } from '../../middlewares/errorHandler.js';

export function getNextAdminCustomerNo(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    res.json({ customerNo: generateCustomerNo(req.tenant.slug) });
  } catch (error) {
    next(error);
  }
}

export function listAdminCustomers(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const enabledFilter = typeof req.query.enabled === 'string' ? req.query.enabled.trim() : '';
    const groupFilter = typeof req.query.group === 'string' ? req.query.group.trim() : '';
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const rawPageSize = String(req.query.pageSize ?? '10');
    const pageSize = rawPageSize === 'all' ? 10000 : Math.max(1, Number.parseInt(rawPageSize, 10) || 10);

    const all = getCustomerStore(req.tenant.slug);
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

export function getAdminCustomer(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const customer = findCustomerById(req.tenant.slug, req.params.id);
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

export function createAdminCustomer(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email || !email.includes('@')) {
      throw new AppError(400, 'INVALID_EMAIL', 'El correo electrónico es obligatorio y debe ser válido');
    }
    if (findCustomerByEmail(req.tenant.slug, email)) {
      throw new AppError(409, 'EMAIL_EXISTS', 'Ya existe un cliente con este correo en la tienda');
    }

    const customer = createCustomerRecord(req.tenant.slug, {
      customerNo: typeof body.customerNo === 'string' && body.customerNo.trim()
        ? body.customerNo.trim()
        : generateCustomerNo(req.tenant.slug),
      enabled: typeof body.enabled === 'boolean' ? body.enabled : true,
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

export function patchAdminCustomer(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const id = req.params.id;
    const existing = findCustomerById(req.tenant.slug, id);
    if (!existing) {
      throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente no encontrado');
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : undefined;
    if (email && email !== existing.email) {
      const clash = findCustomerByEmail(req.tenant.slug, email);
      if (clash && clash.id !== id) {
        throw new AppError(409, 'EMAIL_EXISTS', 'Ese correo ya pertenece a otro cliente');
      }
    }

    const updated = updateCustomerRecord(req.tenant.slug, id, {
      customerNo: typeof body.customerNo === 'string' ? body.customerNo : undefined,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      firstName: typeof body.firstName === 'string' ? body.firstName : undefined,
      lastName: typeof body.lastName === 'string' ? body.lastName : undefined,
      name: typeof body.name === 'string' ? body.name : undefined,
      email,
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      password: typeof body.password === 'string' && body.password.trim() ? body.password : undefined,
      groups: Array.isArray(body.groups) ? (body.groups as string[]) : undefined,
      customAttributes:
        body.customAttributes && typeof body.customAttributes === 'object'
          ? (body.customAttributes as Record<string, unknown>)
          : undefined,
    });

    res.json({ customer: toPublicCustomer(updated!) });
  } catch (error) {
    next(error);
  }
}

export function deleteAdminCustomer(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const ok = deleteCustomerRecord(req.tenant.slug, req.params.id);
    if (!ok) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente no encontrado');
    res.json({ deleted: true, id: req.params.id });
  } catch (error) {
    next(error);
  }
}

export function saveAdminCustomerAddress(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const addressId = req.params.addressId || (typeof body.id === 'string' ? body.id : undefined);
    const saved = upsertCustomerAddress(req.tenant.slug, req.params.id, {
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
    const customer = findCustomerById(req.tenant.slug, req.params.id)!;
    res.status(req.method === 'POST' ? 201 : 200).json({
      address: saved,
      customer: toPublicCustomer(customer),
    });
  } catch (error) {
    next(error);
  }
}

export function deleteAdminCustomerAddress(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const ok = deleteCustomerAddress(req.tenant.slug, req.params.id, req.params.addressId);
    if (!ok) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Dirección no encontrada');
    const customer = findCustomerById(req.tenant.slug, req.params.id)!;
    res.json({ deleted: true, customer: toPublicCustomer(customer) });
  } catch (error) {
    next(error);
  }
}

// ---------------------------------------------------------------------------
// Customer Groups
// ---------------------------------------------------------------------------

export function listAdminCustomerGroups(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const groups = getCustomerGroups(req.tenant.slug);
    const customers = getCustomerStore(req.tenant.slug);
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

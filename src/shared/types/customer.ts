export interface CustomerAddress {
  id: string;
  label: string;
  recipientName: string;
  firstName?: string;
  lastName?: string;
  phone: string;
  street: string;
  extNumber?: string;
  intNumber?: string;
  neighborhood?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  references?: string;
  rfc?: string;
  isDefaultShipping: boolean;
  isDefaultBilling: boolean;
}

export interface CustomerGroup {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
}

export type UserRole =
  | 'customer'
  | 'store_admin'
  | 'super_admin'
  | 'merchandiser'
  | 'support';

export type AdminModuleKey =
  | 'catalog'
  | 'customers'
  | 'orders'
  | 'cms'
  | 'replication'
  | 'settings'
  | 'users_roles';

export interface ModulePermission {
  read: boolean;
  write: boolean;
}

export type RolePermissionsMap = Record<AdminModuleKey, ModulePermission>;

export interface AdminRoleDefinition {
  id: Exclude<UserRole, 'customer'>;
  name: string;
  description: string;
  scope: 'global' | 'tenant';
  isSystem: boolean;
  permissions: RolePermissionsMap;
}

export interface Customer {
  id: string;
  tenant: string;
  customerNo: string;
  enabled: boolean;
  role: UserRole;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  groups: string[];
  addresses: CustomerAddress[];
  customAttributes: Record<string, unknown>;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PublicCustomer = Omit<Customer, 'passwordHash'>;

export interface AdminSessionUser {
  id: string;
  email: string;
  name: string;
  role: Exclude<UserRole, 'customer'>;
  roleScope: 'global' | 'tenant';
  permissions: RolePermissionsMap;
  tenantId: string;
  tenantSlug: string;
}

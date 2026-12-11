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

export interface Customer {
  id: string;
  tenant: string;
  customerNo: string;
  enabled: boolean;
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

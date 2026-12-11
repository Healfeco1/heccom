export type SystemObjectType =
  | 'Product'
  | 'Category'
  | 'Customer'
  | 'Basket'
  | 'Order'
  | 'SitePreferences'
  | 'ContentAsset';

export type CustomAttributeType =
  | 'string'
  | 'text'
  | 'html'
  | 'integer'
  | 'number'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'image'
  | 'email'
  | 'url'
  | 'set_of_strings'
  | 'enum_of_strings'
  | 'enum';

export interface AttributeEnumOption {
  value: string;
  label: string;
}

export interface AttributeDefinition {
  id: string;
  label: string;
  helpText?: string;
  type: CustomAttributeType;
  enumValues?: string[];
  enumOptions?: AttributeEnumOption[];
  required?: boolean;
  defaultValue?: unknown;
  group?: string;
  isSystem?: boolean;
}

export interface AttributeGroupDefinition {
  id: string;
  name: string;
  description?: string;
  attributeIds: string[];
}

export interface SystemObjectSummary {
  objectType: SystemObjectType;
  label: string;
  description: string;
  attributeCount: number;
}

export interface SystemObjectDetail extends SystemObjectSummary {
  attributeDefinitions: AttributeDefinition[];
  groups: AttributeGroupDefinition[];
}

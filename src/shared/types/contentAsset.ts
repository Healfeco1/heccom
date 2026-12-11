export type ContentAssetFieldType =
  | 'text'
  | 'textarea'
  | 'html'
  | 'url'
  | 'image'
  | 'boolean'
  | 'number';

export interface ContentAssetCustomField {
  key: string;
  label: string;
  type: ContentAssetFieldType;
  value: unknown;
}

export interface ContentAsset {
  id: string;
  name: string;
  description: string;
  slotType: string;
  isOnline: boolean;
  onlineFrom: string | null;
  onlineTo: string | null;
  customFields: ContentAssetCustomField[];
  customAttributes: Record<string, unknown>;
  body: string;
  createdAt: string;
  updatedAt: string;
}

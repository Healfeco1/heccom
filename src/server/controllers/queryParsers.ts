import type { SearchFilters, SearchSortOption } from '../../shared/types/index.js';

const SLUG_RE = /^[a-z0-9][a-z0-9.\-]*$/;

export function firstString(value: unknown): string | undefined {
  if (Array.isArray(value)) return firstString(value[0]);
  return typeof value === 'string' ? value : undefined;
}

export function parseOptionalInt(raw: unknown): number | undefined {
  const value = firstString(raw);
  if (!value?.trim()) return undefined;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** `attr_color=negro,rosa` → { color: ['negro','rosa'] } */
export function parseAttributeFilters(query: Record<string, unknown>): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const [key, raw] of Object.entries(query)) {
    if (!key.startsWith('attr_')) continue;
    const name = key.slice('attr_'.length).toLowerCase();
    const value = firstString(raw);
    if (!name || !value) continue;
    const values = value
      .split(',')
      .map((v) => v.trim().toLowerCase())
      .filter((v) => SLUG_RE.test(v));
    if (values.length > 0) result[name] = values;
  }
  return result;
}

const DIRECT_ATTRIBUTE_KEYS = new Set(['color', 'talla', 'sabor', 'presentacion', 'tamano']);

/** `attr_color=negro&attr_talla=m` o `color=negro&talla=m` → { color: 'negro', talla: 'm' }. */
export function parseAttributeSelection(query: Record<string, unknown>): Record<string, string> {
  const selection: Record<string, string> = {};
  for (const [key, raw] of Object.entries(query)) {
    const lowerKey = key.toLowerCase();
    if (!DIRECT_ATTRIBUTE_KEYS.has(lowerKey)) continue;
    const value = firstString(raw)?.trim().toLowerCase();
    if (value && SLUG_RE.test(value)) {
      selection[lowerKey] = value;
    }
  }
  for (const [name, values] of Object.entries(parseAttributeFilters(query))) {
    selection[name] = values[0];
  }
  return selection;
}

function parseOptionalPriceCents(raw: unknown): number | undefined {
  const value = firstString(raw);
  if (!value?.trim()) return undefined;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return Math.round(parsed * 100);
}

export function parseSearchFilters(query: Record<string, unknown>): SearchFilters {
  const filters: SearchFilters = {};
  const category = firstString(query.category)?.trim().toLowerCase();
  if (category) filters.categorySlug = category;

  const brand = firstString(query.brand)?.trim();
  if (brand) filters.brand = brand;

  const min = parseOptionalPriceCents(query.minPrice);
  const max = parseOptionalPriceCents(query.maxPrice);
  if (min !== undefined) filters.minPriceCents = min;
  if (max !== undefined) filters.maxPriceCents = max;

  if (firstString(query.inStock) === 'true') filters.inStockOnly = true;
  if (firstString(query.onSale) === 'true') filters.onSaleOnly = true;

  const attributes = parseAttributeFilters(query);
  if (Object.keys(attributes).length > 0) filters.attributes = attributes;

  return filters;
}

export function parseSort(raw: unknown): SearchSortOption | undefined {
  return firstString(raw) as SearchSortOption | undefined;
}

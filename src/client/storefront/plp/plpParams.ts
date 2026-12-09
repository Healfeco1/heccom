/** Utilidades para sincronizar filtros/paginación del PLP con los query params de la URL. */

const ALLOWED_API_KEYS = new Set([
  'q',
  'page',
  'pageSize',
  'sort',
  'category',
  'brand',
  'minPrice',
  'maxPrice',
  'onSale',
]);

const FILTER_SIGNATURE_KEYS = new Set([
  'q',
  'category',
  'brand',
  'minPrice',
  'maxPrice',
  'onSale',
]);

/** Parámetros que el API entiende (cualquier otro, como `tenant`, no se reenvía). */
export function pickApiParams(sp: URLSearchParams): URLSearchParams {
  const out = new URLSearchParams();
  sp.forEach((value, key) => {
    if (ALLOWED_API_KEYS.has(key) || key.startsWith('attr_')) {
      out.set(key, value);
    }
  });
  return out;
}

/** Firma de filtros (sin page/pageSize/sort): cuando no cambia basta con `/search/grid`. */
export function filterSignature(sp: URLSearchParams): string {
  const parts: string[] = [];
  sp.forEach((value, key) => {
    if (FILTER_SIGNATURE_KEYS.has(key) || key.startsWith('attr_')) {
      parts.push(`${key}=${value}`);
    }
  });
  return parts.sort().join('&');
}

export function readAttributeFilters(sp: URLSearchParams): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  sp.forEach((value, key) => {
    if (key.startsWith('attr_') && value) {
      result[key.slice('attr_'.length)] = value.split(',').filter(Boolean);
    }
  });
  return result;
}

function withParam(sp: URLSearchParams, key: string, value: string | null): URLSearchParams {
  const next = new URLSearchParams(sp);
  if (value) next.set(key, value);
  else next.delete(key);
  if (key !== 'page') next.delete('page');
  return next;
}

export function setSingleParam(
  sp: URLSearchParams,
  key: string,
  value: string | null
): URLSearchParams {
  return withParam(sp, key, value);
}

export function setPriceRangeParams(
  sp: URLSearchParams,
  minPrice: string | null,
  maxPrice: string | null
): URLSearchParams {
  const next = new URLSearchParams(sp);
  if (minPrice?.trim()) next.set('minPrice', minPrice.trim());
  else next.delete('minPrice');
  if (maxPrice?.trim()) next.set('maxPrice', maxPrice.trim());
  else next.delete('maxPrice');
  next.delete('page');
  return next;
}

/** Alterna un valor de atributo (`attr_color=negro,rosa`). */
export function toggleAttributeValue(
  sp: URLSearchParams,
  name: string,
  value: string
): URLSearchParams {
  const key = `attr_${name}`;
  const current = (sp.get(key) ?? '').split(',').filter(Boolean);
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
  return withParam(sp, key, next.length > 0 ? next.join(',') : null);
}

export function clearFilters(sp: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  const tenant = sp.get('tenant');
  if (tenant) next.set('tenant', tenant);
  const sort = sp.get('sort');
  if (sort) next.set('sort', sort);
  const pageSize = sp.get('pageSize');
  if (pageSize) next.set('pageSize', pageSize);
  return next;
}

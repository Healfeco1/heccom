/** Utilidades para sincronizar filtros/paginación del PLP con los query params de la URL. */

/** Parámetros que el API entiende (cualquier otro, como `tenant`, no se reenvía). */
export function pickApiParams(sp: URLSearchParams): URLSearchParams {
  const out = new URLSearchParams();
  sp.forEach((value, key) => {
    if (['q', 'page', 'sort', 'category', 'brand'].includes(key) || key.startsWith('attr_')) {
      out.set(key, value);
    }
  });
  return out;
}

/** Firma de filtros (sin page/sort): cuando no cambia basta con `/search/grid`. */
export function filterSignature(sp: URLSearchParams): string {
  const parts: string[] = [];
  sp.forEach((value, key) => {
    if (['q', 'category', 'brand'].includes(key) || key.startsWith('attr_')) parts.push(`${key}=${value}`);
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
  if (key !== 'page') next.delete('page'); // cualquier cambio de filtro/orden vuelve a la página 1
  return next;
}

export function setSingleParam(sp: URLSearchParams, key: string, value: string | null): URLSearchParams {
  return withParam(sp, key, value);
}

/** Alterna un valor de atributo (`attr_color=negro,rosa`). */
export function toggleAttributeValue(sp: URLSearchParams, name: string, value: string): URLSearchParams {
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
  return next;
}

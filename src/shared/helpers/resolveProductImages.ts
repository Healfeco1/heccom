export interface ResolvableMediaItem {
  path: string;
  swatchValue?: string | null;
  variationFilter?: Record<string, string>;
  colorFilter?: string | null;
}

export type ImageInheritanceSource = 'variation' | 'master_color' | 'master_base' | 'none';

export interface ResolvedProductImagesResult<T extends ResolvableMediaItem> {
  images: T[];
  source: ImageInheritanceSource;
  matchedColor: string | null;
}

function normalizeToken(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function getMediaVariantToken(item: ResolvableMediaItem): string {
  if (item.colorFilter) return normalizeToken(item.colorFilter);
  if (item.swatchValue) return normalizeToken(item.swatchValue);
  if (item.variationFilter) {
    const first = Object.values(item.variationFilter).find((v) => Boolean(v?.trim()));
    if (first) return normalizeToken(first);
  }
  return '';
}

function extractVariationTokens(
  variation:
    | {
        variationAttributes?: Record<string, string>;
        color?: string;
        size?: string;
      }
    | null
    | undefined
): Array<{ raw: string; norm: string }> {
  if (!variation) return [];
  const attrs = variation.variationAttributes ?? {};
  // Orden de prioridad: color/sabor primero, luego presentación/tamaño/talla y resto de atributos
  const prioritizedRaw = [
    variation.color,
    attrs.color,
    attrs.sabor,
    variation.size,
    attrs.presentacion,
    attrs.tamano,
    attrs.talla,
    ...Object.values(attrs),
  ];

  const seen = new Set<string>();
  const result: Array<{ raw: string; norm: string }> = [];
  for (const raw of prioritizedRaw) {
    if (!raw || !raw.trim()) continue;
    const norm = normalizeToken(raw);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    result.push({ raw: raw.trim(), norm });
  }
  return result;
}

/**
 * Cascada de resolución de imágenes estilo Salesforce B2C Commerce:
 * 1) Imágenes asignadas directamente a la `variation` (override propio).
 * 2) Imágenes del `masterProduct` filtradas por el valor de variante (color, sabor, talla o presentación).
 * 3) Imágenes base/generales del `masterProduct` (sin filtro de variante, o todas las del master).
 */
export function resolveProductImages<T extends ResolvableMediaItem>(
  variation:
    | {
        media?: T[];
        variationAttributes?: Record<string, string>;
        color?: string;
        size?: string;
      }
    | null
    | undefined,
  masterProduct:
    | {
        media?: T[];
      }
    | null
    | undefined
): ResolvedProductImagesResult<T> {
  const variationMedia = (variation?.media ?? []).filter((m) => Boolean(m?.path?.trim()));
  if (variationMedia.length > 0) {
    return {
      images: variationMedia,
      source: 'variation',
      matchedColor: null,
    };
  }

  const masterMedia = (masterProduct?.media ?? []).filter((m) => Boolean(m?.path?.trim()));
  if (masterMedia.length === 0) {
    return {
      images: [],
      source: 'none',
      matchedColor: null,
    };
  }

  const tokens = extractVariationTokens(variation);
  for (const token of tokens) {
    const matched = masterMedia.filter((m) => getMediaVariantToken(m) === token.norm);
    if (matched.length > 0) {
      return {
        images: matched,
        source: 'master_color',
        matchedColor: token.raw,
      };
    }
  }

  const baseOnly = masterMedia.filter((m) => getMediaVariantToken(m) === '');
  return {
    images: baseOnly.length > 0 ? baseOnly : masterMedia,
    source: 'master_base',
    matchedColor: null,
  };
}

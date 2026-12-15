export type DisImageProfileName = 'thumb' | 'plp' | 'pdp';

export interface DisImageProfile {
  width: number;
  quality: number;
  format: 'webp';
  resize: 'cover' | 'contain';
}

export const DIS_PROFILES: Record<DisImageProfileName, DisImageProfile> = {
  thumb: {
    width: 150,
    quality: 75,
    format: 'webp',
    resize: 'cover',
  },
  plp: {
    width: 450,
    quality: 80,
    format: 'webp',
    resize: 'contain',
  },
  pdp: {
    width: 1000,
    quality: 85,
    format: 'webp',
    resize: 'contain',
  },
};

export interface DisImageUrlOptions {
  supabaseUrl?: string;
  bucket?: string;
  quality?: number;
  resize?: 'cover' | 'contain';
}

export interface DisImageProps {
  src: string;
  srcSet?: string;
  sizes?: string;
  alt: string;
  width: number;
  loading: 'lazy' | 'eager';
  decoding: 'async' | 'sync' | 'auto';
}

const RESPONSIVE_PDP_PATTERN = /-pdp\.webp(?=(\?.*)?$)/i;

const DIS_RESPONSIVE_SIZES: Record<DisImageProfileName, string> = {
  thumb: '150px',
  plp: '(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 320px',
  pdp: '(max-width: 768px) 100vw, 600px',
};

function mapResponsiveVariantUrl(url: string, profile: DisImageProfileName): string {
  if (!RESPONSIVE_PDP_PATTERN.test(url)) return url;
  if (profile === 'thumb') return url.replace(RESPONSIVE_PDP_PATTERN, '-thumb.webp');
  if (profile === 'plp') return url.replace(RESPONSIVE_PDP_PATTERN, '-card.webp');
  return url;
}

function buildResponsiveSrcSet(resolvedPdpUrl: string): string | undefined {
  if (!RESPONSIVE_PDP_PATTERN.test(resolvedPdpUrl)) return undefined;
  const thumbUrl = resolvedPdpUrl.replace(RESPONSIVE_PDP_PATTERN, '-thumb.webp');
  const cardUrl = resolvedPdpUrl.replace(RESPONSIVE_PDP_PATTERN, '-card.webp');
  return `${thumbUrl} 300w, ${cardUrl} 600w, ${resolvedPdpUrl} 1200w`;
}

const DEFAULT_PLACEHOLDER_SVG =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 400'%3E%3Crect width='400' height='400' fill='%23f3f4f6'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%239ca3af' font-family='sans-serif' font-size='20'%3ESin imagen%3C/text%3E%3C/svg%3E";

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Imágenes de prueba (seed / mock): `mock:<HEX>|<Etiqueta>` genera un SVG de color
 * sin depender de Supabase Storage. Solo para desarrollo y datos de ejemplo.
 */
function buildMockImage(spec: string): string {
  const [hexRaw, labelRaw = ''] = spec.split('|');
  const hex = /^[0-9a-fA-F]{6}$/.test(hexRaw) ? hexRaw : 'e5e7eb';
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const textColor = luminance > 0.6 ? '#1f2937' : '#ffffff';

  const words = labelRaw.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length > 20 && current) {
      lines.push(current);
      current = word;
    } else {
      current = (current + ' ' + word).trim();
    }
  }
  if (current) lines.push(current);

  const startY = 300 - ((lines.length - 1) * 36) / 2;
  const tspans = lines
    .map((line, i) => `<text x="300" y="${startY + i * 36}" text-anchor="middle" dominant-baseline="middle" fill="${textColor}" font-family="sans-serif" font-size="28">${escapeXml(line)}</text>`)
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><rect width="600" height="600" fill="#${hex}"/>${tspans}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function readEnvValue(clientKey: string, serverKey: string): string | undefined {
  const importMetaEnv = (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  )?.env;

  if (importMetaEnv && importMetaEnv[clientKey]) {
    return importMetaEnv[clientKey];
  }

  if (typeof process !== 'undefined' && process.env) {
    return process.env[serverKey] || process.env[clientKey];
  }

  return undefined;
}

function normalizeBaseUrl(url: string): string {
  return url.replace(/\/+$/, '');
}

function normalizePath(path: string): string {
  return path.replace(/^\/+/, '');
}

/**
 * Construye URLs de transformación dinámica de imágenes estilo SFCC DIS
 * sobre Supabase Storage Image Transformations (WebP + ancho por perfil).
 */
export function getDisImageUrl(
  imagePath: string | null | undefined,
  profile: DisImageProfileName,
  options: DisImageUrlOptions = {}
): string {
  const trimmed = imagePath?.trim();
  if (!trimmed) {
    return DEFAULT_PLACEHOLDER_SVG;
  }

  if (trimmed.startsWith('data:')) {
    return trimmed;
  }

  if (trimmed.startsWith('mock:')) {
    return buildMockImage(trimmed.slice('mock:'.length));
  }

  // Activos locales estáticos servidos desde public/ (ej. /demo/... o /uploads/...)
  if (trimmed.startsWith('/demo/') || trimmed.startsWith('/uploads/')) {
    const baseUrl = readEnvValue('BASE_URL', 'BASE_URL') || '/';
    const resolved = `${normalizeBaseUrl(baseUrl)}/${normalizePath(trimmed)}`;
    return mapResponsiveVariantUrl(resolved, profile);
  }

  const profileConfig = DIS_PROFILES[profile];
  const params = new URLSearchParams({
    width: String(profileConfig.width),
    quality: String(options.quality ?? profileConfig.quality),
    format: profileConfig.format,
    resize: options.resize ?? profileConfig.resize,
  });

  const enableSupabaseTransform =
    readEnvValue('VITE_SUPABASE_IMAGE_TRANSFORM', 'SUPABASE_IMAGE_TRANSFORM') === 'true';

  // Si ya es una URL completa de Supabase Storage:
  // En Free Tier (/render/image/public devuelve 403), servimos /object/public directamente.
  // En Pro (VITE_SUPABASE_IMAGE_TRANSFORM=true), convertimos /object/public -> /render/image/public.
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.pathname.includes('/storage/v1/object/public/')) {
        if (!enableSupabaseTransform) {
          return mapResponsiveVariantUrl(trimmed, profile);
        }
        parsed.pathname = parsed.pathname.replace(
          '/storage/v1/object/public/',
          '/storage/v1/render/image/public/'
        );
        params.forEach((value, key) => parsed.searchParams.set(key, value));
        return parsed.toString();
      }
      if (parsed.pathname.includes('/storage/v1/render/image/public/')) {
        if (!enableSupabaseTransform) {
          parsed.pathname = parsed.pathname.replace(
            '/storage/v1/render/image/public/',
            '/storage/v1/object/public/'
          );
          parsed.search = '';
          return parsed.toString();
        }
        params.forEach((value, key) => parsed.searchParams.set(key, value));
        return parsed.toString();
      }
      return trimmed;
    } catch {
      return DEFAULT_PLACEHOLDER_SVG;
    }
  }

  const supabaseUrl =
    options.supabaseUrl || readEnvValue('VITE_SUPABASE_URL', 'SUPABASE_URL');
  const bucket =
    options.bucket ||
    readEnvValue('VITE_SUPABASE_STORAGE_BUCKET', 'SUPABASE_STORAGE_BUCKET') ||
    'heccom-dev';

  if (!supabaseUrl) {
    // Fallback seguro cuando aún no se configura SUPABASE_URL en local
    return `/${normalizePath(trimmed)}?${params.toString()}`;
  }

  const base = normalizeBaseUrl(supabaseUrl);
  const cleanPath = normalizePath(trimmed);
  if (!enableSupabaseTransform) {
    return mapResponsiveVariantUrl(
      `${base}/storage/v1/object/public/${bucket}/${cleanPath}`,
      profile
    );
  }
  return `${base}/storage/v1/render/image/public/${bucket}/${cleanPath}?${params.toString()}`;
}

/**
 * Genera atributos HTML listos para <img> con perfil DIS, lazy loading y decoding async.
 */
export function getDisImageProps(
  imagePath: string | null | undefined,
  profile: DisImageProfileName,
  alt: string,
  overrides: Partial<Omit<DisImageProps, 'src' | 'width'>> & DisImageUrlOptions = {}
): DisImageProps {
  const { loading = 'lazy', decoding = 'async', supabaseUrl, bucket, quality, resize } = overrides;
  const urlOpts = { supabaseUrl, bucket, quality, resize };
  const src = getDisImageUrl(imagePath, profile, urlOpts);
  const pdpUrl = getDisImageUrl(imagePath, 'pdp', urlOpts);
  const srcSet = overrides.srcSet ?? buildResponsiveSrcSet(pdpUrl);
  const sizes = srcSet ? overrides.sizes ?? DIS_RESPONSIVE_SIZES[profile] : overrides.sizes;

  return {
    src,
    ...(srcSet ? { srcSet } : {}),
    ...(sizes ? { sizes } : {}),
    alt,
    width: DIS_PROFILES[profile].width,
    loading,
    decoding,
  };
}

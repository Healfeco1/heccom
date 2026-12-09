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
  alt: string;
  width: number;
  loading: 'lazy' | 'eager';
  decoding: 'async' | 'sync' | 'auto';
}

const DEFAULT_PLACEHOLDER_SVG =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 400'%3E%3Crect width='400' height='400' fill='%23f3f4f6'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%239ca3af' font-family='sans-serif' font-size='20'%3ESin imagen%3C/text%3E%3C/svg%3E";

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

  const profileConfig = DIS_PROFILES[profile];
  const params = new URLSearchParams({
    width: String(profileConfig.width),
    quality: String(options.quality ?? profileConfig.quality),
    format: profileConfig.format,
    resize: options.resize ?? profileConfig.resize,
  });

  // Si ya es una URL completa de Supabase Storage, convertir /object/public -> /render/image/public
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.pathname.includes('/storage/v1/object/public/')) {
        parsed.pathname = parsed.pathname.replace(
          '/storage/v1/object/public/',
          '/storage/v1/render/image/public/'
        );
        params.forEach((value, key) => parsed.searchParams.set(key, value));
        return parsed.toString();
      }
      if (parsed.pathname.includes('/storage/v1/render/image/public/')) {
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
    'heccom-media';

  if (!supabaseUrl) {
    // Fallback seguro cuando aún no se configura SUPABASE_URL en local
    return `/${normalizePath(trimmed)}?${params.toString()}`;
  }

  const base = normalizeBaseUrl(supabaseUrl);
  const cleanPath = normalizePath(trimmed);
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

  return {
    src: getDisImageUrl(imagePath, profile, { supabaseUrl, bucket, quality, resize }),
    alt,
    width: DIS_PROFILES[profile].width,
    loading,
    decoding,
  };
}

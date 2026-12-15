export interface OptimizedImageVariant {
  suffix: 'card' | 'thumb';
  contentBase64: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface OptimizedUploadPayload {
  name: string;
  contentBase64: string;
  variants?: OptimizedImageVariant[];
  optimized: boolean;
  originalSizeBytes: number;
  optimizedSizeBytes: number;
}

export const IMAGE_VARIANT_SPECS = {
  pdp: { maxWidth: 1200, quality: 0.82 },
  card: { maxWidth: 600, quality: 0.82 },
  thumb: { maxWidth: 300, quality: 0.8 },
} as const;

export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.readAsDataURL(file);
  });
}

function stripExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx > 0 ? fileName.slice(0, idx) : fileName;
}

function isOptimizableRasterImage(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  const name = file.name.toLowerCase();
  if (mime.startsWith('video/') || /\.(mp4|webm|mov)$/.test(name)) return false;
  if (mime === 'image/gif' || name.endsWith('.gif')) return false;
  if (mime === 'image/svg+xml' || name.endsWith('.svg')) return false;
  return (
    mime.startsWith('image/') ||
    /\.(jpe?g|png|webp|avif|bmp)$/.test(name)
  );
}

async function decodeImageSource(
  file: File
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      close: () => bitmap.close(),
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo decodificar la imagen'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      close: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

async function renderWebpVariant(
  source: { width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void },
  maxWidth: number,
  quality: number
): Promise<{ blob: Blob; width: number; height: number } | null> {
  if (source.width <= 0 || source.height <= 0) return null;

  // Nunca agrandar si la imagen original es menor al objetivo
  const scale = source.width > maxWidth ? maxWidth / source.width : 1;
  const targetWidth = Math.max(1, Math.round(source.width * scale));
  const targetHeight = Math.max(1, Math.round(source.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  source.draw(ctx, targetWidth, targetHeight);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), 'image/webp', quality);
  });

  if (!blob || blob.type !== 'image/webp' || blob.size === 0) {
    return null;
  }

  return { blob, width: targetWidth, height: targetHeight };
}

/**
 * Convierte y comprime una imagen a WebP multi-resolución en el navegador:
 * - pdp (máx. 1200px, archivo principal `<stem>-pdp.webp`)
 * - card (máx. 600px, variante `<stem>-card.webp`)
 * - thumb (máx. 300px, variante `<stem>-thumb.webp`)
 *
 * Si el archivo no es imagen raster o el navegador no soporta WebP,
 * hace fallback limpio al archivo original sin fallar.
 */
export async function optimizeImageForUpload(file: File): Promise<OptimizedUploadPayload> {
  const fallback = async (): Promise<OptimizedUploadPayload> => ({
    name: file.name,
    contentBase64: await fileToBase64(file),
    optimized: false,
    originalSizeBytes: file.size,
    optimizedSizeBytes: file.size,
  });

  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    !isOptimizableRasterImage(file)
  ) {
    return fallback();
  }

  let decoded: Awaited<ReturnType<typeof decodeImageSource>> | null = null;
  try {
    decoded = await decodeImageSource(file);

    const [pdp, card, thumb] = await Promise.all([
      renderWebpVariant(decoded, IMAGE_VARIANT_SPECS.pdp.maxWidth, IMAGE_VARIANT_SPECS.pdp.quality),
      renderWebpVariant(decoded, IMAGE_VARIANT_SPECS.card.maxWidth, IMAGE_VARIANT_SPECS.card.quality),
      renderWebpVariant(decoded, IMAGE_VARIANT_SPECS.thumb.maxWidth, IMAGE_VARIANT_SPECS.thumb.quality),
    ]);

    if (!pdp || !card || !thumb) {
      return fallback();
    }

    const [pdpBase64, cardBase64, thumbBase64] = await Promise.all([
      fileToBase64(pdp.blob),
      fileToBase64(card.blob),
      fileToBase64(thumb.blob),
    ]);

    const cleanStem = stripExtension(file.name).replace(/-(pdp|card|thumb)$/i, '') || 'imagen';

    return {
      name: `${cleanStem}-pdp.webp`,
      contentBase64: pdpBase64,
      variants: [
        {
          suffix: 'card',
          contentBase64: cardBase64,
          width: card.width,
          height: card.height,
          sizeBytes: card.blob.size,
        },
        {
          suffix: 'thumb',
          contentBase64: thumbBase64,
          width: thumb.width,
          height: thumb.height,
          sizeBytes: thumb.blob.size,
        },
      ],
      optimized: true,
      originalSizeBytes: file.size,
      optimizedSizeBytes: pdp.blob.size,
    };
  } catch {
    return fallback();
  } finally {
    decoded?.close();
  }
}

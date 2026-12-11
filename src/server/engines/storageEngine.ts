import crypto from 'node:crypto';
import path from 'node:path';
import { getStorageBucketName, getSupabaseAdminClient } from '../db/supabaseClient.js';
import { AppError } from '../middlewares/errorHandler.js';

export interface UploadedStorageFile {
  fileName: string;
  storagePath: string;
  publicUrl: string;
  sizeBytes: number;
  mimeType: string;
  kind: 'image' | 'video';
}

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

export function inferMimeType(fileName: string, fallback = 'application/octet-stream'): string {
  const ext = path.extname(fileName).toLowerCase();
  return MIME_BY_EXT[ext] ?? fallback;
}

export function inferMediaKind(fileName: string, mimeType?: string): 'image' | 'video' {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.mp4' || ext === '.webm' || ext === '.mov' || mimeType?.startsWith('video/')) {
    return 'video';
  }
  return 'image';
}

/**
 * Sube un archivo al bucket de Supabase Storage (`heccom-media`) bajo la ruta
 * `<tenant_slug>/<categoria>/<archivo>` y registra el activo en `public.media_assets`.
 */
export async function uploadToSupabaseStorage(params: {
  tenantId: string;
  tenantSlug: string;
  category: string;
  fileName: string;
  buffer: Buffer;
  contentType?: string;
}): Promise<UploadedStorageFile | null> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return null;

  const bucket = getStorageBucketName();
  const safeTenant = params.tenantSlug.replace(/[^a-z0-9_-]/gi, '').toLowerCase();
  const safeCategory = params.category
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/[^a-zA-Z0-9/_-]/g, '') || 'general';
  const ext = path.extname(params.fileName).toLowerCase() || '.bin';
  const stem = path
    .basename(params.fileName, ext)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  const uniqueFileName = `${stem || 'archivo'}-${Date.now().toString(36)}-${crypto
    .randomBytes(3)
    .toString('hex')}${ext}`;
  const storagePath = `${safeTenant}/${safeCategory}/${uniqueFileName}`;
  const mimeType = params.contentType || inferMimeType(uniqueFileName);
  const kind = inferMediaKind(uniqueFileName, mimeType);

  const { error: uploadErr } = await supabase.storage
    .from(bucket)
    .upload(storagePath, params.buffer, {
      contentType: mimeType,
      upsert: false,
    });

  if (uploadErr) {
    throw new AppError(
      502,
      'STORAGE_UPLOAD_FAILED',
      `No se pudo subir el archivo a Supabase Storage (${bucket})`,
      uploadErr.message
    );
  }

  const { data: pubData } = supabase.storage.from(bucket).getPublicUrl(storagePath);
  const publicUrl = pubData.publicUrl;

  await supabase.from('media_assets').upsert(
    {
      tenant_id: params.tenantId,
      folder: safeCategory,
      file_name: uniqueFileName,
      storage_path: storagePath,
      public_url: publicUrl,
      mime_type: mimeType,
      kind,
      size_bytes: params.buffer.length,
    },
    { onConflict: 'tenant_id,storage_path' }
  );

  return {
    fileName: uniqueFileName,
    storagePath,
    publicUrl,
    sizeBytes: params.buffer.length,
    mimeType,
    kind,
  };
}

export async function deleteFromSupabaseStorage(
  tenantId: string,
  storagePath: string
): Promise<boolean> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return false;

  const bucket = getStorageBucketName();
  const { error } = await supabase.storage.from(bucket).remove([storagePath]);
  if (error) {
    throw new AppError(502, 'STORAGE_DELETE_FAILED', 'No se pudo eliminar el archivo de Storage', error.message);
  }

  await supabase
    .from('media_assets')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('storage_path', storagePath);

  return true;
}

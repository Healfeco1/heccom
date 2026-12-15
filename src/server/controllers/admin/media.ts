import fs from 'node:fs/promises';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { isSupabaseConfigured } from '../../db/supabaseClient.js';
import {
  deleteFromSupabaseStorage,
  uploadToSupabaseStorage,
} from '../../engines/storageEngine.js';
import { AppError } from '../../middlewares/errorHandler.js';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.mp4']);

interface MediaFolderItem {
  name: string;
  path: string;
  readOnly: boolean;
}

interface MediaFileItem {
  name: string;
  path: string;
  publicUrl: string;
  size: number;
  updatedAt: string;
  kind: 'image' | 'video';
  readOnly: boolean;
}

function sanitizeRelativeFolder(raw: unknown): string {
  const str = String(raw ?? '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .trim();
  if (!str) return '';
  const segments = str.split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg === '.' || seg === '..' || !/^[a-zA-Z0-9._-]+$/.test(seg)) {
      throw new AppError(400, 'INVALID_PATH', 'Ruta de carpeta inválida');
    }
  }
  return segments.join('/');
}

function sanitizeFileName(raw: string): string {
  const base = path.basename(raw.trim());
  const ext = path.extname(base).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new AppError(
      400,
      'UNSUPPORTED_FILE_TYPE',
      `Tipo de archivo no permitido (${ext}). Usa .jpg, .jpeg, .png, .webp, .gif o .mp4.`
    );
  }
  const stem = path
    .basename(base, ext)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `${stem || 'archivo'}${ext}`;
}

function tenantUploadsRoot(tenantSlug: string): string {
  return path.resolve(PUBLIC_DIR, 'uploads', tenantSlug);
}

function tenantDemoRoot(tenantSlug: string): string {
  return path.resolve(PUBLIC_DIR, 'demo', tenantSlug);
}

function assertInside(baseDir: string, targetPath: string): string {
  const resolved = path.resolve(targetPath);
  if (resolved !== baseDir && !resolved.startsWith(`${baseDir}${path.sep}`)) {
    throw new AppError(400, 'PATH_TRAVERSAL', 'Ruta fuera del directorio del tenant');
  }
  return resolved;
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function readDirectoryItems(
  absDir: string,
  relPrefix: string,
  publicPrefix: string,
  readOnly: boolean
): Promise<{ folders: MediaFolderItem[]; files: MediaFileItem[] }> {
  const entries = await fs.readdir(absDir, { withFileTypes: true });
  const folders: MediaFolderItem[] = [];
  const files: MediaFileItem[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    const fullPath = path.join(absDir, entry.name);

    if (entry.isDirectory()) {
      folders.push({ name: entry.name, path: relPath, readOnly });
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) continue;
      if (entry.name.endsWith('-card.webp') || entry.name.endsWith('-thumb.webp')) continue;
      const stat = await fs.stat(fullPath);
      files.push({
        name: entry.name,
        path: relPath,
        publicUrl: `${publicPrefix}/${entry.name}`,
        size: stat.size,
        updatedAt: stat.mtime.toISOString(),
        kind: ext === '.mp4' ? 'video' : 'image',
        readOnly,
      });
    }
  }

  folders.sort((a, b) => a.name.localeCompare(b.name));
  files.sort((a, b) => a.name.localeCompare(b.name));
  return { folders, files };
}

/**
 * GET /api/admin/media?folder=<ruta>
 */
export async function listMedia(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const tenantSlug = req.tenant.slug;
    const folder = sanitizeRelativeFolder(req.query.folder);

    const uploadsRoot = tenantUploadsRoot(tenantSlug);
    await fs.mkdir(uploadsRoot, { recursive: true });
    const demoRoot = tenantDemoRoot(tenantSlug);
    const hasDemo = await exists(demoRoot);

    // Navegación dentro de la carpeta virtual `demo` (solo lectura)
    if (folder === 'demo' || folder.startsWith('demo/')) {
      if (!hasDemo) {
        res.json({ currentFolder: folder, readOnly: true, folders: [], files: [] });
        return;
      }
      const subRel = folder === 'demo' ? '' : folder.slice('demo/'.length);
      const targetDir = assertInside(demoRoot, path.join(demoRoot, subRel));
      if (!(await exists(targetDir))) {
        throw new AppError(404, 'FOLDER_NOT_FOUND', 'Carpeta no encontrada');
      }
      const publicPrefix = subRel ? `/demo/${tenantSlug}/${subRel}` : `/demo/${tenantSlug}`;
      const { folders, files } = await readDirectoryItems(targetDir, folder, publicPrefix, true);
      res.json({ currentFolder: folder, readOnly: true, folders, files });
      return;
    }

    const targetDir = assertInside(uploadsRoot, path.join(uploadsRoot, folder));
    if (!(await exists(targetDir))) {
      throw new AppError(404, 'FOLDER_NOT_FOUND', 'Carpeta no encontrada');
    }

    const publicPrefix = folder ? `/uploads/${tenantSlug}/${folder}` : `/uploads/${tenantSlug}`;
    const { folders, files } = await readDirectoryItems(targetDir, folder, publicPrefix, false);

    // En la raíz del tenant, exponer la carpeta virtual `demo` si existen activos demo
    if (folder === '' && hasDemo) {
      folders.unshift({ name: 'demo', path: 'demo', readOnly: true });
    }

    res.json({ currentFolder: folder, readOnly: false, folders, files });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/media/folders
 */
export async function createMediaFolder(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const tenantSlug = req.tenant.slug;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const parentFolder = sanitizeRelativeFolder(body.parentFolder);
    if (parentFolder === 'demo' || parentFolder.startsWith('demo/')) {
      throw new AppError(400, 'READONLY_FOLDER', 'No se pueden crear carpetas dentro de demo/');
    }

    const rawName = String(body.name ?? '')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase();

    if (!rawName || rawName === 'demo') {
      throw new AppError(400, 'INVALID_FOLDER_NAME', 'Nombre de carpeta inválido');
    }

    const uploadsRoot = tenantUploadsRoot(tenantSlug);
    await fs.mkdir(uploadsRoot, { recursive: true });
    const targetDir = assertInside(uploadsRoot, path.join(uploadsRoot, parentFolder, rawName));
    await fs.mkdir(targetDir, { recursive: true });

    const relPath = parentFolder ? `${parentFolder}/${rawName}` : rawName;
    res.status(201).json({
      folder: { name: rawName, path: relPath, readOnly: false },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/admin/media/upload
 * Recibe `{ folder?: string, files: Array<{ name: string; contentBase64: string }> }`.
 */
export async function uploadMediaFiles(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const tenantSlug = req.tenant.slug;
    const body = (req.body ?? {}) as {
      folder?: string;
      files?: Array<{
        name?: string;
        contentBase64?: string;
        variants?: Array<{ suffix?: 'card' | 'thumb'; contentBase64?: string }>;
      }>;
    };

    const folder = sanitizeRelativeFolder(body.folder);
    if (folder === 'demo' || folder.startsWith('demo/')) {
      throw new AppError(
        400,
        'READONLY_FOLDER',
        'La carpeta demo/ es de solo lectura. Sube tus archivos en Inicio o en otra carpeta.'
      );
    }

    const incoming = Array.isArray(body.files) ? body.files : [];
    if (incoming.length === 0) {
      throw new AppError(400, 'NO_FILES', 'Debes enviar al menos un archivo');
    }

    const uploadsRoot = tenantUploadsRoot(tenantSlug);
    const targetDir = assertInside(uploadsRoot, path.join(uploadsRoot, folder));
    await fs.mkdir(targetDir, { recursive: true });

    const uploaded: MediaFileItem[] = [];
    for (const item of incoming) {
      const safeName = sanitizeFileName(String(item.name ?? ''));
      const rawB64 = String(item.contentBase64 ?? '').replace(/^data:[^;]+;base64,/, '');
      if (!rawB64) {
        throw new AppError(400, 'EMPTY_FILE', `El archivo ${safeName} está vacío`);
      }

      const buffer = Buffer.from(rawB64, 'base64');

      // Si Supabase Storage está configurado, subir directamente al bucket `heccom-media`
      if (isSupabaseConfigured() && req.tenantId) {
        const stored = await uploadToSupabaseStorage({
          tenantId: req.tenantId,
          tenantSlug,
          category: folder || 'media',
          fileName: safeName,
          buffer,
        });
        if (stored) {
          // Subir variantes responsivas (-card.webp, -thumb.webp) en paralelo si existen
          const variants = Array.isArray(item.variants) ? item.variants : [];
          if (variants.length > 0 && stored.fileName.endsWith('-pdp.webp')) {
            const basePrefix = stored.fileName.slice(0, -'-pdp.webp'.length);
            await Promise.all(
              variants
                .filter((v) => (v.suffix === 'card' || v.suffix === 'thumb') && v.contentBase64)
                .map((v) => {
                  const vB64 = String(v.contentBase64 ?? '').replace(/^data:[^;]+;base64,/, '');
                  if (!vB64) return Promise.resolve(null);
                  const vBuffer = Buffer.from(vB64, 'base64');
                  return uploadToSupabaseStorage({
                    tenantId: req.tenantId!,
                    tenantSlug,
                    category: folder || 'media',
                    fileName: `${basePrefix}-${v.suffix}.webp`,
                    exactFileName: `${basePrefix}-${v.suffix}.webp`,
                    buffer: vBuffer,
                    contentType: 'image/webp',
                    registerAsset: false,
                  }).catch(() => null);
                })
            );
          }

          uploaded.push({
            name: stored.fileName,
            path: stored.storagePath,
            publicUrl: stored.publicUrl,
            size: stored.sizeBytes,
            updatedAt: new Date().toISOString(),
            kind: stored.kind,
            readOnly: false,
          });
          continue;
        }
      }

      let finalName = safeName;
      let targetFile = assertInside(uploadsRoot, path.join(targetDir, finalName));
      if (await exists(targetFile)) {
        const ext = path.extname(safeName);
        const stem = path.basename(safeName, ext);
        const isPdp = ext.toLowerCase() === '.webp' && stem.endsWith('-pdp');
        const cleanStem = isPdp ? stem.slice(0, -'-pdp'.length) : stem;
        finalName = `${cleanStem}-${Date.now().toString(36)}${isPdp ? '-pdp' : ''}${ext}`;
        targetFile = assertInside(uploadsRoot, path.join(targetDir, finalName));
      }

      await fs.writeFile(targetFile, buffer);
      // Guardar variantes responsivas hermanas en disco local si aplican
      const variants = Array.isArray(item.variants) ? item.variants : [];
      if (variants.length > 0 && finalName.endsWith('-pdp.webp')) {
        const basePrefix = finalName.slice(0, -'-pdp.webp'.length);
        await Promise.all(
          variants
            .filter((v) => (v.suffix === 'card' || v.suffix === 'thumb') && v.contentBase64)
            .map(async (v) => {
              const vB64 = String(v.contentBase64 ?? '').replace(/^data:[^;]+;base64,/, '');
              if (!vB64) return;
              const vFile = assertInside(uploadsRoot, path.join(targetDir, `${basePrefix}-${v.suffix}.webp`));
              await fs.writeFile(vFile, Buffer.from(vB64, 'base64'));
            })
        );
      }
      const stat = await fs.stat(targetFile);
      const relPath = folder ? `${folder}/${finalName}` : finalName;
      const publicUrl = folder
        ? `/uploads/${tenantSlug}/${folder}/${finalName}`
        : `/uploads/${tenantSlug}/${finalName}`;

      uploaded.push({
        name: finalName,
        path: relPath,
        publicUrl,
        size: stat.size,
        updatedAt: stat.mtime.toISOString(),
        kind: path.extname(finalName).toLowerCase() === '.mp4' ? 'video' : 'image',
        readOnly: false,
      });
    }

    res.status(201).json({ uploaded });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/admin/media
 * Elimina un archivo o carpeta vacía dentro de `public/uploads/<tenant>/`.
 */
export async function deleteMediaItem(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const tenantSlug = req.tenant.slug;
    const body = (req.body ?? {}) as { path?: string };
    const relPath = sanitizeRelativeFolder(body.path ?? req.query.path);

    if (!relPath) {
      throw new AppError(400, 'PATH_REQUIRED', 'Debes indicar la ruta a eliminar');
    }
    if (relPath === 'demo' || relPath.startsWith('demo/')) {
      throw new AppError(400, 'READONLY_FOLDER', 'Los activos de demo/ son de solo lectura');
    }

    if (isSupabaseConfigured() && req.tenantId && relPath.startsWith(`${tenantSlug}/`)) {
      await deleteFromSupabaseStorage(req.tenantId, relPath);
      res.json({ deleted: true, path: relPath });
      return;
    }

    const uploadsRoot = tenantUploadsRoot(tenantSlug);
    const targetPath = assertInside(uploadsRoot, path.join(uploadsRoot, relPath));
    if (!(await exists(targetPath))) {
      throw new AppError(404, 'MEDIA_NOT_FOUND', 'Archivo o carpeta no encontrado');
    }

    const stat = await fs.stat(targetPath);
    if (stat.isDirectory()) {
      const children = await fs.readdir(targetPath);
      if (children.length > 0) {
        throw new AppError(
          400,
          'FOLDER_NOT_EMPTY',
          'Solo se pueden eliminar carpetas vacías. Elimina primero sus archivos.'
        );
      }
      await fs.rmdir(targetPath);
    } else {
      await fs.unlink(targetPath);
    }

    res.json({ deleted: true, path: relPath });
  } catch (error) {
    next(error);
  }
}

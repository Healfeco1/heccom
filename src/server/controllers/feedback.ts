import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import type {
  BugContextArea,
  FeedbackAttachmentType,
  FeedbackCategory,
  FeedbackType,
} from '../../shared/types/feedback.js';
import { createFeedbackTicket } from '../db/feedbackStore.js';
import { isSupabaseConfigured } from '../db/supabaseClient.js';
import { uploadToSupabaseStorage } from '../engines/storageEngine.js';
import { AppError } from '../middlewares/errorHandler.js';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const ALLOWED_VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov']);

const VALID_CATEGORIES = new Set<FeedbackCategory>([
  'sitio_web',
  'tienda',
  'soporte',
  'venta',
  'devolucion',
  'error_sistema',
  'otro',
]);

const VALID_BUG_AREAS = new Set<BugContextArea>([
  'catalogo_producto',
  'carrito_checkout',
  'busqueda_filtros',
  'cuenta_pedidos',
  'otro',
]);

interface ParsedMultipartFile {
  fieldName: string;
  filename: string;
  contentType: string;
  buffer: Buffer;
}

interface ParsedMultipartResult {
  fields: Record<string, string>;
  file: ParsedMultipartFile | null;
}

/**
 * Parser ligero de multipart/form-data sin dependencias externas.
 */
function parseMultipartBuffer(body: Buffer, contentTypeHeader: string): ParsedMultipartResult {
  const boundaryMatch = contentTypeHeader.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!boundaryMatch) {
    throw new AppError(400, 'INVALID_MULTIPART', 'Encabezado multipart sin boundary');
  }
  const boundary = boundaryMatch[1] || boundaryMatch[2];
  const delimiter = Buffer.from(`--${boundary}`);
  const headerSep = Buffer.from('\r\n\r\n');

  const fields: Record<string, string> = {};
  let file: ParsedMultipartFile | null = null;

  let offset = body.indexOf(delimiter);
  while (offset !== -1) {
    const start = offset + delimiter.length;
    // Verificar cierre final "--"
    if (body[start] === 0x2d && body[start + 1] === 0x2d) break;

    const partStart = body[start] === 0x0d && body[start + 1] === 0x0a ? start + 2 : start;
    const nextDelimiter = body.indexOf(delimiter, partStart);
    if (nextDelimiter === -1) break;

    // El contenido termina justo antes de \r\n--boundary
    let partEnd = nextDelimiter;
    if (body[partEnd - 2] === 0x0d && body[partEnd - 1] === 0x0a) {
      partEnd -= 2;
    }

    const headerEnd = body.indexOf(headerSep, partStart);
    if (headerEnd !== -1 && headerEnd < partEnd) {
      const rawHeaders = body.subarray(partStart, headerEnd).toString('utf8');
      const contentBuf = body.subarray(headerEnd + 4, partEnd);

      const dispMatch = rawHeaders.match(/content-disposition:\s*form-data;([^\r\n]+)/i);
      if (dispMatch) {
        const nameMatch = dispMatch[1].match(/name="([^"]+)"/i);
        const filenameMatch = dispMatch[1].match(/filename="([^"]*)"/i);
        const fieldName = nameMatch?.[1] ?? '';

        if (filenameMatch && filenameMatch[1]) {
          const ctMatch = rawHeaders.match(/content-type:\s*([^\r\n]+)/i);
          file = {
            fieldName,
            filename: filenameMatch[1],
            contentType: ctMatch?.[1]?.trim() ?? 'application/octet-stream',
            buffer: Buffer.from(contentBuf),
          };
        } else if (fieldName) {
          fields[fieldName] = contentBuf.toString('utf8');
        }
      }
    }

    offset = nextDelimiter;
  }

  return { fields, file };
}

function resolveExtension(filename: string, contentType: string): {
  ext: string;
  kind: FeedbackAttachmentType;
} {
  let ext = path.extname(filename).toLowerCase();
  if (!ext) {
    if (contentType.includes('png')) ext = '.png';
    else if (contentType.includes('webp')) ext = '.webp';
    else if (contentType.includes('jpeg') || contentType.includes('jpg')) ext = '.jpg';
    else if (contentType.includes('gif')) ext = '.gif';
    else if (contentType.includes('webm')) ext = '.webm';
    else if (contentType.includes('quicktime')) ext = '.mov';
    else if (contentType.includes('mp4')) ext = '.mp4';
  }

  if (ALLOWED_IMAGE_EXTS.has(ext)) return { ext, kind: 'image' };
  if (ALLOWED_VIDEO_EXTS.has(ext)) return { ext, kind: 'video' };

  throw new AppError(
    400,
    'UNSUPPORTED_ATTACHMENT',
    'Formato de archivo no permitido. Usa JPG, PNG, WebP, GIF, MP4, MOV o WebM.'
  );
}

async function saveAttachment(
  tenantId: string,
  tenantSlug: string,
  file: ParsedMultipartFile
): Promise<{ url: string; type: FeedbackAttachmentType }> {
  if (file.buffer.length === 0) {
    throw new AppError(400, 'EMPTY_ATTACHMENT', 'El archivo adjunto está vacío');
  }
  if (file.buffer.length > MAX_FILE_BYTES) {
    throw new AppError(413, 'ATTACHMENT_TOO_LARGE', 'El archivo supera el límite máximo de 25 MB');
  }

  const { ext, kind } = resolveExtension(file.filename, file.contentType);

  // Si Supabase Storage está configurado, subir a `<tenant_slug>/feedback/<archivo>`
  if (isSupabaseConfigured()) {
    const stored = await uploadToSupabaseStorage({
      tenantId,
      tenantSlug,
      category: 'feedback',
      fileName: file.filename || `evidencia${ext}`,
      buffer: file.buffer,
      contentType: file.contentType,
    });
    if (stored) {
      return { url: stored.publicUrl, type: stored.kind };
    }
  }

  const safeTenant = tenantSlug.replace(/[^a-z0-9_-]/gi, '').toLowerCase();
  const feedbackDir = path.resolve(PUBLIC_DIR, 'uploads', safeTenant, 'feedback');
  await fs.mkdir(feedbackDir, { recursive: true });

  const uniqueName = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  const targetPath = path.resolve(feedbackDir, uniqueName);
  if (!targetPath.startsWith(`${feedbackDir}${path.sep}`)) {
    throw new AppError(400, 'INVALID_PATH', 'Ruta inválida');
  }

  await fs.writeFile(targetPath, file.buffer);
  return {
    url: `/uploads/${safeTenant}/feedback/${uniqueName}`,
    type: kind,
  };
}

function parseContact(raw: string): {
  contactEmail: string | null;
  contactPhone: string | null;
  contactInfo: string | null;
} {
  const clean = raw.trim();
  if (!clean) return { contactEmail: null, contactPhone: null, contactInfo: null };
  if (clean.includes('@')) {
    return { contactEmail: clean, contactPhone: null, contactInfo: clean };
  }
  return { contactEmail: null, contactPhone: clean, contactInfo: clean };
}

/**
 * POST /api/feedback
 * Recibe multipart/form-data (o JSON) con feedback o reporte de error (ticket QA).
 */
export async function submitFeedback(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenant) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    }
    const tenantSlug = req.tenant.slug;
    const contentType = req.headers['content-type'] ?? '';

    let fields: Record<string, string> = {};
    let file: ParsedMultipartFile | null = null;

    if (contentType.toLowerCase().includes('multipart/form-data')) {
      if (!Buffer.isBuffer(req.body)) {
        throw new AppError(400, 'INVALID_BODY', 'No se pudo leer el formulario multipart');
      }
      const parsed = parseMultipartBuffer(req.body, contentType);
      fields = parsed.fields;
      file = parsed.file;
    } else if (req.body && typeof req.body === 'object') {
      const bodyObj = req.body as Record<string, unknown>;
      for (const [k, v] of Object.entries(bodyObj)) {
        if (typeof v === 'string' || typeof v === 'number') {
          fields[k] = String(v);
        }
      }
    }

    const type: FeedbackType = fields.type === 'bug' ? 'bug' : 'feedback';
    const rawCategory = (fields.category ?? (type === 'bug' ? 'error_sistema' : 'sitio_web'))
      .trim()
      .toLowerCase() as FeedbackCategory;
    const category: FeedbackCategory = VALID_CATEGORIES.has(rawCategory)
      ? rawCategory
      : type === 'bug'
        ? 'error_sistema'
        : 'otro';

    const rawBugArea = (fields.bugArea ?? '').trim().toLowerCase() as BugContextArea;
    const bugArea: BugContextArea | null =
      type === 'bug' && VALID_BUG_AREAS.has(rawBugArea) ? rawBugArea : null;

    const stepsToReproduce = fields.stepsToReproduce?.trim() || null;
    const actualResult = fields.actualResult?.trim() || null;
    const expectedResult = fields.expectedResult?.trim() || null;
    const rawMessage = fields.message?.trim() || '';
    const message = type === 'bug' ? actualResult || rawMessage : rawMessage;

    let rating: number | null = null;
    if (fields.rating && fields.rating.trim() !== '') {
      const parsedRating = Number.parseInt(fields.rating, 10);
      if (Number.isFinite(parsedRating) && parsedRating >= 1 && parsedRating <= 5) {
        rating = parsedRating;
      }
    }

    if (type === 'bug' && !message && !file) {
      throw new AppError(
        400,
        'ACTUAL_RESULT_REQUIRED',
        'Cuéntanos brevemente qué problema tuviste o adjunta una captura/video.'
      );
    }
    if (type === 'feedback' && !message && rating === null) {
      throw new AppError(
        400,
        'FEEDBACK_REQUIRED',
        'Agrega una calificación o un comentario antes de enviar.'
      );
    }

    let attachmentUrl: string | null = null;
    let attachmentType: FeedbackAttachmentType | null = null;
    if (file) {
      const saved = await saveAttachment(req.tenant.id, tenantSlug, file);
      attachmentUrl = saved.url;
      attachmentType = saved.type;
    }

    const fallbackBugMessage =
      attachmentType === 'video' ? 'Reporte con video adjunto' : 'Reporte con captura adjunta';
    const finalMessage =
      type === 'bug'
        ? message || fallbackBugMessage
        : message || `Calificación de ${rating}/5 estrellas`;

    const rawContact =
      fields.contactInfo || fields.contactEmail || fields.contactPhone || '';
    const contact = parseContact(rawContact);

    const ticket = createFeedbackTicket(tenantSlug, {
      type,
      category,
      bugArea,
      rating,
      message: finalMessage,
      stepsToReproduce,
      actualResult: type === 'bug' ? actualResult || finalMessage : null,
      expectedResult,
      contactEmail: fields.contactEmail?.trim() || contact.contactEmail,
      contactPhone: fields.contactPhone?.trim() || contact.contactPhone,
      contactInfo: contact.contactInfo,
      attachmentUrl,
      attachmentType,
      metadata: {
        pageUrl: fields.pageUrl?.trim() || req.header('referer') || '',
        userAgent: fields.userAgent?.trim() || req.header('user-agent') || '',
        viewport: fields.viewport?.trim() || '',
        createdAt: new Date().toISOString(),
      },
    });

    res.status(201).json({ id: ticket.id, ticket });
  } catch (error) {
    next(error);
  }
}

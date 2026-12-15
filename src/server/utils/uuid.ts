import { AppError } from '../middlewares/errorHandler.js';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

export function assertValidUuid(value: unknown, resourceLabel = 'recurso'): string {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!UUID_RE.test(clean)) {
    throw new AppError(400, 'INVALID_ID', `El identificador de ${resourceLabel} no es válido.`);
  }
  return clean;
}

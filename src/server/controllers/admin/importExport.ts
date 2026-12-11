import type { NextFunction, Request, Response } from 'express';
import {
  ENTITY_SCHEMAS,
  buildExportEnvelope,
  executeImportPayload,
  extractEntityItems,
  isValidImportExportEntity,
  listImportExportJobs,
  recordImportExportJob,
  serializeToCsv,
  validateImportPayload,
  type ImportMode,
} from '../../engines/importExportEngine.js';
import { AppError } from '../../middlewares/errorHandler.js';

function parseEntityParam(raw: string) {
  if (!isValidImportExportEntity(raw)) {
    throw new AppError(400, 'INVALID_ENTITY', `Entidad no soportada: ${raw}`);
  }
  return raw;
}

function parseMode(raw: unknown): ImportMode {
  if (raw === 'create_only' || raw === 'update_only' || raw === 'merge') return raw;
  return 'merge';
}

export function getImportExportJobs(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const entity = typeof req.query.entity === 'string' ? req.query.entity : undefined;
    res.json({ jobs: listImportExportJobs(req.tenant.slug, entity) });
  } catch (error) {
    next(error);
  }
}

export function exportEntityData(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const entity = parseEntityParam(req.params.entity);
    const format = req.query.format === 'csv' ? 'csv' : 'json';
    const schema = ENTITY_SCHEMAS[entity];

    if (format === 'csv' && !schema.supportsCsv) {
      throw new AppError(400, 'CSV_NOT_SUPPORTED', `${schema.label} solo admite exportación JSON.`);
    }

    const items = extractEntityItems(req.tenant, req.tenantSettings, entity);
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `${req.tenant.slug}-${entity}-${stamp}.${format}`;

    recordImportExportJob(req.tenant.slug, {
      process: 'export',
      entity,
      format,
      filename,
      resultSummary: `${items.length} registro(s) exportado(s)`,
      status: 'completed',
    });

    if (format === 'csv') {
      const csv = serializeToCsv(items, schema.requiredColumns);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(csv);
      return;
    }

    const envelope = buildExportEnvelope(req.tenant.slug, entity, items);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(envelope, null, 2));
  } catch (error) {
    next(error);
  }
}

export function downloadEntityTemplate(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const entity = parseEntityParam(req.params.entity);
    const format = req.query.format === 'csv' ? 'csv' : 'json';
    const schema = ENTITY_SCHEMAS[entity];
    const filename = `plantilla-${entity}.${format}`;

    if (format === 'csv' && schema.supportsCsv) {
      const csv = serializeToCsv([schema.templateItem], schema.requiredColumns);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(csv);
      return;
    }

    const envelope = buildExportEnvelope(req.tenant.slug, entity, [schema.templateItem]);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(envelope, null, 2));
  } catch (error) {
    next(error);
  }
}

export function validateEntityImport(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const entity = parseEntityParam(req.params.entity);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const format = body.format === 'csv' ? 'csv' : 'json';
    const content = typeof body.content === 'string' ? body.content : '';
    const mode = parseMode(body.mode);

    const { report } = validateImportPayload(
      req.tenant,
      req.tenantSettings,
      entity,
      format,
      content,
      mode
    );

    res.json(report);
  } catch (error) {
    next(error);
  }
}

export function executeEntityImport(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const entity = parseEntityParam(req.params.entity);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const format = body.format === 'csv' ? 'csv' : 'json';
    const content = typeof body.content === 'string' ? body.content : '';
    const mode = parseMode(body.mode);
    const filename =
      typeof body.filename === 'string' && body.filename.trim()
        ? body.filename.trim()
        : `import-${entity}.${format}`;

    const { report, job } = executeImportPayload(
      req.tenant,
      req.tenantSettings,
      entity,
      format,
      content,
      mode,
      filename
    );

    if (!report.valid) {
      res.status(400).json({ ...report, job });
      return;
    }

    res.json({ ...report, job });
  } catch (error) {
    next(error);
  }
}

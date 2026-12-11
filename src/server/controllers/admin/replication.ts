import type { Request, Response } from 'express';
import {
  ALL_REPLICATION_GROUPS,
  getReplicationStatus,
  isReplicationEnabled,
  runDataReplication,
  type ReplicationDirection,
  type ReplicationGroup,
} from '../../services/replication.js';

export async function getAdminReplicationStatus(_req: Request, res: Response) {
  try {
    const status = await getReplicationStatus();
    res.json(status);
  } catch (err) {
    console.error('[Replication Status Error]', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Error consultando estado de replicación',
    });
  }
}

export async function postAdminReplicationRun(req: Request, res: Response) {
  const gate = isReplicationEnabled();
  if (!gate.enabled) {
    res.status(403).json({
      error: gate.reason || 'Data Replication está deshabilitado en este entorno.',
    });
    return;
  }

  const body = (req.body || {}) as {
    direction?: unknown;
    tenantSlugs?: unknown;
    groups?: unknown;
    dryRun?: unknown;
  };

  const direction: ReplicationDirection | null =
    body.direction === 'dev-to-prod' || body.direction === 'prod-to-dev'
      ? body.direction
      : null;

  if (!direction) {
    res.status(400).json({
      error: "El campo 'direction' debe ser 'dev-to-prod' o 'prod-to-dev'.",
    });
    return;
  }

  const tenantSlugs: string[] | 'all' | null =
    body.tenantSlugs === 'all'
      ? 'all'
      : Array.isArray(body.tenantSlugs)
        ? body.tenantSlugs.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : null;

  if (!tenantSlugs || (Array.isArray(tenantSlugs) && tenantSlugs.length === 0)) {
    res.status(400).json({
      error: "El campo 'tenantSlugs' debe ser 'all' o un arreglo de slugs de tenant.",
    });
    return;
  }

  const groups: ReplicationGroup[] = Array.isArray(body.groups)
    ? body.groups.filter((g): g is ReplicationGroup =>
        ALL_REPLICATION_GROUPS.includes(g as ReplicationGroup)
      )
    : [];

  if (groups.length === 0) {
    res.status(400).json({
      error: 'Selecciona al menos un Replication Group válido.',
    });
    return;
  }

  const dryRun = body.dryRun !== false;

  try {
    const report = await runDataReplication({
      direction,
      tenantSlugs,
      groups,
      dryRun,
    });
    res.json(report);
  } catch (err) {
    console.error('[Replication Run Error]', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Error ejecutando replicación de datos',
    });
  }
}

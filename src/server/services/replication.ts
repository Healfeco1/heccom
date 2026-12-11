import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  getStorageBucketName,
  getSupabaseAdminClient,
  getSupabaseHost,
  logSystemEvent,
} from '../db/supabaseClient.js';

export type ReplicationDirection = 'dev-to-prod' | 'prod-to-dev';

export type ReplicationGroup =
  | 'preferences'
  | 'catalog'
  | 'inventory_prices'
  | 'cms'
  | 'promotions'
  | 'media';

export const ALL_REPLICATION_GROUPS: ReplicationGroup[] = [
  'preferences',
  'catalog',
  'inventory_prices',
  'cms',
  'promotions',
  'media',
];

/**
 * Tablas estrictamente excluidas de cualquier replicación (NUNCA tocar en ninguna dirección).
 */
export const EXCLUDED_REPLICATION_TABLES = Object.freeze([
  'orders',
  'order_items',
  'customers',
  'customer_addresses',
  'customer_groups',
  'customer_group_members',
  'feedback_tickets',
  'ticket_comments',
  'system_logs',
] as const);

export interface ReplicationRequest {
  direction: ReplicationDirection;
  tenantSlugs: string[] | 'all';
  groups: ReplicationGroup[];
  dryRun: boolean;
}

export interface TableReplicationReport {
  table: string;
  group: ReplicationGroup;
  sourceCount: number;
  syncedCount: number;
  skippedCount: number;
  error?: string;
}

export interface StorageReplicationReport {
  sourceFiles: number;
  copiedFiles: number;
  failedFiles: number;
  errors: string[];
}

export interface ReplicationRunReport {
  ok: boolean;
  dryRun: boolean;
  direction: ReplicationDirection;
  sourceHost: string;
  sourceBucket: string;
  targetHost: string;
  targetBucket: string;
  tenants: string[];
  groups: ReplicationGroup[];
  tables: TableReplicationReport[];
  storage: StorageReplicationReport;
  totalRecords: number;
  errors: string[];
  durationMs: number;
  jobId?: string;
  executedAt: string;
}

export interface ReplicationHistoryEntry {
  id: string;
  tenantId: string;
  direction: string;
  groups: string;
  summary: string;
  status: 'completed' | 'failed';
  createdAt: string;
}

export interface ReplicationEnvStatus {
  enabled: boolean;
  disabledReason?: string;
  appEnv: string;
  local: {
    label: string;
    host: string | null;
    bucket: string;
    connected: boolean;
    error?: string;
    tenants: Array<{ id: string; slug: string; name: string }>;
  };
  peer: {
    label: string;
    host: string | null;
    bucket: string;
    configured: boolean;
    connected: boolean;
    error?: string;
    tenants: Array<{ id: string; slug: string; name: string }>;
  };
  history: ReplicationHistoryEntry[];
}

interface EnvContext {
  label: string;
  url: string;
  host: string;
  bucket: string;
  client: SupabaseClient;
}

let cachedPeerClient: SupabaseClient | null = null;
let cachedPeerKeySig = '';

export function isReplicationEnabled(): { enabled: boolean; reason?: string } {
  const appEnv = (process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
  if (appEnv === 'production') {
    return {
      enabled: false,
      reason: 'Data Replication está bloqueado automáticamente en entornos de producción.',
    };
  }
  if (process.env.REPLICATION_ENABLED !== 'true') {
    return {
      enabled: false,
      reason: 'REPLICATION_ENABLED no está activo en .env (requiere REPLICATION_ENABLED=true).',
    };
  }
  return { enabled: true };
}

function getPeerConfig() {
  const url = process.env.PEER_SUPABASE_URL?.trim() || '';
  const key = process.env.PEER_SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  const bucket = process.env.PEER_SUPABASE_STORAGE_BUCKET?.trim() || 'heccom-prod';
  let host: string | null = null;
  if (url) {
    try {
      host = new URL(url).hostname;
    } catch {
      host = null;
    }
  }
  return { url, key, bucket, host, configured: Boolean(url && key && host) };
}

function getPeerSupabaseClient(): SupabaseClient | null {
  const { url, key, configured } = getPeerConfig();
  if (!configured) return null;

  const sig = `${url}|${key}`;
  if (!cachedPeerClient || cachedPeerKeySig !== sig) {
    cachedPeerClient = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    cachedPeerKeySig = sig;
  }
  return cachedPeerClient;
}

/**
 * Reescribe cualquier URL de Supabase Storage perteneciente al entorno `source`
 * para que apunte al host y bucket de `target`.
 */
function rewriteStorageUrls<T>(
  value: T,
  source: Pick<EnvContext, 'url' | 'host' | 'bucket'>,
  target: Pick<EnvContext, 'url' | 'host' | 'bucket'>
): T {
  const srcBase = source.url.replace(/\/+$/, '');
  const tgtBase = target.url.replace(/\/+$/, '');

  const srcPublicPrefix = `${srcBase}/storage/v1/object/public/${source.bucket}/`;
  const tgtPublicPrefix = `${tgtBase}/storage/v1/object/public/${target.bucket}/`;

  const srcRenderPrefix = `${srcBase}/storage/v1/render/image/public/${source.bucket}/`;
  const tgtRenderPrefix = `${tgtBase}/storage/v1/render/image/public/${target.bucket}/`;

  const rewrite = (val: unknown): unknown => {
    if (typeof val === 'string') {
      let next = val;
      if (next.includes(srcPublicPrefix)) {
        next = next.split(srcPublicPrefix).join(tgtPublicPrefix);
      }
      if (next.includes(srcRenderPrefix)) {
        next = next.split(srcRenderPrefix).join(tgtRenderPrefix);
      }
      return next;
    }
    if (Array.isArray(val)) {
      return val.map(rewrite);
    }
    if (val && typeof val === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        out[k] = rewrite(v);
      }
      return out;
    }
    return val;
  };

  return rewrite(value) as T;
}

function stripColumns<T extends Record<string, unknown>>(
  rows: T[],
  omitCols: string[]
): Record<string, unknown>[] {
  if (omitCols.length === 0) return rows;
  const omitSet = new Set(omitCols);
  return rows.map((row) => {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      if (!omitSet.has(k)) {
        clean[k] = v;
      }
    }
    return clean;
  });
}

async function listStorageFilesRecursive(
  client: SupabaseClient,
  bucket: string,
  prefix: string
): Promise<Array<{ path: string; mimeType?: string }>> {
  const results: Array<{ path: string; mimeType?: string }> = [];

  async function walk(folder: string) {
    const { data, error } = await client.storage.from(bucket).list(folder, {
      limit: 1000,
      sortBy: { column: 'name', order: 'asc' },
    });
    if (error || !data) return;

    for (const item of data) {
      if (!item.name || item.name === '.emptyFolderPlaceholder') continue;
      const fullPath = folder ? `${folder}/${item.name}` : item.name;
      // En Supabase Storage, las carpetas tienen id === null
      if (item.id === null) {
        await walk(fullPath);
      } else {
        const mimeType =
          (item.metadata && typeof item.metadata.mimetype === 'string'
            ? item.metadata.mimetype
            : undefined) || undefined;
        results.push({ path: fullPath, mimeType });
      }
    }
  }

  await walk(prefix);
  return results;
}

async function upsertInChunks(
  client: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
  onConflict: string,
  chunkSize = 100
): Promise<{ synced: number; error?: string }> {
  if (EXCLUDED_REPLICATION_TABLES.includes(table as (typeof EXCLUDED_REPLICATION_TABLES)[number])) {
    throw new Error(`Intento bloqueado de escribir en tabla excluida: ${table}`);
  }
  if (rows.length === 0) return { synced: 0 };

  let synced = 0;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await client.from(table).upsert(chunk, { onConflict });
    if (error) {
      return { synced, error: error.message };
    }
    synced += chunk.length;
  }
  return { synced };
}

export async function getReplicationStatus(): Promise<ReplicationEnvStatus> {
  const appEnv = process.env.APP_ENV || process.env.NODE_ENV || 'development';
  const gate = isReplicationEnabled();

  const localClient = getSupabaseAdminClient();
  const localHost = getSupabaseHost();
  const localBucket = getStorageBucketName();

  const peerCfg = getPeerConfig();
  const peerClient = getPeerSupabaseClient();

  const status: ReplicationEnvStatus = {
    enabled: gate.enabled,
    disabledReason: gate.reason,
    appEnv,
    local: {
      label: localBucket || 'heccom-dev',
      host: localHost,
      bucket: localBucket,
      connected: false,
      tenants: [],
    },
    peer: {
      label: peerCfg.bucket || 'heccom-prod',
      host: peerCfg.host,
      bucket: peerCfg.bucket,
      configured: peerCfg.configured,
      connected: false,
      tenants: [],
    },
    history: [],
  };

  if (!gate.enabled) {
    return status;
  }

  // Probar conexión local
  if (localClient) {
    try {
      const { data, error } = await localClient
        .from('tenants')
        .select('id, slug, name')
        .order('slug', { ascending: true });
      if (error) {
        status.local.error = error.message;
      } else {
        status.local.connected = true;
        status.local.tenants = (data || []) as Array<{ id: string; slug: string; name: string }>;
      }
    } catch (err) {
      status.local.error = err instanceof Error ? err.message : String(err);
    }

    // Historial reciente de replicaciones en import_export_jobs (entity = 'replication')
    try {
      const { data: jobs } = await localClient
        .from('import_export_jobs')
        .select('id, tenant_id, mode, filename, result_summary, status, created_at')
        .eq('entity', 'replication')
        .order('created_at', { ascending: false })
        .limit(20);

      if (jobs) {
        status.history = jobs.map((j) => {
          const filenameParts = String(j.filename || '').split(':');
          return {
            id: String(j.id),
            tenantId: String(j.tenant_id),
            direction: String(j.mode || filenameParts[1] || 'dev-to-prod'),
            groups: filenameParts[2] || '',
            summary: String(j.result_summary || ''),
            status: j.status === 'failed' ? 'failed' : 'completed',
            createdAt: String(j.created_at),
          };
        });
      }
    } catch {
      // Historial opcional
    }
  } else {
    status.local.error = 'SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY no configurados.';
  }

  // Probar conexión peer
  if (peerClient) {
    try {
      const { data, error } = await peerClient
        .from('tenants')
        .select('id, slug, name')
        .order('slug', { ascending: true });
      if (error) {
        status.peer.error = error.message;
      } else {
        status.peer.connected = true;
        status.peer.tenants = (data || []) as Array<{ id: string; slug: string; name: string }>;
      }
    } catch (err) {
      status.peer.error = err instanceof Error ? err.message : String(err);
    }
  } else {
    status.peer.error =
      'PEER_SUPABASE_URL o PEER_SUPABASE_SERVICE_ROLE_KEY no configurados en .env.';
  }

  return status;
}

export async function runDataReplication(req: ReplicationRequest): Promise<ReplicationRunReport> {
  const startedAt = Date.now();
  const gate = isReplicationEnabled();
  if (!gate.enabled) {
    throw new Error(gate.reason || 'Data Replication está deshabilitado.');
  }

  const localClient = getSupabaseAdminClient();
  const localUrl = process.env.SUPABASE_URL?.trim() || '';
  const localHost = getSupabaseHost();
  const localBucket = getStorageBucketName();

  if (!localClient || !localUrl || !localHost) {
    throw new Error('Entorno local de Supabase no configurado correctamente.');
  }

  const peerCfg = getPeerConfig();
  const peerClient = getPeerSupabaseClient();
  if (!peerClient || !peerCfg.configured || !peerCfg.host) {
    throw new Error(
      'Entorno remoto (PEER_SUPABASE_URL / PEER_SUPABASE_SERVICE_ROLE_KEY) no configurado en .env.'
    );
  }

  const localCtx: EnvContext = {
    label: localBucket,
    url: localUrl,
    host: localHost,
    bucket: localBucket,
    client: localClient,
  };

  const peerCtx: EnvContext = {
    label: peerCfg.bucket,
    url: peerCfg.url,
    host: peerCfg.host,
    bucket: peerCfg.bucket,
    client: peerClient,
  };

  const source = req.direction === 'dev-to-prod' ? localCtx : peerCtx;
  const target = req.direction === 'dev-to-prod' ? peerCtx : localCtx;

  const validGroups = req.groups.filter((g) => ALL_REPLICATION_GROUPS.includes(g));
  if (validGroups.length === 0) {
    throw new Error('Selecciona al menos un Replication Group válido.');
  }
  const groupSet = new Set<ReplicationGroup>(validGroups);

  // 1. Resolver tenants seleccionados desde source
  let tenantsQuery = source.client.from('tenants').select('*').order('slug', { ascending: true });
  if (req.tenantSlugs !== 'all') {
    const cleanSlugs = req.tenantSlugs.map((s) => s.trim()).filter(Boolean);
    if (cleanSlugs.length === 0) {
      throw new Error('Selecciona al menos un tenant o "all".');
    }
    tenantsQuery = tenantsQuery.in('slug', cleanSlugs);
  }

  const { data: sourceTenantsRaw, error: tenantsErr } = await tenantsQuery;
  if (tenantsErr) {
    throw new Error(`Error leyendo tenants desde origen (${source.host}): ${tenantsErr.message}`);
  }

  const sourceTenants = (sourceTenantsRaw || []) as Array<Record<string, unknown> & { id: string; slug: string }>;
  if (sourceTenants.length === 0) {
    throw new Error('No se encontraron tenants coincidentes en el entorno origen.');
  }

  const tenantIds = sourceTenants.map((t) => t.id);
  const tenantSlugs = sourceTenants.map((t) => t.slug);

  const tableReports: TableReplicationReport[] = [];
  const errors: string[] = [];
  const storageReport: StorageReplicationReport = {
    sourceFiles: 0,
    copiedFiles: 0,
    failedFiles: 0,
    errors: [],
  };

  // Helper para garantizar que los tenants existan en target cuando no se seleccionó 'preferences'
  async function ensureTenantsExistInTarget() {
    if (req.dryRun) return;
    const { data: existing } = await target.client
      .from('tenants')
      .select('id')
      .in('id', tenantIds);
    const existingIds = new Set((existing || []).map((r) => String(r.id)));
    const missingTenants = sourceTenants.filter((t) => !existingIds.has(t.id));
    if (missingTenants.length > 0) {
      const res = await upsertInChunks(target.client, 'tenants', missingTenants, 'id');
      if (res.error) {
        errors.push(`tenants (FK prerequisite): ${res.error}`);
      }
    }
  }

  // Helper estándar para replicar una tabla filtrada por tenant_id
  async function replicateTable(opts: {
    group: ReplicationGroup;
    table: string;
    onConflict: string;
    omitCols?: string[];
    transformRows?: (rows: Record<string, unknown>[]) => Promise<Record<string, unknown>[]> | Record<string, unknown>[];
  }) {
    const { data, error } = await source.client
      .from(opts.table)
      .select('*')
      .in('tenant_id', tenantIds);

    if (error) {
      const msg = `${opts.table}: ${error.message}`;
      errors.push(msg);
      tableReports.push({
        table: opts.table,
        group: opts.group,
        sourceCount: 0,
        syncedCount: 0,
        skippedCount: 0,
        error: error.message,
      });
      return;
    }

    const rawRows = (data || []) as Record<string, unknown>[];
    const sourceCount = rawRows.length;
    let prepared = stripColumns(rawRows, opts.omitCols || []);
    prepared = rewriteStorageUrls(prepared, source, target);

    if (opts.transformRows) {
      prepared = await opts.transformRows(prepared);
    }

    const skippedCount = Math.max(0, sourceCount - prepared.length);

    if (req.dryRun) {
      tableReports.push({
        table: opts.table,
        group: opts.group,
        sourceCount,
        syncedCount: prepared.length,
        skippedCount,
      });
      return;
    }

    const res = await upsertInChunks(target.client, opts.table, prepared, opts.onConflict);
    if (res.error) {
      errors.push(`${opts.table}: ${res.error}`);
    }
    tableReports.push({
      table: opts.table,
      group: opts.group,
      sourceCount,
      syncedCount: res.synced,
      skippedCount,
      error: res.error,
    });
  }

  // ==========================================================================
  // GRUPO 1: preferences (tenants + tenant_settings)
  // ==========================================================================
  if (groupSet.has('preferences')) {
    const tenantsRewritten = rewriteStorageUrls(sourceTenants, source, target);
    if (req.dryRun) {
      tableReports.push({
        table: 'tenants',
        group: 'preferences',
        sourceCount: tenantsRewritten.length,
        syncedCount: tenantsRewritten.length,
        skippedCount: 0,
      });
    } else {
      const res = await upsertInChunks(target.client, 'tenants', tenantsRewritten, 'id');
      if (res.error) errors.push(`tenants: ${res.error}`);
      tableReports.push({
        table: 'tenants',
        group: 'preferences',
        sourceCount: tenantsRewritten.length,
        syncedCount: res.synced,
        skippedCount: 0,
        error: res.error,
      });
    }

    await replicateTable({
      group: 'preferences',
      table: 'tenant_settings',
      onConflict: 'id',
    });
  } else {
    await ensureTenantsExistInTarget();
  }

  // ==========================================================================
  // GRUPO 2: catalog (categories -> products [masters antes de variations] -> product_categories -> product_media)
  // ==========================================================================
  if (groupSet.has('catalog')) {
    // 2a. categories (padres primero por self-FK parent_id)
    await replicateTable({
      group: 'catalog',
      table: 'categories',
      onConflict: 'id',
      transformRows: (rows) => {
        const roots = rows.filter((r) => !r.parent_id);
        const children = rows.filter((r) => Boolean(r.parent_id));
        return [...roots, ...children];
      },
    });

    // 2b. products (standard y master primero, luego variations por self-FK master_product_id; omitir search_vector generado)
    await replicateTable({
      group: 'catalog',
      table: 'products',
      onConflict: 'id',
      omitCols: ['search_vector'],
      transformRows: (rows) => {
        const bases = rows.filter((r) => !r.master_product_id);
        const variations = rows.filter((r) => Boolean(r.master_product_id));
        return [...bases, ...variations];
      },
    });

    // 2c. product_categories
    await replicateTable({
      group: 'catalog',
      table: 'product_categories',
      onConflict: 'tenant_id,product_id,category_id',
    });

    // 2d. product_media
    await replicateTable({
      group: 'catalog',
      table: 'product_media',
      onConflict: 'id',
    });
  }

  // ==========================================================================
  // GRUPO 3: inventory_prices (inventory_records, pricebooks, pricebook_entries)
  // ==========================================================================
  if (groupSet.has('inventory_prices')) {
    // Si no replicamos catalog en esta misma corrida, filtramos por los product_id que ya existen en target
    // para evitar fallos FK si un producto solo existe en origen.
    let existingTargetProductIds: Set<string> | null = null;
    if (!groupSet.has('catalog')) {
      const { data: targetProds } = await target.client
        .from('products')
        .select('id')
        .in('tenant_id', tenantIds);
      existingTargetProductIds = new Set((targetProds || []).map((p) => String(p.id)));
    }

    // 3a. inventory_records (omitir columna generada `ats`)
    await replicateTable({
      group: 'inventory_prices',
      table: 'inventory_records',
      onConflict: 'id',
      omitCols: ['ats'],
      transformRows: (rows) =>
        existingTargetProductIds
          ? rows.filter((r) => existingTargetProductIds!.has(String(r.product_id)))
          : rows,
    });

    // 3b. pricebooks
    await replicateTable({
      group: 'inventory_prices',
      table: 'pricebooks',
      onConflict: 'id',
    });

    // 3c. pricebook_entries
    await replicateTable({
      group: 'inventory_prices',
      table: 'pricebook_entries',
      onConflict: 'id',
      transformRows: (rows) =>
        existingTargetProductIds
          ? rows.filter((r) => existingTargetProductIds!.has(String(r.product_id)))
          : rows,
    });
  }

  // ==========================================================================
  // GRUPO 4: cms (banners, content_assets, system_object_types)
  // ==========================================================================
  if (groupSet.has('cms')) {
    await replicateTable({
      group: 'cms',
      table: 'banners',
      onConflict: 'id',
    });

    await replicateTable({
      group: 'cms',
      table: 'content_assets',
      onConflict: 'tenant_id,id',
    });

    await replicateTable({
      group: 'cms',
      table: 'system_object_types',
      onConflict: 'tenant_id,object_type',
    });
  }

  // ==========================================================================
  // GRUPO 5: promotions (campaigns -> promotions -> coupons)
  // ==========================================================================
  if (groupSet.has('promotions')) {
    await replicateTable({
      group: 'promotions',
      table: 'campaigns',
      onConflict: 'id',
    });

    await replicateTable({
      group: 'promotions',
      table: 'promotions',
      onConflict: 'id',
    });

    await replicateTable({
      group: 'promotions',
      table: 'coupons',
      onConflict: 'id',
    });
  }

  // ==========================================================================
  // GRUPO 6: media (media_assets + copia real de archivos en Supabase Storage)
  // ==========================================================================
  if (groupSet.has('media')) {
    await replicateTable({
      group: 'media',
      table: 'media_assets',
      onConflict: 'tenant_id,storage_path',
    });

    const allSourceFiles: Array<{ path: string; mimeType?: string }> = [];
    for (const slug of tenantSlugs) {
      const files = await listStorageFilesRecursive(source.client, source.bucket, slug);
      allSourceFiles.push(...files);
    }

    storageReport.sourceFiles = allSourceFiles.length;

    if (!req.dryRun) {
      for (const file of allSourceFiles) {
        try {
          const { data: blob, error: dlErr } = await source.client.storage
            .from(source.bucket)
            .download(file.path);

          if (dlErr || !blob) {
            storageReport.failedFiles += 1;
            storageReport.errors.push(`download ${file.path}: ${dlErr?.message || 'vacío'}`);
            continue;
          }

          const buffer = Buffer.from(await blob.arrayBuffer());
          const contentType = file.mimeType || blob.type || 'application/octet-stream';

          const { error: upErr } = await target.client.storage
            .from(target.bucket)
            .upload(file.path, buffer, {
              upsert: true,
              contentType,
              cacheControl: '31536000',
            });

          if (upErr) {
            storageReport.failedFiles += 1;
            storageReport.errors.push(`upload ${file.path}: ${upErr.message}`);
          } else {
            storageReport.copiedFiles += 1;
          }
        } catch (err) {
          storageReport.failedFiles += 1;
          storageReport.errors.push(
            `${file.path}: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }
    } else {
      storageReport.copiedFiles = allSourceFiles.length;
    }

    if (storageReport.errors.length > 0) {
      errors.push(...storageReport.errors);
    }
  }

  const totalRecords = tableReports.reduce((acc, t) => acc + t.syncedCount, 0);
  const durationMs = Date.now() - startedAt;
  const ok = errors.length === 0;
  const executedAt = new Date().toISOString();
  const jobId = `REPL-${Date.now().toString(36).toUpperCase()}`;

  // Auditoría en import_export_jobs + system_logs cuando dryRun === false
  if (!req.dryRun) {
    const primaryTenantId = tenantIds[0];
    const summaryText = `${req.direction} | Tenants: ${tenantSlugs.join(', ')} | Registros: ${totalRecords} | Storage: ${storageReport.copiedFiles}/${storageReport.sourceFiles} | ${durationMs}ms`;

    if (primaryTenantId) {
      try {
        await localClient.from('import_export_jobs').insert({
          id: jobId,
          tenant_id: primaryTenantId,
          process: req.direction === 'dev-to-prod' ? 'export' : 'import',
          entity: 'replication',
          format: 'json',
          filename: `replication:${req.direction}:${validGroups.join(',')}`,
          mode: req.direction,
          result_summary: summaryText,
          status: ok ? 'completed' : 'failed',
        });
      } catch (err) {
        console.error('[Replication] Error registrando en import_export_jobs:', err);
      }
    }

    await logSystemEvent({
      tenantId: primaryTenantId ?? null,
      level: ok ? 'info' : 'error',
      source: 'replication',
      message: `Data Replication ${req.direction} ${ok ? 'completada' : 'con errores'}`,
      context: {
        jobId,
        direction: req.direction,
        tenants: tenantSlugs,
        groups: validGroups,
        totalRecords,
        storage: {
          sourceFiles: storageReport.sourceFiles,
          copiedFiles: storageReport.copiedFiles,
          failedFiles: storageReport.failedFiles,
        },
        durationMs,
        errors,
      },
    });
  }

  return {
    ok,
    dryRun: req.dryRun,
    direction: req.direction,
    sourceHost: source.host,
    sourceBucket: source.bucket,
    targetHost: target.host,
    targetBucket: target.bucket,
    tenants: tenantSlugs,
    groups: validGroups,
    tables: tableReports,
    storage: storageReport,
    totalRecords,
    errors,
    durationMs,
    jobId: req.dryRun ? undefined : jobId,
    executedAt,
  };
}

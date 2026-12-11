import { useCallback, useEffect, useState } from 'react';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

type ReplicationDirection = 'dev-to-prod' | 'prod-to-dev';
type ReplicationGroup =
  | 'preferences'
  | 'catalog'
  | 'inventory_prices'
  | 'cms'
  | 'promotions'
  | 'media';

interface TenantSummary {
  id: string;
  slug: string;
  name: string;
}

interface ReplicationHistoryEntry {
  id: string;
  tenantId: string;
  direction: string;
  groups: string;
  summary: string;
  status: 'completed' | 'failed';
  createdAt: string;
}

interface ReplicationEnvStatus {
  enabled: boolean;
  disabledReason?: string;
  appEnv: string;
  local: {
    label: string;
    host: string | null;
    bucket: string;
    connected: boolean;
    error?: string;
    tenants: TenantSummary[];
  };
  peer: {
    label: string;
    host: string | null;
    bucket: string;
    configured: boolean;
    connected: boolean;
    error?: string;
    tenants: TenantSummary[];
  };
  history: ReplicationHistoryEntry[];
}

interface TableReplicationReport {
  table: string;
  group: ReplicationGroup;
  sourceCount: number;
  syncedCount: number;
  skippedCount: number;
  error?: string;
}

interface ReplicationRunReport {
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
  storage: {
    sourceFiles: number;
    copiedFiles: number;
    failedFiles: number;
    errors: string[];
  };
  totalRecords: number;
  errors: string[];
  durationMs: number;
  jobId?: string;
  executedAt: string;
}

const REPLICATION_GROUP_OPTIONS: Array<{
  id: ReplicationGroup;
  label: string;
  description: string;
  tables: string;
}> = [
  {
    id: 'preferences',
    label: 'Site Preferences',
    description: 'Configuración de tienda, branding, WhatsApp, horarios, pagos y envío.',
    tables: 'tenants, tenant_settings',
  },
  {
    id: 'catalog',
    label: 'Catalog',
    description: 'Categorías, productos (standard/master/variation) y galería multimedia.',
    tables: 'categories, products, product_categories, product_media',
  },
  {
    id: 'inventory_prices',
    label: 'Inventory & Prices',
    description: 'Existencias ATS, inventario perpetuo, pricebooks y precios list/sale.',
    tables: 'inventory_records, pricebooks, pricebook_entries',
  },
  {
    id: 'cms',
    label: 'CMS & Banners',
    description: 'Banners promocionales, Content Assets / Slots y System Object Types.',
    tables: 'banners, content_assets, system_object_types',
  },
  {
    id: 'promotions',
    label: 'Promotions',
    description: 'Campañas vigentes, reglas de promoción y cupones de descuento.',
    tables: 'campaigns, promotions, coupons',
  },
  {
    id: 'media',
    label: 'Media & Storage',
    description: 'Registro media_assets y copia real de archivos entre buckets Storage.',
    tables: 'media_assets + Supabase Storage',
  },
];

const GROUP_LABELS: Record<ReplicationGroup, string> = {
  preferences: 'Site Preferences',
  catalog: 'Catalog',
  inventory_prices: 'Inventory & Prices',
  cms: 'CMS & Banners',
  promotions: 'Promotions',
  media: 'Media & Storage',
};

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('es-MX', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

export function AdminDataReplicationPage() {
  const { tenantSlug } = useAdminTenant();

  const [status, setStatus] = useState<ReplicationEnvStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [direction, setDirection] = useState<ReplicationDirection>('dev-to-prod');
  const [tenantScope, setTenantScope] = useState<'all' | 'selected'>('all');
  const [selectedTenants, setSelectedTenants] = useState<string[]>([]);
  const [selectedGroups, setSelectedGroups] = useState<ReplicationGroup[]>([
    'preferences',
    'catalog',
    'inventory_prices',
    'cms',
    'promotions',
    'media',
  ]);

  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [report, setReport] = useState<ReplicationRunReport | null>(null);

  // Modal de confirmación para Promote a Prod
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const fetchStatus = useCallback(
    async (signal?: AbortSignal) => {
      setLoadingStatus(true);
      setStatusError(null);
      try {
        const res = await apiFetch<ReplicationEnvStatus>('/admin/replication/status', {
          headers: { 'x-tenant-slug': tenantSlug },
          signal,
        });
        setStatus(res);
      } catch (err: unknown) {
        if (isAbortError(err)) return;
        setStatusError(
          err instanceof Error ? err.message : 'No se pudo consultar el estado de replicación'
        );
      } finally {
        setLoadingStatus(false);
      }
    },
    [tenantSlug]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchStatus(controller.signal);
    return () => controller.abort();
  }, [fetchStatus]);

  const sourceTenants =
    direction === 'dev-to-prod' ? status?.local.tenants ?? [] : status?.peer.tenants ?? [];

  const toggleGroup = (group: ReplicationGroup) => {
    setSelectedGroups((prev) =>
      prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]
    );
  };

  const toggleTenant = (slug: string) => {
    setSelectedTenants((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  };

  const canRun =
    Boolean(status?.enabled && status.local.connected && status.peer.connected) &&
    selectedGroups.length > 0 &&
    (tenantScope === 'all' || selectedTenants.length > 0) &&
    !running;

  const executeReplication = async (dryRun: boolean) => {
    setRunning(true);
    setRunError(null);
    try {
      const res = await apiFetch<ReplicationRunReport>('/admin/replication/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-tenant-slug': tenantSlug,
        },
        body: JSON.stringify({
          direction,
          tenantSlugs: tenantScope === 'all' ? 'all' : selectedTenants,
          groups: selectedGroups,
          dryRun,
        }),
      });
      setReport(res);
      if (!dryRun) {
        fetchStatus();
      }
    } catch (err: unknown) {
      setRunError(err instanceof Error ? err.message : 'Error ejecutando replicación');
    } finally {
      setRunning(false);
    }
  };

  const handleTriggerRun = () => {
    if (direction === 'dev-to-prod') {
      setConfirmText('');
      setConfirmModalOpen(true);
    } else {
      executeReplication(false);
    }
  };

  const handleConfirmProd = async () => {
    if (confirmText.trim() !== 'REPLICATE-PROD') return;
    setConfirmModalOpen(false);
    await executeReplication(false);
  };

  if (loadingStatus && !status) {
    return (
      <section className="space-y-4">
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          Data Replication
        </h1>
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-500 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-400">
          Verificando estado de entornos Supabase...
        </div>
      </section>
    );
  }

  if (status && !status.enabled) {
    return (
      <section className="space-y-4">
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          Data Replication
        </h1>
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-semibold">Módulo deshabilitado por seguridad</p>
          <p className="mt-1">
            {status.disabledReason ||
              'Data Replication solo está disponible en entornos de desarrollo con REPLICATION_ENABLED=true.'}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
            Data Replication
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Sincronización bidireccional de configuración, catálogo, precios, CMS y Storage entre
            entornos Supabase.
          </p>
        </div>
        <button
          type="button"
          onClick={() => fetchStatus()}
          disabled={loadingStatus}
          className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50 disabled:opacity-50 dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-white/10"
        >
          {loadingStatus ? 'Verificando...' : 'Verificar conexiones'}
        </button>
      </div>

      {statusError && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
        >
          {statusError}
        </div>
      )}

      {/* Estado de ambos entornos */}
      {status && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Entorno Local (Dev) */}
          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                  Entorno Local (Dev)
                </span>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                  {status.local.bucket}
                </h2>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  status.local.connected
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    status.local.connected ? 'bg-emerald-500' : 'bg-red-500'
                  }`}
                />
                {status.local.connected ? 'Conectado' : 'Sin conexión'}
              </span>
            </div>
            <p className="mt-2 font-mono text-xs text-neutral-600 dark:text-neutral-400">
              Host: {status.local.host || 'No configurado'}
            </p>
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              Tenants detectados: {status.local.tenants.length}
            </p>
            {status.local.error && (
              <p className="mt-2 text-xs text-red-600 dark:text-red-400">{status.local.error}</p>
            )}
          </div>

          {/* Entorno Remoto (Prod) */}
          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                  Entorno Remoto (Peer / Prod)
                </span>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                  {status.peer.bucket}
                </h2>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  status.peer.connected
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : status.peer.configured
                      ? 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    status.peer.connected
                      ? 'bg-emerald-500'
                      : status.peer.configured
                        ? 'bg-red-500'
                        : 'bg-amber-500'
                  }`}
                />
                {status.peer.connected
                  ? 'Conectado'
                  : status.peer.configured
                    ? 'Error de conexión'
                    : 'No configurado'}
              </span>
            </div>
            <p className="mt-2 font-mono text-xs text-neutral-600 dark:text-neutral-400">
              Host: {status.peer.host || 'Configura PEER_SUPABASE_URL en .env'}
            </p>
            <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              Tenants detectados: {status.peer.tenants.length}
            </p>
            {status.peer.error && (
              <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">{status.peer.error}</p>
            )}
          </div>
        </div>
      )}

      {/* Panel de configuración de replicación */}
      <div className="space-y-6 rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
        {/* 1. Dirección */}
        <div>
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            1. Dirección de Replicación
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                setDirection('dev-to-prod');
                setReport(null);
              }}
              className={`rounded-xl border p-4 text-left transition ${
                direction === 'dev-to-prod'
                  ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600 dark:border-blue-400 dark:bg-blue-500/10 dark:ring-blue-400'
                  : 'border-neutral-200 hover:border-neutral-300 dark:border-white/10 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                  Promote (Dev → Prod)
                </span>
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                  Requiere confirmación
                </span>
              </div>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                Publica cambios desde <strong className="font-mono">{status?.local.bucket}</strong>{' '}
                hacia <strong className="font-mono">{status?.peer.bucket}</strong>.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setDirection('prod-to-dev');
                setReport(null);
              }}
              className={`rounded-xl border p-4 text-left transition ${
                direction === 'prod-to-dev'
                  ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600 dark:border-blue-400 dark:bg-blue-500/10 dark:ring-blue-400'
                  : 'border-neutral-200 hover:border-neutral-300 dark:border-white/10 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                  Refresh (Prod → Dev)
                </span>
                <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                  Bajada segura
                </span>
              </div>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                Actualiza tu entorno local{' '}
                <strong className="font-mono">{status?.local.bucket}</strong> con datos de{' '}
                <strong className="font-mono">{status?.peer.bucket}</strong>.
              </p>
            </button>
          </div>
        </div>

        {/* 2. Tenants */}
        <div>
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            2. Alcance de Tenants
          </h3>
          <div className="mt-2.5 flex flex-wrap items-center gap-4 text-sm">
            <label className="inline-flex cursor-pointer items-center gap-2 text-neutral-800 dark:text-neutral-200">
              <input
                type="radio"
                name="tenantScope"
                checked={tenantScope === 'all'}
                onChange={() => setTenantScope('all')}
                className="accent-blue-600"
              />
              <span>Todos los tenants ({sourceTenants.length})</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-neutral-800 dark:text-neutral-200">
              <input
                type="radio"
                name="tenantScope"
                checked={tenantScope === 'selected'}
                onChange={() => setTenantScope('selected')}
                className="accent-blue-600"
              />
              <span>Seleccionar específicos</span>
            </label>
          </div>

          {tenantScope === 'selected' && (
            <div className="mt-3 flex flex-wrap gap-2">
              {sourceTenants.length === 0 ? (
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  No hay tenants disponibles en el entorno origen.
                </span>
              ) : (
                sourceTenants.map((t) => {
                  const checked = selectedTenants.includes(t.slug);
                  return (
                    <button
                      key={t.slug}
                      type="button"
                      onClick={() => toggleTenant(t.slug)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        checked
                          ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                          : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200'
                      }`}
                    >
                      {t.name} ({t.slug})
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* 3. Replication Groups */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              3. Replication Groups
            </h3>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setSelectedGroups(REPLICATION_GROUP_OPTIONS.map((g) => g.id))}
                className="font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Seleccionar todos
              </button>
              <button
                type="button"
                onClick={() => setSelectedGroups([])}
                className="font-medium text-neutral-500 hover:underline dark:text-neutral-400"
              >
                Limpiar
              </button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {REPLICATION_GROUP_OPTIONS.map((grp) => {
              const checked = selectedGroups.includes(grp.id);
              return (
                <label
                  key={grp.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                    checked
                      ? 'border-blue-500/60 bg-blue-50/50 dark:border-blue-400/50 dark:bg-blue-500/10'
                      : 'border-neutral-200 hover:border-neutral-300 dark:border-white/10 dark:hover:border-white/20'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleGroup(grp.id)}
                    className="mt-0.5 h-4 w-4 accent-blue-600"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      {grp.label}
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                      {grp.description}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-neutral-500 dark:text-neutral-500">
                      {grp.tables}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* Candado de tablas excluidas */}
        <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-600 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
          <strong className="text-neutral-800 dark:text-neutral-200">
            Tablas excluidas permanentemente:
          </strong>{' '}
          <span className="font-mono">
            orders, order_items, customers, customer_addresses, customer_groups,
            customer_group_members, feedback_tickets, ticket_comments, system_logs
          </span>
          . Nunca se sobrescriben en ninguna dirección.
        </div>

        {runError && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
          >
            {runError}
          </div>
        )}

        {/* Botones de acción */}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-neutral-200 pt-4 dark:border-white/10">
          <button
            type="button"
            disabled={!canRun}
            onClick={() => executeReplication(true)}
            className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-800 transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-white/10"
          >
            {running ? 'Procesando...' : 'Dry Run (Simular)'}
          </button>
          <button
            type="button"
            disabled={!canRun}
            onClick={handleTriggerRun}
            className={`rounded-lg px-4 py-2 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
              direction === 'dev-to-prod'
                ? 'bg-amber-600 hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500'
                : 'bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500'
            }`}
          >
            {running ? 'Ejecutando...' : 'Ejecutar Replicación'}
          </button>
        </div>
      </div>

      {/* Reporte de Dry Run / Ejecución */}
      {report && (
        <div className="space-y-4 rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    report.dryRun
                      ? 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300'
                      : report.ok
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300'
                  }`}
                >
                  {report.dryRun
                    ? 'Simulación (Dry Run — sin escritura)'
                    : report.ok
                      ? 'Replicación completada'
                      : 'Completada con errores'}
                </span>
                {report.jobId && (
                  <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                    {report.jobId}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                <span className="font-mono">{report.sourceBucket}</span> →{' '}
                <span className="font-mono">{report.targetBucket}</span> · Tenants:{' '}
                <strong>{report.tenants.join(', ')}</strong> · {report.durationMs} ms
              </p>
            </div>
            <div className="text-right text-xs text-neutral-600 dark:text-neutral-400">
              <div>
                Registros: <strong className="text-neutral-900 dark:text-neutral-100">{report.totalRecords}</strong>
              </div>
              <div>
                Storage:{' '}
                <strong className="text-neutral-900 dark:text-neutral-100">
                  {report.storage.copiedFiles}/{report.storage.sourceFiles} archivos
                </strong>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 text-neutral-600 dark:bg-neutral-800/80 dark:text-neutral-300">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Tabla</th>
                  <th className="px-3.5 py-2.5 font-semibold">Grupo</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">Origen</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">
                    {report.dryRun ? 'A sincronizar' : 'Sincronizados'}
                  </th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">Omitidos</th>
                  <th className="px-3.5 py-2.5 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
                {report.tables.map((row) => (
                  <tr key={`${row.group}-${row.table}`}>
                    <td className="px-3.5 py-2 font-mono text-neutral-900 dark:text-neutral-100">
                      {row.table}
                    </td>
                    <td className="px-3.5 py-2 text-neutral-600 dark:text-neutral-400">
                      {GROUP_LABELS[row.group]}
                    </td>
                    <td className="px-3.5 py-2 text-right text-neutral-700 dark:text-neutral-300">
                      {row.sourceCount}
                    </td>
                    <td className="px-3.5 py-2 text-right font-semibold text-neutral-900 dark:text-neutral-100">
                      {row.syncedCount}
                    </td>
                    <td className="px-3.5 py-2 text-right text-neutral-500 dark:text-neutral-400">
                      {row.skippedCount}
                    </td>
                    <td className="px-3.5 py-2">
                      {row.error ? (
                        <span className="text-red-600 dark:text-red-400">{row.error}</span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400">OK</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {report.errors.length > 0 && (
            <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200">
              <p className="font-semibold">Errores detectados ({report.errors.length}):</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {report.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Historial de ejecuciones recientes */}
      <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
        <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          Historial reciente de replicaciones
        </h3>
        {!status || status.history.length === 0 ? (
          <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
            Aún no hay ejecuciones registradas en este entorno.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-lg border border-neutral-200 dark:border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 text-neutral-600 dark:bg-neutral-800/80 dark:text-neutral-300">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Fecha</th>
                  <th className="px-3.5 py-2.5 font-semibold">Dirección</th>
                  <th className="px-3.5 py-2.5 font-semibold">Grupos</th>
                  <th className="px-3.5 py-2.5 font-semibold">Resumen</th>
                  <th className="px-3.5 py-2.5 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
                {status.history.map((item) => (
                  <tr key={item.id}>
                    <td className="px-3.5 py-2 whitespace-nowrap text-neutral-600 dark:text-neutral-400">
                      {formatDate(item.createdAt)}
                    </td>
                    <td className="px-3.5 py-2 font-mono font-semibold text-neutral-900 dark:text-neutral-100">
                      {item.direction}
                    </td>
                    <td className="px-3.5 py-2 text-neutral-600 dark:text-neutral-400">
                      {item.groups || '—'}
                    </td>
                    <td className="px-3.5 py-2 text-neutral-700 dark:text-neutral-300">
                      {item.summary}
                    </td>
                    <td className="px-3.5 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          item.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300'
                        }`}
                      >
                        {item.status === 'completed' ? 'Completado' : 'Fallido'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de confirmación para Promote a Prod */}
      {confirmModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-prod-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-neutral-900">
            <h2
              id="confirm-prod-title"
              className="text-lg font-bold text-neutral-900 dark:text-neutral-100"
            >
              Confirmar Promote hacia Producción
            </h2>
            <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
              Estás a punto de sobrescribir datos en{' '}
              <strong className="font-mono text-amber-700 dark:text-amber-400">
                {status?.peer.bucket}
              </strong>{' '}
              ({status?.peer.host}) para{' '}
              <strong>
                {tenantScope === 'all' ? 'todos los tenants' : selectedTenants.join(', ')}
              </strong>
              .
            </p>
            <p className="mt-3 text-xs text-neutral-600 dark:text-neutral-400">
              Escribe <strong className="font-mono text-neutral-900 dark:text-neutral-100">REPLICATE-PROD</strong>{' '}
              para confirmar:
            </p>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="REPLICATE-PROD"
              autoFocus
              className="mt-2 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 font-mono text-sm text-neutral-900 focus:border-amber-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
            />
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="rounded-lg border border-neutral-300 px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={confirmText.trim() !== 'REPLICATE-PROD'}
                onClick={handleConfirmProd}
                className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Confirmar y Replicar a Prod
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default AdminDataReplicationPage;

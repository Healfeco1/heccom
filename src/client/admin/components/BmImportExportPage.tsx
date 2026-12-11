import { useCallback, useEffect, useState } from 'react';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

export type ImportExportEntityKey =
  | 'products'
  | 'categories'
  | 'customers'
  | 'customer_groups'
  | 'coupons'
  | 'content_assets'
  | 'orders'
  | 'system_objects';

export interface ImportExportEntityCardConfig {
  entity: ImportExportEntityKey;
  title: string;
  description: string;
  keyLabel: string;
  allowImport: boolean;
  supportsCsv: boolean;
}

interface ValidationReport {
  valid: boolean;
  entity: ImportExportEntityKey;
  fatalError?: string;
  summary: {
    totalRows: number;
    toCreate: number;
    toUpdate: number;
    unchanged: number;
    errorsCount: number;
  };
  rowErrors: Array<{ index: number; identifier: string; field: string; message: string }>;
}

interface JobEntry {
  id: string;
  process: 'export' | 'import';
  entity: ImportExportEntityKey;
  format: 'json' | 'csv';
  filename: string;
  mode?: string;
  resultSummary: string;
  status: 'completed' | 'failed';
  createdAt: string;
}

interface BmImportExportPageProps {
  title: string;
  description: string;
  entities: ImportExportEntityCardConfig[];
}

export function BmImportExportPage({ title, description, entities }: BmImportExportPageProps) {
  const { tenantSlug } = useAdminTenant();

  const [jobs, setJobs] = useState<JobEntry[]>([]);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Modal de importación 2 pasos
  const [modalEntity, setModalEntity] = useState<ImportExportEntityCardConfig | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'create_only' | 'update_only'>('merge');
  const [fileName, setFileName] = useState('');
  const [fileFormat, setFileFormat] = useState<'json' | 'csv'>('json');
  const [fileContent, setFileContent] = useState('');
  const [validating, setValidating] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [dryRun, setDryRun] = useState<ValidationReport | null>(null);

  const entityFilterCsv = entities.map((e) => e.entity).join(',');

  const loadJobs = useCallback(
    (signal?: AbortSignal) => {
      setJobsLoading(true);
      apiFetch<{ jobs: JobEntry[] }>('/admin/import-export/jobs', {
        params: { entity: entityFilterCsv },
        headers: { 'x-tenant-slug': tenantSlug },
        signal,
      })
        .then((res) => {
          setJobs(res.jobs ?? []);
          setJobsLoading(false);
        })
        .catch((err) => {
          if (isAbortError(err)) return;
          setJobsLoading(false);
        });
    },
    [entityFilterCsv, tenantSlug]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadJobs(controller.signal);
    return () => controller.abort();
  }, [loadJobs]);

  const triggerDownload = async (
    entity: ImportExportEntityKey,
    kind: 'export' | 'template',
    format: 'json' | 'csv'
  ) => {
    setError(null);
    setToast(null);
    try {
      const apiBase = import.meta.env.VITE_API_BASE_URL || '/api';
      const url = `${apiBase}/admin/import-export/${entity}/${kind}?format=${format}`;
      const res = await fetch(url, {
        headers: { 'x-tenant-slug': tenantSlug },
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(errJson?.error?.message || `Error HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const disp = res.headers.get('content-disposition') ?? '';
      const match = disp.match(/filename="([^"]+)"/);
      const name = match?.[1] || `${kind}-${entity}.${format}`;

      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);

      if (kind === 'export') {
        setToast(`Archivo exportado: ${name}`);
        loadJobs();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo descargar el archivo');
    }
  };

  const openImportModal = (cfg: ImportExportEntityCardConfig) => {
    setModalEntity(cfg);
    setImportMode('merge');
    setFileName('');
    setFileFormat('json');
    setFileContent('');
    setDryRun(null);
    setError(null);
  };

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setFileFormat(file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'json');
    setDryRun(null);
    const reader = new FileReader();
    reader.onload = () => {
      setFileContent(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleValidate = async () => {
    if (!modalEntity || !fileContent) return;
    setValidating(true);
    setDryRun(null);
    try {
      const report = await apiFetch<ValidationReport>(
        `/admin/import-export/${modalEntity.entity}/validate`,
        {
          method: 'POST',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify({
            format: fileFormat,
            content: fileContent,
            mode: importMode,
          }),
        }
      );
      setDryRun(report);
    } catch (err) {
      setDryRun({
        valid: false,
        entity: modalEntity.entity,
        fatalError: err instanceof Error ? err.message : 'No se pudo validar el archivo',
        summary: { totalRows: 0, toCreate: 0, toUpdate: 0, unchanged: 0, errorsCount: 1 },
        rowErrors: [],
      });
    } finally {
      setValidating(false);
    }
  };

  const handleExecute = async () => {
    if (!modalEntity || !dryRun?.valid) return;
    setExecuting(true);
    setError(null);
    try {
      const res = await apiFetch<ValidationReport & { job: JobEntry }>(
        `/admin/import-export/${modalEntity.entity}/execute`,
        {
          method: 'POST',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify({
            format: fileFormat,
            content: fileContent,
            mode: importMode,
            filename: fileName || `import-${modalEntity.entity}.${fileFormat}`,
          }),
        }
      );
      setModalEntity(null);
      setToast(`Importación completada (${modalEntity.title}): ${res.job.resultSummary}`);
      loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'La importación falló');
    } finally {
      setExecuting(false);
    }
  };

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{title}</h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{description}</p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          ✓ {toast}
        </div>
      )}

      {/* Tarjetas por sub-entidad */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {entities.map((cfg) => (
          <div
            key={cfg.entity}
            className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                  {cfg.title}
                </h2>
                <span className="rounded-md bg-neutral-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                  llave: {cfg.keyLabel}
                </span>
              </div>
              <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                {cfg.description}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3.5 dark:border-white/10">
              <button
                type="button"
                onClick={() => void triggerDownload(cfg.entity, 'export', 'json')}
                className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
              >
                Exportar JSON
              </button>
              {cfg.supportsCsv && (
                <button
                  type="button"
                  onClick={() => void triggerDownload(cfg.entity, 'export', 'csv')}
                  className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
                >
                  Exportar CSV
                </button>
              )}
              <button
                type="button"
                onClick={() => void triggerDownload(cfg.entity, 'template', 'json')}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Descargar plantilla
              </button>

              {cfg.allowImport ? (
                <button
                  type="button"
                  onClick={() => openImportModal(cfg)}
                  className="ml-auto rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Importar
                </button>
              ) : (
                <span className="ml-auto rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] font-medium text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                  Solo exportación
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Sección Status (Historial de procesos) */}
      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-3.5 dark:border-white/10">
          <div>
            <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Status (Historial de procesos)
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Registro de importaciones y exportaciones recientes de este módulo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadJobs()}
            className="rounded-lg border border-neutral-300 px-3 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            Actualizar
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
              <tr>
                <th className="px-4 py-2.5">Proceso</th>
                <th className="px-3 py-2.5">Entidad</th>
                <th className="px-3 py-2.5">Archivo</th>
                <th className="px-3 py-2.5">Resultado</th>
                <th className="px-3 py-2.5">Estado</th>
                <th className="px-4 py-2.5 text-right">Fecha</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
              {jobsLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">
                    Cargando historial...
                  </td>
                </tr>
              ) : jobs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">
                    Aún no hay procesos registrados en este módulo.
                  </td>
                </tr>
              ) : (
                jobs.map((job) => (
                  <tr key={job.id}>
                    <td className="px-4 py-2.5 font-semibold uppercase text-neutral-800 dark:text-neutral-200">
                      {job.process === 'export' ? 'Exportación' : 'Importación'}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-neutral-600 dark:text-neutral-300">
                      {job.entity}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-neutral-700 dark:text-neutral-300">
                      {job.filename}
                    </td>
                    <td className="px-3 py-2.5 text-neutral-700 dark:text-neutral-300">
                      {job.resultSummary}
                    </td>
                    <td className="px-3 py-2.5">
                      {job.status === 'completed' ? (
                        <span className="inline-flex rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Completado
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                          Fallido
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right text-neutral-500 dark:text-neutral-400">
                      {new Date(job.createdAt).toLocaleString('es-MX', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de Importación Segura (2 pasos: Validar Dry-Run -> Confirmar) */}
      {modalEntity && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalEntity(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-white/10 dark:bg-neutral-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4 dark:border-white/10">
              <div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                  Importar {modalEntity.title}
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Entidad destino:{' '}
                  <code className="font-mono font-semibold">{modalEntity.entity}</code> · Validación
                  estricta antes de escribir cambios.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalEntity(null)}
                className="rounded-lg px-2 py-1 text-xs text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/10"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 p-5 text-xs">
              {/* Paso 1: Archivo + Modo */}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block font-semibold text-neutral-700 dark:text-neutral-300">
                  Archivo ({modalEntity.supportsCsv ? 'JSON o CSV' : 'JSON'})
                  <input
                    type="file"
                    accept={modalEntity.supportsCsv ? '.json,.csv,application/json,text/csv' : '.json,application/json'}
                    onChange={(e) => handleFileChange(e.target.files?.[0])}
                    className="mt-1.5 block w-full text-xs text-neutral-700 file:mr-3 file:rounded-lg file:border-0 file:bg-neutral-900 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white dark:text-neutral-300 dark:file:bg-white dark:file:text-neutral-900"
                  />
                </label>

                <label className="block font-semibold text-neutral-700 dark:text-neutral-300">
                  Modo de importación
                  <select
                    value={importMode}
                    onChange={(e) => {
                      setImportMode(e.target.value as 'merge' | 'create_only' | 'update_only');
                      setDryRun(null);
                    }}
                    className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                  >
                    <option value="merge">Merge / Upsert (crear y actualizar)</option>
                    <option value="create_only">Solo crear nuevos</option>
                    <option value="update_only">Solo actualizar existentes</option>
                  </select>
                </label>
              </div>

              <div>
                <button
                  type="button"
                  disabled={!fileContent || validating}
                  onClick={() => void handleValidate()}
                  className="rounded-lg bg-neutral-900 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-40 dark:bg-white dark:text-neutral-900"
                >
                  {validating ? 'Validando archivo...' : '1. Validar archivo (Dry-Run)'}
                </button>
              </div>

              {/* Paso 2: Reporte Dry-Run */}
              {dryRun && (
                <div className="space-y-3 border-t border-neutral-200 pt-4 dark:border-white/10">
                  {dryRun.valid ? (
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-500/30 dark:bg-emerald-950/30">
                      <p className="font-bold text-emerald-800 dark:text-emerald-200">
                        ✓ Archivo válido y listo para importar ({dryRun.summary.totalRows} registros)
                      </p>
                      <div className="mt-2 flex flex-wrap gap-3 text-emerald-700 dark:text-emerald-300">
                        <span>
                          A crear: <strong>{dryRun.summary.toCreate}</strong>
                        </span>
                        <span>
                          A actualizar: <strong>{dryRun.summary.toUpdate}</strong>
                        </span>
                        <span>
                          Omitidos: <strong>{dryRun.summary.unchanged}</strong>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 rounded-xl border border-rose-300 bg-rose-50 p-4 dark:border-rose-500/30 dark:bg-rose-950/40">
                      <p className="font-bold text-rose-800 dark:text-rose-200">
                        ✕ Importación bloqueada por validación
                      </p>
                      {dryRun.fatalError && (
                        <p className="text-rose-700 dark:text-rose-300">{dryRun.fatalError}</p>
                      )}
                      {dryRun.rowErrors.length > 0 && (
                        <ul className="max-h-40 space-y-1 overflow-y-auto pt-1 text-rose-700 dark:text-rose-300">
                          {dryRun.rowErrors.map((err, i) => (
                            <li key={i}>
                              Fila {err.index} ({err.identifier}) · <strong>{err.field}</strong>:{' '}
                              {err.message}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-neutral-200 px-5 py-3.5 dark:border-white/10">
              <button
                type="button"
                onClick={() => setModalEntity(null)}
                className="rounded-lg border border-neutral-300 px-4 py-1.5 text-xs font-semibold text-neutral-700 dark:border-white/15 dark:text-neutral-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!dryRun?.valid || executing}
                onClick={() => void handleExecute()}
                className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
              >
                {executing ? 'Importando...' : '2. Confirmar importación'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default BmImportExportPage;

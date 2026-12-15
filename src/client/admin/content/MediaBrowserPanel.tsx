import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { getDisImageUrl } from '@shared/helpers/disImageHelper';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';
import { optimizeImageForUpload } from '../helpers/imageOptimizer';

export interface MediaFolderItem {
  name: string;
  path: string;
  readOnly: boolean;
}

export interface MediaFileItem {
  name: string;
  path: string;
  publicUrl: string;
  size: number;
  updatedAt: string;
  kind: 'image' | 'video';
  readOnly: boolean;
}

interface MediaListResponse {
  currentFolder: string;
  readOnly: boolean;
  folders: MediaFolderItem[];
  files: MediaFileItem[];
}

interface MediaBrowserPanelProps {
  mode: 'standalone' | 'picker';
  onPickFile?: (file: MediaFileItem) => void;
  compact?: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MediaBrowserPanel({ mode, onPickFile, compact = false }: MediaBrowserPanelProps) {
  const { tenantSlug } = useAdminTenant();
  const [folder, setFolder] = useState('');
  const [readOnly, setReadOnly] = useState(false);
  const [folders, setFolders] = useState<MediaFolderItem[]>([]);
  const [files, setFiles] = useState<MediaFileItem[]>([]);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadFolder = useCallback(
    (targetFolder: string, signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      apiFetch<MediaListResponse>('/admin/media', {
        params: targetFolder ? { folder: targetFolder } : undefined,
        headers: { 'x-tenant-slug': tenantSlug },
        signal,
      })
        .then((res) => {
          setFolder(res.currentFolder);
          setReadOnly(res.readOnly);
          setFolders(res.folders ?? []);
          setFiles(res.files ?? []);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (isAbortError(err)) return;
          setError(err instanceof Error ? err.message : 'No se pudo cargar la biblioteca de medios');
          setLoading(false);
        });
    },
    [tenantSlug]
  );

  useEffect(() => {
    const controller = new AbortController();
    setFolder('');
    loadFolder('', controller.signal);
    return () => controller.abort();
  }, [tenantSlug, loadFolder]);

  const navigateToFolder = (nextFolder: string) => {
    setSearch('');
    loadFolder(nextFolder);
  };

  const handleCreateFolder = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    setError(null);
    try {
      await apiFetch('/admin/media/folders', {
        method: 'POST',
        headers: { 'x-tenant-slug': tenantSlug },
        body: JSON.stringify({ parentFolder: folder, name: trimmed }),
      });
      setNewFolderName('');
      setCreatingFolder(false);
      loadFolder(folder);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la carpeta');
    }
  };

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      const encoded = await Promise.all(
        arr.map(async (f) => {
          const optimized = await optimizeImageForUpload(f);
          return {
            name: optimized.name,
            contentBase64: optimized.contentBase64,
            ...(optimized.variants
              ? {
                  variants: optimized.variants.map((v) => ({
                    suffix: v.suffix,
                    contentBase64: v.contentBase64,
                  })),
                }
              : {}),
          };
        })
      );
      await apiFetch<{ uploaded: MediaFileItem[] }>('/admin/media/upload', {
        method: 'POST',
        headers: { 'x-tenant-slug': tenantSlug },
        body: JSON.stringify({ folder, files: encoded }),
      });
      loadFolder(folder);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron subir los archivos');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDelete = async (relPath: string, name: string) => {
    if (!window.confirm(`¿Eliminar "${name}"?`)) return;
    setError(null);
    try {
      await apiFetch('/admin/media', {
        method: 'DELETE',
        headers: { 'x-tenant-slug': tenantSlug },
        body: JSON.stringify({ path: relPath }),
      });
      loadFolder(folder);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el elemento');
    }
  };

  const handleCopyUrl = (publicUrl: string) => {
    navigator.clipboard?.writeText(publicUrl).catch(() => {});
    setCopiedUrl(publicUrl);
    window.setTimeout(() => setCopiedUrl(null), 1800);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (readOnly) return;
    if (e.dataTransfer.files?.length) {
      void handleUploadFiles(e.dataTransfer.files);
    }
  };

  const filteredFolders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? folders.filter((f) => f.name.toLowerCase().includes(q)) : folders;
  }, [folders, search]);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? files.filter((f) => f.name.toLowerCase().includes(q)) : files;
  }, [files, search]);

  const segments = folder ? folder.split('/') : [];

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!readOnly) setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
      className={`flex h-full flex-col rounded-xl border bg-white dark:bg-neutral-900 ${
        dragActive
          ? 'border-blue-500 ring-2 ring-blue-500/30'
          : 'border-neutral-200 dark:border-white/10'
      }`}
    >
      {/* Breadcrumb de carpetas */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 px-3 py-2 text-xs dark:border-white/10">
        <div className="flex flex-wrap items-center gap-1 text-neutral-600 dark:text-neutral-400">
          <button
            type="button"
            onClick={() => navigateToFolder('')}
            className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
          >
            Inicio
          </button>
          {segments.map((seg, i) => {
            const target = segments.slice(0, i + 1).join('/');
            const isLast = i === segments.length - 1;
            return (
              <span key={target} className="inline-flex items-center gap-1">
                <span>/</span>
                {isLast ? (
                  <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                    {seg}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigateToFolder(target)}
                    className="text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {seg}
                  </button>
                )}
              </span>
            );
          })}
          {readOnly && (
            <span className="ml-2 rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-white/10 dark:text-neutral-400">
              Solo lectura
            </span>
          )}
        </div>

        {mode === 'standalone' && (
          <div className="inline-flex rounded-md border border-neutral-200 p-0.5 dark:border-white/10">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                viewMode === 'grid'
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                viewMode === 'list'
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              Lista
            </button>
          </div>
        )}
      </div>

      {/* Barra de herramientas */}
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-200 px-3 py-2 dark:border-white/10">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar archivo o carpeta..."
          className="min-w-[140px] flex-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
        />

        {!readOnly && (
          <>
            <button
              type="button"
              onClick={() => setCreatingFolder((v) => !v)}
              className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
            >
              + Nueva carpeta
            </button>

            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {uploading ? 'Subiendo...' : mode === 'picker' ? 'Subir aquí' : 'Subir archivos'}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,.gif,.mp4"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void handleUploadFiles(e.target.files);
              }}
            />
          </>
        )}
      </div>

      {/* Input inline nueva carpeta */}
      {creatingFolder && !readOnly && (
        <div className="flex items-center gap-2 border-b border-neutral-200 bg-neutral-50 px-3 py-2 dark:border-white/10 dark:bg-neutral-800/50">
          <input
            type="text"
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleCreateFolder();
              }
            }}
            placeholder="Nombre de la carpeta (ej. sets)"
            className="flex-1 rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
          />
          <button
            type="button"
            onClick={() => void handleCreateFolder()}
            className="rounded-md bg-neutral-900 px-3 py-1 text-xs font-semibold text-white dark:bg-white dark:text-neutral-900"
          >
            Crear
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatingFolder(false);
              setNewFolderName('');
            }}
            className="text-xs text-neutral-500 hover:underline"
          >
            Cancelar
          </button>
        </div>
      )}

      {error && (
        <div className="border-b border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200">
          {error}
        </div>
      )}

      {/* Contenido */}
      <div className="flex-1 overflow-y-auto p-3">
        {loading ? (
          <p className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
            Cargando archivos...
          </p>
        ) : filteredFolders.length === 0 && filteredFiles.length === 0 ? (
          <div className="rounded-lg border border-dashed border-neutral-300 px-4 py-8 text-center text-xs text-neutral-500 dark:border-white/15 dark:text-neutral-400">
            Carpeta vacía. {!readOnly && 'Arrastra imágenes aquí o usa "Subir archivos".'}
          </div>
        ) : viewMode === 'list' && mode === 'standalone' ? (
          <div className="divide-y divide-neutral-200 dark:divide-white/10">
            {filteredFolders.map((f) => (
              <div
                key={f.path}
                className="flex items-center justify-between gap-2 py-2 text-xs hover:bg-neutral-50 dark:hover:bg-white/5"
              >
                <button
                  type="button"
                  onClick={() => navigateToFolder(f.path)}
                  className="flex items-center gap-2 font-medium text-neutral-900 dark:text-neutral-100"
                >
                  <span>📁</span>
                  <span>{f.name}</span>
                </button>
                {!f.readOnly && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(f.path, f.name)}
                    className="text-red-600 hover:underline dark:text-red-400"
                  >
                    Eliminar
                  </button>
                )}
              </div>
            ))}
            {filteredFiles.map((file) => (
              <div
                key={file.path}
                className="flex items-center justify-between gap-3 py-2 text-xs hover:bg-neutral-50 dark:hover:bg-white/5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {file.kind === 'video' ? (
                    <span className="flex h-8 w-8 items-center justify-center rounded bg-neutral-200 dark:bg-neutral-800">
                      🎬
                    </span>
                  ) : (
                    <img
                      src={getDisImageUrl(file.publicUrl, 'thumb')}
                      alt={file.name}
                      className="h-8 w-8 rounded object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-medium text-neutral-900 dark:text-neutral-100">
                      {file.name}
                    </p>
                    <p className="truncate font-mono text-[10px] text-neutral-500">
                      {file.publicUrl} · {formatBytes(file.size)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyUrl(file.publicUrl)}
                    className="text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {copiedUrl === file.publicUrl ? '¡Copiada!' : 'Copiar ruta'}
                  </button>
                  {!file.readOnly && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(file.path, file.name)}
                      className="text-red-600 hover:underline dark:text-red-400"
                    >
                      Eliminar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div
            className={`grid gap-2.5 ${
              compact
                ? 'grid-cols-2 sm:grid-cols-3'
                : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'
            }`}
          >
            {/* Tarjetas de carpetas */}
            {filteredFolders.map((f) => (
              <div
                key={f.path}
                className="group flex flex-col justify-between rounded-lg border border-neutral-200 bg-neutral-50/80 p-2.5 transition hover:border-blue-500/50 dark:border-white/10 dark:bg-neutral-800/50"
              >
                <button
                  type="button"
                  onClick={() => navigateToFolder(f.path)}
                  className="flex flex-col items-center gap-1.5 py-2 text-center"
                >
                  <span className="text-2xl">📁</span>
                  <span className="w-full truncate text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    {f.name}
                  </span>
                </button>
                {!f.readOnly && mode === 'standalone' && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(f.path, f.name)}
                    className="mt-1 text-center text-[10px] text-red-600 opacity-0 transition group-hover:opacity-100 hover:underline dark:text-red-400"
                  >
                    Eliminar vacía
                  </button>
                )}
              </div>
            ))}

            {/* Tarjetas de archivos */}
            {filteredFiles.map((file) => (
              <div
                key={file.path}
                className="group flex flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white transition hover:border-blue-500/60 dark:border-white/10 dark:bg-neutral-800/60"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (mode === 'picker' && onPickFile) onPickFile(file);
                    else handleCopyUrl(file.publicUrl);
                  }}
                  className="relative aspect-square w-full overflow-hidden bg-neutral-100 dark:bg-neutral-900"
                >
                  {file.kind === 'video' ? (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-neutral-500">
                      <span className="text-2xl">🎬</span>
                      <span className="text-[10px] font-semibold">MP4</span>
                    </div>
                  ) : (
                    <img
                      src={getDisImageUrl(file.publicUrl, 'thumb')}
                      alt={file.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition group-hover:scale-105"
                    />
                  )}

                  {mode === 'picker' && (
                    <span className="absolute right-1.5 bottom-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white shadow">
                      +
                    </span>
                  )}
                </button>

                <div className="p-2">
                  <p
                    title={file.name}
                    className="truncate text-[11px] font-medium text-neutral-800 dark:text-neutral-200"
                  >
                    {file.name}
                  </p>
                  {mode === 'standalone' && (
                    <div className="mt-1 flex items-center justify-between gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() => handleCopyUrl(file.publicUrl)}
                        className="text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {copiedUrl === file.publicUrl ? '¡Copiada!' : 'Copiar'}
                      </button>
                      {!file.readOnly && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(file.path, file.name)}
                          className="text-red-600 hover:underline dark:text-red-400"
                        >
                          Eliminar
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

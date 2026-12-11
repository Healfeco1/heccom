import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getDisImageUrl } from '@shared/helpers/disImageHelper';
import type {
  ContentAsset,
  ContentAssetCustomField,
  ContentAssetFieldType,
} from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { CustomAttributesSection } from '../components/CustomAttributesSection';
import { useAdminBreadcrumb } from '../layout/AdminBreadcrumbContext';
import { useAdminTenant } from '../layout/AdminTenantContext';
import { MediaBrowserPanel, type MediaFileItem } from './MediaBrowserPanel';

interface AssetFormState {
  id: string;
  name: string;
  slotType: string;
  description: string;
  isOnline: boolean;
  onlineFrom: string;
  onlineTo: string;
  customFields: ContentAssetCustomField[];
  customAttributes: Record<string, unknown>;
  body: string;
}

const EMPTY_FORM: AssetFormState = {
  id: '',
  name: '',
  slotType: 'Custom Slot',
  description: '',
  isOnline: true,
  onlineFrom: '',
  onlineTo: '',
  customFields: [],
  customAttributes: {},
  body: '',
};

const FIELD_TYPES: Array<{ value: ContentAssetFieldType; label: string }> = [
  { value: 'text', label: 'Text' },
  { value: 'textarea', label: 'Textarea' },
  { value: 'html', label: 'HTML' },
  { value: 'url', label: 'URL' },
  { value: 'image', label: 'Image (Media Library)' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'number', label: 'Number' },
];

const INPUT_CLASS =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500';

function isoToLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function localToIso(val: string): string | null {
  if (!val.trim()) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function AdminContentAssetEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { tenantSlug } = useAdminTenant();
  const { setTailLabel } = useAdminBreadcrumb();

  const [form, setForm] = useState<AssetFormState>(EMPTY_FORM);
  const initialRef = useRef<AssetFormState>(EMPTY_FORM);
  const [bodyMode, setBodyMode] = useState<'code' | 'preview'>('code');
  const [pickerFieldIndex, setPickerFieldIndex] = useState<number | null>(null);

  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setTailLabel(isNew ? form.id.trim() || 'Nuevo Content Asset' : id || 'Content Asset');
    return () => setTailLabel(null);
  }, [form.id, id, isNew, setTailLabel]);

  useEffect(() => {
    if (isNew) {
      setForm(EMPTY_FORM);
      initialRef.current = EMPTY_FORM;
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    apiFetch<{ asset: ContentAsset }>(`/admin/content-assets/${encodeURIComponent(id)}`, {
      headers: { 'x-tenant-slug': tenantSlug },
      signal: controller.signal,
    })
      .then(({ asset }) => {
        const hydrated: AssetFormState = {
          id: asset.id,
          name: asset.name,
          slotType: asset.slotType,
          description: asset.description ?? '',
          isOnline: asset.isOnline,
          onlineFrom: isoToLocal(asset.onlineFrom),
          onlineTo: isoToLocal(asset.onlineTo),
          customFields: asset.customFields ?? [],
          customAttributes: asset.customAttributes ?? {},
          body: asset.body ?? '',
        };
        setForm(hydrated);
        initialRef.current = hydrated;
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar el Content Asset');
        setLoading(false);
      });

    return () => controller.abort();
  }, [id, isNew, tenantSlug]);

  const updateForm = <K extends keyof AssetFormState>(key: K, val: AssetFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const addCustomField = () => {
    updateForm('customFields', [
      ...form.customFields,
      {
        key: `field_${form.customFields.length + 1}`,
        label: `Campo ${form.customFields.length + 1}`,
        type: 'text',
        value: '',
      },
    ]);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setToast(null);

    if (!form.id.trim() || !form.name.trim()) {
      setError('El ID y el Name son obligatorios.');
      return;
    }

    const payload = {
      id: form.id.trim().toLowerCase(),
      name: form.name.trim(),
      slotType: form.slotType.trim() || 'Custom Slot',
      description: form.description.trim(),
      isOnline: form.isOnline,
      onlineFrom: localToIso(form.onlineFrom),
      onlineTo: localToIso(form.onlineTo),
      customFields: form.customFields,
      customAttributes: form.customAttributes,
      body: form.body,
    };

    setSaving(true);
    try {
      if (isNew) {
        const res = await apiFetch<{ asset: ContentAsset }>('/admin/content-assets', {
          method: 'POST',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify(payload),
        });
        setToast('Content Asset creado.');
        navigate(`/admin/content/assets/${encodeURIComponent(res.asset.id)}`, { replace: true });
      } else {
        await apiFetch(`/admin/content-assets/${encodeURIComponent(id!)}`, {
          method: 'PUT',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify(payload),
        });
        initialRef.current = form;
        setToast('Cambios guardados.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el Content Asset');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (isNew || !id) return;
    if (!window.confirm(`¿Eliminar el Content Asset "${id}"?`)) return;
    setDeleting(true);
    try {
      await apiFetch(`/admin/content-assets/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'x-tenant-slug': tenantSlug },
      });
      navigate('/admin/content/assets');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar');
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <section className="py-6 text-sm text-neutral-500 dark:text-neutral-400">
        Cargando Content Asset...
      </section>
    );
  }

  return (
    <section className="space-y-6 rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900 sm:p-6">
      {/* Barra superior compacta */}
      <div className="flex flex-col gap-3 border-b border-neutral-200 pb-4 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold text-neutral-900 dark:text-neutral-100">
            {isNew ? 'Nuevo Content Asset' : `${form.name} <${form.id}>`}
          </h1>
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            Endpoint público:{' '}
            <code className="font-mono">/api/content/{form.id || '<id>'}</code>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            form="content-asset-form"
            disabled={saving}
            className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 sm:text-sm"
          >
            {saving ? 'Guardando...' : 'Guardar (Apply)'}
          </button>
          <button
            type="button"
            onClick={() => {
              setForm(initialRef.current);
              setToast('Restablecido.');
            }}
            className="rounded-lg border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 sm:text-sm"
          >
            Restablecer
          </button>
          {!isNew && (
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300 sm:text-sm"
            >
              {deleting ? 'Eliminando...' : 'Eliminar'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
        >
          {error}
        </div>
      )}
      {toast && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/60 dark:text-emerald-200"
        >
          ✓ {toast}
        </div>
      )}

      <form id="content-asset-form" onSubmit={handleSubmit} className="space-y-8">
        {/* 1. STANDARD */}
        <div className="space-y-3.5">
          <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
            Standard
          </h2>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              ID *
              <input
                type="text"
                required
                disabled={!isNew}
                value={form.id}
                onChange={(e) => updateForm('id', e.target.value)}
                placeholder="ej. home-promo-banner"
                className={`${INPUT_CLASS} mt-1 font-mono disabled:opacity-50`}
              />
            </label>

            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Name *
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => updateForm('name', e.target.value)}
                placeholder="Nombre descriptivo"
                className={`${INPUT_CLASS} mt-1`}
              />
            </label>

            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Tipo / Slot
              <input
                type="text"
                value={form.slotType}
                onChange={(e) => updateForm('slotType', e.target.value)}
                placeholder="Header Slot, Home Slot, Footer Slot..."
                className={`${INPUT_CLASS} mt-1`}
              />
            </label>
          </div>

          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            Description
            <input
              type="text"
              value={form.description}
              onChange={(e) => updateForm('description', e.target.value)}
              placeholder="Descripción interna para el equipo"
              className={`${INPUT_CLASS} mt-1`}
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Online
              <select
                value={form.isOnline ? 'yes' : 'no'}
                onChange={(e) => updateForm('isOnline', e.target.value === 'yes')}
                className={`${INPUT_CLASS} mt-1`}
              >
                <option value="yes">Sí (Activo)</option>
                <option value="no">No (Oculto)</option>
              </select>
            </label>

            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Online From (opcional)
              <input
                type="datetime-local"
                value={form.onlineFrom}
                onChange={(e) => updateForm('onlineFrom', e.target.value)}
                className={`${INPUT_CLASS} mt-1`}
              />
            </label>

            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
              Online To (opcional)
              <input
                type="datetime-local"
                value={form.onlineTo}
                onChange={(e) => updateForm('onlineTo', e.target.value)}
                className={`${INPUT_CLASS} mt-1`}
              />
            </label>
          </div>
        </div>

        {/* 2. CAMPOS PROPIOS DEL SLOT (CUSTOM FIELDS) */}
        <div className="space-y-4 border-t border-neutral-200 pt-6 dark:border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Campos propios del Slot (Custom Fields)
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Agrega campos estructurados exclusivos para este slot (texto, URL, imagen del Media
                Library, etc.).
              </p>
            </div>

            <button
              type="button"
              onClick={addCustomField}
              className="rounded-lg bg-neutral-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900"
            >
              + Agregar campo
            </button>
          </div>

          {form.customFields.length === 0 ? (
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Este slot aún no tiene campos propios. Haz clic en “+ Agregar campo”.
            </p>
          ) : (
            <div className="space-y-3">
              {form.customFields.map((field, idx) => (
                <div
                  key={`${field.key}-${idx}`}
                  className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-white/10 dark:bg-neutral-800/40"
                >
                  <div className="grid gap-2.5 sm:grid-cols-12">
                    <input
                      type="text"
                      value={field.key}
                      onChange={(e) =>
                        updateForm(
                          'customFields',
                          form.customFields.map((f, i) =>
                            i === idx ? { ...f, key: e.target.value } : f
                          )
                        )
                      }
                      placeholder="key (ej. hero_title)"
                      className={`${INPUT_CLASS} font-mono text-xs sm:col-span-3`}
                    />
                    <input
                      type="text"
                      value={field.label}
                      onChange={(e) =>
                        updateForm(
                          'customFields',
                          form.customFields.map((f, i) =>
                            i === idx ? { ...f, label: e.target.value } : f
                          )
                        )
                      }
                      placeholder="Etiqueta visible"
                      className={`${INPUT_CLASS} text-xs sm:col-span-4`}
                    />
                    <select
                      value={field.type}
                      onChange={(e) =>
                        updateForm(
                          'customFields',
                          form.customFields.map((f, i) =>
                            i === idx
                              ? {
                                  ...f,
                                  type: e.target.value as ContentAssetFieldType,
                                  value: e.target.value === 'boolean' ? false : f.value,
                                }
                              : f
                          )
                        )
                      }
                      className={`${INPUT_CLASS} text-xs sm:col-span-3`}
                    >
                      {FIELD_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center justify-end sm:col-span-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateForm(
                            'customFields',
                            form.customFields.filter((_, i) => i !== idx)
                          )
                        }
                        className="text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>

                  {/* Valor editable según el tipo */}
                  <div>
                    {field.type === 'boolean' ? (
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-neutral-800 dark:text-neutral-200">
                        <input
                          type="checkbox"
                          checked={Boolean(field.value)}
                          onChange={(e) =>
                            updateForm(
                              'customFields',
                              form.customFields.map((f, i) =>
                                i === idx ? { ...f, value: e.target.checked } : f
                              )
                            )
                          }
                          className="h-4 w-4 rounded border-neutral-300"
                        />
                        <span>{Boolean(field.value) ? 'Activado (true)' : 'Desactivado (false)'}</span>
                      </label>
                    ) : field.type === 'textarea' || field.type === 'html' ? (
                      <textarea
                        rows={3}
                        value={String(field.value ?? '')}
                        onChange={(e) =>
                          updateForm(
                            'customFields',
                            form.customFields.map((f, i) =>
                              i === idx ? { ...f, value: e.target.value } : f
                            )
                          )
                        }
                        placeholder={field.type === 'html' ? '<div>...</div>' : 'Contenido...'}
                        className={`${INPUT_CLASS} ${field.type === 'html' ? 'font-mono text-xs' : ''}`}
                      />
                    ) : field.type === 'image' ? (
                      <div className="flex flex-wrap items-center gap-3">
                        {Boolean(field.value) && (
                          <img
                            src={getDisImageUrl(String(field.value), 'thumb')}
                            alt={field.label}
                            className="h-12 w-12 rounded-md border border-neutral-200 object-cover dark:border-white/10"
                          />
                        )}
                        <input
                          type="text"
                          value={String(field.value ?? '')}
                          onChange={(e) =>
                            updateForm(
                              'customFields',
                              form.customFields.map((f, i) =>
                                i === idx ? { ...f, value: e.target.value } : f
                              )
                            )
                          }
                          placeholder="/uploads/... o /demo/..."
                          className={`${INPUT_CLASS} flex-1 font-mono text-xs`}
                        />
                        <button
                          type="button"
                          onClick={() => setPickerFieldIndex(idx)}
                          className="rounded-lg border border-blue-600/40 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-400/30 dark:bg-blue-950/40 dark:text-blue-300"
                        >
                          Elegir de Media Library
                        </button>
                      </div>
                    ) : (
                      <input
                        type={field.type === 'number' ? 'number' : field.type === 'url' ? 'url' : 'text'}
                        value={String(field.value ?? '')}
                        onChange={(e) =>
                          updateForm(
                            'customFields',
                            form.customFields.map((f, i) =>
                              i === idx
                                ? {
                                    ...f,
                                    value:
                                      field.type === 'number' && e.target.value !== ''
                                        ? Number(e.target.value)
                                        : e.target.value,
                                  }
                                : f
                            )
                          )
                        }
                        placeholder={field.type === 'url' ? 'https://...' : 'Valor del campo'}
                        className={INPUT_CLASS}
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Atributos globales de System Object ContentAsset */}
        <div className="border-t border-neutral-200 pt-6 dark:border-white/10">
          <CustomAttributesSection
            objectType="ContentAsset"
            values={form.customAttributes}
            onChange={(next) => updateForm('customAttributes', next)}
            title="Atributos globales (System Object: ContentAsset)"
          />
        </div>

        {/* 3. CONTENT (BODY) CON TOGGLE CÓDIGO HTML / VISTA PREVIA */}
        <div className="space-y-3 border-t border-neutral-200 pt-6 dark:border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Content (Body)
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Escribe HTML o texto enriquecido y alterna a Vista previa al instante.
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 text-xs dark:border-white/10 dark:bg-neutral-800">
              <button
                type="button"
                onClick={() => setBodyMode('code')}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  bodyMode === 'code'
                    ? 'bg-white text-neutral-900 shadow-2xs dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                Código HTML
              </button>
              <button
                type="button"
                onClick={() => setBodyMode('preview')}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  bodyMode === 'preview'
                    ? 'bg-white text-neutral-900 shadow-2xs dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                Vista previa
              </button>
            </div>
          </div>

          {bodyMode === 'code' ? (
            <textarea
              rows={8}
              value={form.body}
              onChange={(e) => updateForm('body', e.target.value)}
              placeholder="<section><h2>Título</h2><p>Contenido del slot...</p></section>"
              className="w-full rounded-xl border border-neutral-300 bg-neutral-50 p-3.5 font-mono text-xs text-neutral-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-white/15 dark:bg-neutral-950 dark:text-neutral-100"
            />
          ) : (
            <div
              className="min-h-[180px] rounded-xl border border-neutral-200 bg-white p-5 text-sm text-neutral-900 dark:border-white/10 dark:bg-neutral-950 dark:text-neutral-100"
              dangerouslySetInnerHTML={{
                __html:
                  form.body.trim() ||
                  '<p class="text-neutral-400">Sin contenido HTML para previsualizar.</p>',
              }}
            />
          )}
        </div>
      </form>

      {/* Modal Media Library para campos tipo image */}
      {pickerFieldIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Seleccionar imagen desde Media Library"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="flex h-[75vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-2xl dark:border-white/15 dark:bg-neutral-900">
            <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3 dark:border-white/10">
              <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                Elegir imagen desde Media Library
              </h3>
              <button
                type="button"
                onClick={() => setPickerFieldIndex(null)}
                className="rounded px-2 py-1 text-sm text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/10"
              >
                ✕
              </button>
            </div>
            <div className="min-h-0 flex-1 p-3">
              <MediaBrowserPanel
                mode="picker"
                onPickFile={(file: MediaFileItem) => {
                  updateForm(
                    'customFields',
                    form.customFields.map((f, i) =>
                      i === pickerFieldIndex ? { ...f, value: file.publicUrl } : f
                    )
                  );
                  setPickerFieldIndex(null);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default AdminContentAssetEditorPage;

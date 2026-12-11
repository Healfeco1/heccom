import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getDisImageUrl } from '@shared/helpers/disImageHelper';
import type {
  AttributeDefinition,
  AttributeGroupDefinition,
  SystemObjectDetail,
  SystemObjectType,
} from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { MediaBrowserPanel, type MediaFileItem } from '../content/MediaBrowserPanel';
import { useAdminTenant } from '../layout/AdminTenantContext';

interface CustomAttributesSectionProps {
  objectType: SystemObjectType;
  values: Record<string, unknown>;
  onChange: (nextValues: Record<string, unknown>) => void;
  title?: string;
}

const INPUT_CLASS =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500';

export function CustomAttributesSection({
  objectType,
  values,
  onChange,
  title = 'Atributos personalizados',
}: CustomAttributesSectionProps) {
  const { tenantSlug } = useAdminTenant();
  const [definitions, setDefinitions] = useState<AttributeDefinition[]>([]);
  const [groups, setGroups] = useState<AttributeGroupDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [chipDrafts, setChipDrafts] = useState<Record<string, string>>({});
  const [imagePickerAttrId, setImagePickerAttrId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    apiFetch<{ object: SystemObjectDetail }>(
      `/admin/system-objects/${encodeURIComponent(objectType)}`,
      {
        headers: { 'x-tenant-slug': tenantSlug },
        signal: controller.signal,
      }
    )
      .then((res) => {
        setDefinitions((res.object?.attributeDefinitions ?? []).filter((a) => !a.isSystem));
        setGroups(res.object?.groups ?? []);
        setLoading(false);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setDefinitions([]);
        setGroups([]);
        setLoading(false);
      });

    return () => controller.abort();
  }, [objectType, tenantSlug]);

  const setField = (attrId: string, nextVal: unknown) => {
    onChange({
      ...values,
      [attrId]: nextVal,
    });
  };

  // Agrupar atributos según el orden de `Attribute Grouping`
  const groupedSections = useMemo(() => {
    const byId = new Map(definitions.map((d) => [d.id, d]));
    const assigned = new Set<string>();
    const sections: Array<{ id: string; name: string; items: AttributeDefinition[] }> = [];

    for (const g of groups) {
      const items = g.attributeIds
        .map((id) => byId.get(id))
        .filter((d): d is AttributeDefinition => Boolean(d));
      // También incluir atributos cuya propiedad `group` coincida
      for (const d of definitions) {
        if (d.group === g.id && !items.some((x) => x.id === d.id)) {
          items.push(d);
        }
      }
      if (items.length > 0) {
        items.forEach((i) => assigned.add(i.id));
        sections.push({ id: g.id, name: g.name, items });
      }
    }

    const ungrouped = definitions.filter((d) => !assigned.has(d.id));
    if (ungrouped.length > 0) {
      sections.push({ id: '__ungrouped', name: 'Otros atributos', items: ungrouped });
    }
    return sections;
  }, [definitions, groups]);

  if (loading) {
    return (
      <div className="rounded-xl border border-neutral-200 bg-white p-4 text-xs text-neutral-500 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-400">
        Cargando atributos personalizados de {objectType}...
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-neutral-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3 dark:border-white/10">
        <div>
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{title}</h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Campos dinámicos definidos en System Object Types ({objectType}).
          </p>
        </div>
        <Link
          to={`/admin/system-objects/${encodeURIComponent(objectType)}`}
          className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
        >
          Administrar atributos →
        </Link>
      </div>

      {groupedSections.length === 0 ? (
        <p className="text-xs text-neutral-500 dark:text-neutral-400">
          No hay atributos personalizados definidos para <strong>{objectType}</strong>.
        </p>
      ) : (
        <div className="space-y-5">
          {groupedSections.map((sec) => (
            <div key={sec.id} className="space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                {sec.name}
              </p>

              <div className="space-y-3.5">
                {sec.items.map((attr) => {
                  const currentVal = values[attr.id] ?? attr.defaultValue ?? '';

                  return (
                    <div
                      key={attr.id}
                      className="grid grid-cols-1 items-start gap-2 sm:grid-cols-12 sm:gap-4"
                    >
                      <label
                        htmlFor={`custom-attr-${attr.id}`}
                        className="pt-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300 sm:col-span-4"
                      >
                        <span>{attr.label}</span>
                        {attr.required && <span className="ml-0.5 text-red-500">*</span>}
                        <span className="block font-mono text-[10px] text-neutral-400 dark:text-neutral-500">
                          c_{attr.id}
                        </span>
                      </label>

                      <div className="sm:col-span-8">
                        {attr.type === 'boolean' ? (
                          <label className="inline-flex cursor-pointer items-center gap-2 pt-1 text-sm text-neutral-800 dark:text-neutral-200">
                            <input
                              id={`custom-attr-${attr.id}`}
                              type="checkbox"
                              checked={Boolean(currentVal)}
                              onChange={(e) => setField(attr.id, e.target.checked)}
                              className="h-4 w-4 rounded border-neutral-300"
                            />
                            <span>{Boolean(currentVal) ? 'Sí' : 'No'}</span>
                          </label>
                        ) : attr.type === 'text' || attr.type === 'html' ? (
                          <textarea
                            id={`custom-attr-${attr.id}`}
                            rows={3}
                            required={attr.required}
                            value={String(currentVal ?? '')}
                            onChange={(e) => setField(attr.id, e.target.value)}
                            placeholder={attr.type === 'html' ? '<p>HTML...</p>' : ''}
                            className={`${INPUT_CLASS} ${attr.type === 'html' ? 'font-mono text-xs' : ''}`}
                          />
                        ) : attr.type === 'enum' || attr.type === 'enum_of_strings' ? (
                          <select
                            id={`custom-attr-${attr.id}`}
                            required={attr.required}
                            value={String(currentVal ?? '')}
                            onChange={(e) => setField(attr.id, e.target.value)}
                            className={INPUT_CLASS}
                          >
                            <option value="">Seleccionar...</option>
                            {(attr.enumOptions && attr.enumOptions.length > 0
                              ? attr.enumOptions
                              : (attr.enumValues ?? []).map((v) => ({ value: v, label: v }))
                            ).map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        ) : attr.type === 'set_of_strings' ? (
                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-1.5">
                              {(Array.isArray(currentVal) ? currentVal : []).map((tag, i) => (
                                <span
                                  key={`${String(tag)}-${i}`}
                                  className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-800 dark:bg-white/10 dark:text-neutral-200"
                                >
                                  <span>{String(tag)}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setField(
                                        attr.id,
                                        (Array.isArray(currentVal) ? currentVal : []).filter(
                                          (_, idx) => idx !== i
                                        )
                                      )
                                    }
                                    className="text-neutral-400 hover:text-red-500"
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}
                            </div>
                            <div className="flex gap-1.5">
                              <input
                                id={`custom-attr-${attr.id}`}
                                type="text"
                                value={chipDrafts[attr.id] ?? ''}
                                onChange={(e) =>
                                  setChipDrafts((prev) => ({ ...prev, [attr.id]: e.target.value }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    const token = (chipDrafts[attr.id] ?? '').trim();
                                    if (!token) return;
                                    const list = Array.isArray(currentVal) ? [...currentVal] : [];
                                    if (!list.includes(token)) list.push(token);
                                    setField(attr.id, list);
                                    setChipDrafts((prev) => ({ ...prev, [attr.id]: '' }));
                                  }
                                }}
                                placeholder="Escribe un valor y presiona Enter..."
                                className={INPUT_CLASS}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const token = (chipDrafts[attr.id] ?? '').trim();
                                  if (!token) return;
                                  const list = Array.isArray(currentVal) ? [...currentVal] : [];
                                  if (!list.includes(token)) list.push(token);
                                  setField(attr.id, list);
                                  setChipDrafts((prev) => ({ ...prev, [attr.id]: '' }));
                                }}
                                className="rounded-lg border border-neutral-300 px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/10"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        ) : attr.type === 'image' ? (
                          <div className="flex flex-wrap items-center gap-2.5">
                            {Boolean(currentVal) && (
                              <img
                                src={getDisImageUrl(String(currentVal), 'thumb')}
                                alt={attr.label}
                                className="h-10 w-10 rounded border border-neutral-200 object-cover dark:border-white/10"
                              />
                            )}
                            <input
                              id={`custom-attr-${attr.id}`}
                              type="text"
                              value={String(currentVal ?? '')}
                              onChange={(e) => setField(attr.id, e.target.value)}
                              placeholder="/uploads/... o /demo/..."
                              className={`${INPUT_CLASS} flex-1 font-mono text-xs`}
                            />
                            <button
                              type="button"
                              onClick={() => setImagePickerAttrId(attr.id)}
                              className="rounded-lg border border-blue-600/40 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-400/30 dark:bg-blue-950/40 dark:text-blue-300"
                            >
                              Media Library
                            </button>
                          </div>
                        ) : attr.type === 'number' || attr.type === 'integer' ? (
                          <input
                            id={`custom-attr-${attr.id}`}
                            type="number"
                            step={attr.type === 'integer' ? 1 : 'any'}
                            required={attr.required}
                            value={currentVal === '' ? '' : Number(currentVal)}
                            onChange={(e) =>
                              setField(attr.id, e.target.value === '' ? '' : Number(e.target.value))
                            }
                            className={INPUT_CLASS}
                          />
                        ) : attr.type === 'date' || attr.type === 'datetime' ? (
                          <input
                            id={`custom-attr-${attr.id}`}
                            type={attr.type === 'datetime' ? 'datetime-local' : 'date'}
                            required={attr.required}
                            value={String(currentVal ?? '')}
                            onChange={(e) => setField(attr.id, e.target.value)}
                            className={INPUT_CLASS}
                          />
                        ) : (
                          <input
                            id={`custom-attr-${attr.id}`}
                            type={
                              attr.type === 'email'
                                ? 'email'
                                : attr.type === 'url'
                                  ? 'url'
                                  : 'text'
                            }
                            required={attr.required}
                            value={String(currentVal ?? '')}
                            onChange={(e) => setField(attr.id, e.target.value)}
                            placeholder={
                              attr.type === 'url'
                                ? 'https://...'
                                : attr.type === 'email'
                                  ? 'correo@ejemplo.com'
                                  : ''
                            }
                            className={INPUT_CLASS}
                          />
                        )}

                        {attr.helpText && (
                          <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                            {attr.helpText}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Media Library para atributos tipo image */}
      {imagePickerAttrId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Seleccionar imagen"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="flex h-[75vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-2xl dark:border-white/15 dark:bg-neutral-900">
            <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3 dark:border-white/10">
              <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                Elegir imagen desde Media Library
              </h4>
              <button
                type="button"
                onClick={() => setImagePickerAttrId(null)}
                className="rounded px-2 py-1 text-sm text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/10"
              >
                ✕
              </button>
            </div>
            <div className="min-h-0 flex-1 p-3">
              <MediaBrowserPanel
                mode="picker"
                onPickFile={(file: MediaFileItem) => {
                  setField(imagePickerAttrId, file.publicUrl);
                  setImagePickerAttrId(null);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

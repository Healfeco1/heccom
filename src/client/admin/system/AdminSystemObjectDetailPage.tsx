import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import type {
  AttributeDefinition,
  AttributeEnumOption,
  AttributeGroupDefinition,
  CustomAttributeType,
  SystemObjectDetail,
} from '@shared/types/index';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

const VALUE_TYPES: Array<{ value: CustomAttributeType; label: string }> = [
  { value: 'string', label: 'String' },
  { value: 'text', label: 'Text' },
  { value: 'html', label: 'HTML' },
  { value: 'integer', label: 'Integer' },
  { value: 'number', label: 'Number' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'date', label: 'Date' },
  { value: 'datetime', label: 'Date+Time' },
  { value: 'image', label: 'Image (Media Library)' },
  { value: 'email', label: 'Email' },
  { value: 'set_of_strings', label: 'Set of Strings' },
  { value: 'enum_of_strings', label: 'Enum of Strings' },
];

const INPUT_CLASS =
  'mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100 dark:placeholder:text-neutral-500';

type DetailTab = 'definitions' | 'grouping';

export function AdminSystemObjectDetailPage() {
  const { objectType } = useParams<{ objectType: string }>();
  const { tenantSlug } = useAdminTenant();

  const [activeTab, setActiveTab] = useState<DetailTab>('definitions');
  const [detail, setDetail] = useState<SystemObjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Buscador de Attribute Definitions
  const [searchQuery, setSearchQuery] = useState('');

  // Modal crear/editar atributo
  const [attrModalOpen, setAttrModalOpen] = useState(false);
  const [editingAttrId, setEditingAttrId] = useState<string | null>(null);
  const [attrId, setAttrId] = useState('');
  const [label, setLabel] = useState('');
  const [helpText, setHelpText] = useState('');
  const [type, setType] = useState<CustomAttributeType>('string');
  const [group, setGroup] = useState('');
  const [required, setRequired] = useState(false);
  const [defaultValue, setDefaultValue] = useState('');
  const [enumOptions, setEnumOptions] = useState<AttributeEnumOption[]>([
    { value: '', label: '' },
  ]);
  const [savingAttr, setSavingAttr] = useState(false);

  // Form crear grupo (Attribute Grouping)
  const [newGroupId, setNewGroupId] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [savingGroup, setSavingGroup] = useState(false);

  // Modal asignar atributos a un grupo
  const [assignGroup, setAssignGroup] = useState<AttributeGroupDefinition | null>(null);
  const [assignSelectedIds, setAssignSelectedIds] = useState<Set<string>>(new Set());

  const loadDetail = useCallback(
    (signal?: AbortSignal) => {
      if (!objectType) return;
      setLoading(true);
      setError(null);
      apiFetch<{ object: SystemObjectDetail }>(
        `/admin/system-objects/${encodeURIComponent(objectType)}`,
        {
          headers: { 'x-tenant-slug': tenantSlug },
          signal,
        }
      )
        .then((res) => {
          setDetail(res.object);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (isAbortError(err)) return;
          setError(err instanceof Error ? err.message : 'No se pudo cargar el objeto');
          setLoading(false);
        });
    },
    [objectType, tenantSlug]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadDetail(controller.signal);
    return () => controller.abort();
  }, [loadDetail]);

  const groups = detail?.groups ?? [];
  const groupNameById = useMemo(
    () => new Map(groups.map((g) => [g.id, g.name])),
    [groups]
  );

  const filteredAttributes = useMemo(() => {
    const list = detail?.attributeDefinitions ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((a) => `${a.id} ${a.label} ${a.type}`.toLowerCase().includes(q));
  }, [detail?.attributeDefinitions, searchQuery]);

  const customAttributesOnly = useMemo(
    () => (detail?.attributeDefinitions ?? []).filter((a) => !a.isSystem),
    [detail?.attributeDefinitions]
  );

  const openNewAttrModal = () => {
    setEditingAttrId(null);
    setAttrId('');
    setLabel('');
    setHelpText('');
    setType('string');
    setGroup(groups[0]?.id ?? '');
    setRequired(false);
    setDefaultValue('');
    setEnumOptions([{ value: '', label: '' }]);
    setError(null);
    setAttrModalOpen(true);
  };

  const openEditAttrModal = (attr: AttributeDefinition) => {
    setEditingAttrId(attr.id);
    setAttrId(attr.id);
    setLabel(attr.label);
    setHelpText(attr.helpText ?? '');
    setType(attr.type === 'enum' ? 'enum_of_strings' : attr.type);
    setGroup(attr.group ?? '');
    setRequired(Boolean(attr.required));
    setDefaultValue(attr.defaultValue !== undefined ? String(attr.defaultValue) : '');
    const opts =
      attr.enumOptions && attr.enumOptions.length > 0
        ? attr.enumOptions
        : (attr.enumValues ?? []).map((v) => ({ value: v, label: v }));
    setEnumOptions(opts.length > 0 ? opts : [{ value: '', label: '' }]);
    setError(null);
    setAttrModalOpen(true);
  };

  const handleSaveAttr = async (e: FormEvent) => {
    e.preventDefault();
    if (!objectType) return;
    setSavingAttr(true);
    setError(null);
    setToast(null);

    try {
      const payload = {
        id: attrId.trim().toLowerCase(),
        label: label.trim(),
        helpText: helpText.trim() || undefined,
        type,
        group: group || undefined,
        required,
        defaultValue:
          type === 'boolean'
            ? defaultValue === 'true'
            : (type === 'number' || type === 'integer') && defaultValue.trim()
              ? Number(defaultValue)
              : defaultValue.trim() || undefined,
        enumOptions:
          type === 'enum_of_strings' || type === 'enum'
            ? enumOptions
                .map((o) => ({ value: o.value.trim(), label: o.label.trim() || o.value.trim() }))
                .filter((o) => o.value.length > 0)
            : undefined,
      };

      const res = editingAttrId
        ? await apiFetch<{ object: SystemObjectDetail }>(
            `/admin/system-objects/${encodeURIComponent(objectType)}/attributes/${encodeURIComponent(editingAttrId)}`,
            {
              method: 'PUT',
              headers: { 'x-tenant-slug': tenantSlug },
              body: JSON.stringify(payload),
            }
          )
        : await apiFetch<{ object: SystemObjectDetail }>(
            `/admin/system-objects/${encodeURIComponent(objectType)}/attributes`,
            {
              method: 'POST',
              headers: { 'x-tenant-slug': tenantSlug },
              body: JSON.stringify(payload),
            }
          );

      setDetail(res.object);
      setAttrModalOpen(false);
      setToast(
        editingAttrId
          ? `Atributo "${payload.id}" actualizado.`
          : `Atributo "${payload.id}" creado en ${objectType}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el atributo');
    } finally {
      setSavingAttr(false);
    }
  };

  const handleDeleteAttr = async (idToDelete: string) => {
    if (!objectType) return;
    if (!window.confirm(`¿Eliminar el atributo "${idToDelete}"?`)) return;
    setError(null);
    setToast(null);
    try {
      const res = await apiFetch<{ object: SystemObjectDetail }>(
        `/admin/system-objects/${encodeURIComponent(objectType)}/attributes/${encodeURIComponent(idToDelete)}`,
        { method: 'DELETE', headers: { 'x-tenant-slug': tenantSlug } }
      );
      setDetail(res.object);
      setToast(`Atributo "${idToDelete}" eliminado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el atributo');
    }
  };

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!objectType || !newGroupId.trim() || !newGroupName.trim()) return;
    setSavingGroup(true);
    setError(null);
    setToast(null);
    try {
      const res = await apiFetch<{ object: SystemObjectDetail }>(
        `/admin/system-objects/${encodeURIComponent(objectType)}/groups`,
        {
          method: 'POST',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify({
            id: newGroupId.trim().toLowerCase(),
            name: newGroupName.trim(),
            description: newGroupDesc.trim(),
          }),
        }
      );
      setDetail(res.object);
      setNewGroupId('');
      setNewGroupName('');
      setNewGroupDesc('');
      setToast('Grupo creado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el grupo');
    } finally {
      setSavingGroup(false);
    }
  };

  const handleMoveGroup = async (index: number, delta: -1 | 1) => {
    if (!objectType) return;
    const target = index + delta;
    if (target < 0 || target >= groups.length) return;
    const ordered = [...groups];
    const [moved] = ordered.splice(index, 1);
    ordered.splice(target, 0, moved);
    try {
      const res = await apiFetch<{ object: SystemObjectDetail }>(
        `/admin/system-objects/${encodeURIComponent(objectType)}/groups/reorder`,
        {
          method: 'PUT',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify({ orderedIds: ordered.map((g) => g.id) }),
        }
      );
      setDetail(res.object);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo reordenar los grupos');
    }
  };

  const handleDeleteGroup = async (groupId: string) => {
    if (!objectType) return;
    if (!window.confirm(`¿Eliminar el grupo "${groupId}"?`)) return;
    try {
      const res = await apiFetch<{ object: SystemObjectDetail }>(
        `/admin/system-objects/${encodeURIComponent(objectType)}/groups/${encodeURIComponent(groupId)}`,
        { method: 'DELETE', headers: { 'x-tenant-slug': tenantSlug } }
      );
      setDetail(res.object);
      setToast(`Grupo "${groupId}" eliminado.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el grupo');
    }
  };

  const handleSaveAssign = async () => {
    if (!objectType || !assignGroup) return;
    try {
      const res = await apiFetch<{ object: SystemObjectDetail }>(
        `/admin/system-objects/${encodeURIComponent(objectType)}/groups/${encodeURIComponent(assignGroup.id)}`,
        {
          method: 'PUT',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify({
            name: assignGroup.name,
            description: assignGroup.description,
            attributeIds: [...assignSelectedIds],
          }),
        }
      );
      setDetail(res.object);
      setAssignGroup(null);
      setToast(`Atributos asignados a "${assignGroup.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la asignación');
    }
  };

  if (loading) {
    return (
      <section className="py-6 text-sm text-neutral-500 dark:text-neutral-400">
        Cargando {objectType}...
      </section>
    );
  }

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
          {detail?.label ?? objectType}
        </h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          {detail?.description}
        </p>
      </div>

      {/* 2 pestañas limpias: Attribute Definitions & Attribute Grouping */}
      <div className="border-b border-neutral-200 dark:border-white/10">
        <div role="tablist" className="-mb-px flex gap-1">
          {(
            [
              { id: 'definitions', label: 'Attribute Definitions' },
              { id: 'grouping', label: 'Attribute Grouping' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-t-lg border px-4 py-2 text-sm font-medium transition ${
                activeTab === tab.id
                  ? 'border-neutral-200 border-b-white bg-white font-semibold text-neutral-900 dark:border-white/10 dark:border-b-neutral-950 dark:bg-neutral-900 dark:text-white'
                  : 'border-transparent text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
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

      {/* TAB 1: ATTRIBUTE DEFINITIONS */}
      {activeTab === 'definitions' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por ID o Nombre..."
              className="w-full max-w-sm rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-100"
            />
            <button
              type="button"
              onClick={openNewAttrModal}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              + Nuevo atributo
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
                  <tr>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Display Name</th>
                    <th className="px-4 py-3">Value Type</th>
                    <th className="px-4 py-3">Grupo</th>
                    <th className="px-4 py-3">Requerido</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
                  {filteredAttributes.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-neutral-500">
                        No se encontraron atributos.
                      </td>
                    </tr>
                  ) : (
                    filteredAttributes.map((attr) => (
                      <tr key={attr.id} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                        <td className="px-4 py-3 font-mono text-xs text-neutral-900 dark:text-neutral-100">
                          <span className="inline-flex items-center gap-1.5">
                            {attr.isSystem && (
                              <span
                                title="Atributo nativo del sistema (protegido)"
                                className="text-neutral-400"
                              >
                                🔒
                              </span>
                            )}
                            <span>{attr.id}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-neutral-900 dark:text-neutral-100">
                            {attr.label}
                          </p>
                          {attr.helpText && (
                            <p className="text-xs text-neutral-500 dark:text-neutral-400">
                              {attr.helpText}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-mono text-xs text-neutral-700 dark:bg-white/10 dark:text-neutral-300">
                            {attr.type}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-neutral-600 dark:text-neutral-400">
                          {attr.group ? groupNameById.get(attr.group) ?? attr.group : '—'}
                        </td>
                        <td className="px-4 py-3 text-xs text-neutral-600 dark:text-neutral-400">
                          {attr.required ? 'Sí' : 'No'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {attr.isSystem ? (
                            <span className="text-[11px] text-neutral-400">Sistema</span>
                          ) : (
                            <div className="inline-flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => openEditAttrModal(attr)}
                                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteAttr(attr.id)}
                                className="text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                              >
                                Eliminar
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ATTRIBUTE GROUPING */}
      {activeTab === 'grouping' && (
        <div className="space-y-5">
          {/* Formulario compacto crear grupo */}
          <form
            onSubmit={handleCreateGroup}
            className="grid gap-3 rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-neutral-900 sm:grid-cols-12 sm:items-end"
          >
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 sm:col-span-3">
              ID del grupo *
              <input
                type="text"
                required
                value={newGroupId}
                onChange={(e) => setNewGroupId(e.target.value)}
                placeholder="ej. specs"
                className={`${INPUT_CLASS} font-mono`}
              />
            </label>
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 sm:col-span-3">
              Nombre *
              <input
                type="text"
                required
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="ej. Especificaciones"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 sm:col-span-4">
              Descripción (opcional)
              <input
                type="text"
                value={newGroupDesc}
                onChange={(e) => setNewGroupDesc(e.target.value)}
                placeholder="Uso o contenido del grupo"
                className={INPUT_CLASS}
              />
            </label>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={savingGroup}
                className="w-full rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {savingGroup ? 'Creando...' : '+ Crear grupo'}
              </button>
            </div>
          </form>

          {/* Tabla de grupos */}
          <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
                  <tr>
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Nombre</th>
                    <th className="px-4 py-3">Descripción</th>
                    <th className="px-4 py-3">Atributos asignados</th>
                    <th className="px-4 py-3 text-right">Orden / Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
                  {groups.map((g, idx) => (
                    <tr key={g.id} className="hover:bg-neutral-50 dark:hover:bg-white/5">
                      <td className="px-4 py-3 font-mono text-xs text-neutral-700 dark:text-neutral-300">
                        {g.id}
                      </td>
                      <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">
                        {g.name}
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-600 dark:text-neutral-400">
                        {g.description || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="inline-flex items-center gap-2">
                          <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-semibold text-neutral-800 dark:bg-white/10 dark:text-neutral-200">
                            {g.attributeIds.length}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setAssignGroup(g);
                              setAssignSelectedIds(new Set(g.attributeIds));
                            }}
                            className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                          >
                            Asignar
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void handleMoveGroup(idx, -1)}
                            className="rounded border border-neutral-300 px-2 py-0.5 text-xs disabled:opacity-30 dark:border-white/15"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            disabled={idx === groups.length - 1}
                            onClick={() => void handleMoveGroup(idx, 1)}
                            className="rounded border border-neutral-300 px-2 py-0.5 text-xs disabled:opacity-30 dark:border-white/15"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteGroup(g.id)}
                            className="ml-2 text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                          >
                            Eliminar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CREAR / EDITAR ATRIBUTO */}
      {attrModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Editor de atributo"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-neutral-900">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-3 dark:border-white/10">
              <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                {editingAttrId ? `Editar atributo: ${editingAttrId}` : 'Nuevo atributo personalizado'}
              </h2>
              <button
                type="button"
                onClick={() => setAttrModalOpen(false)}
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/10"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveAttr} className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  ID (slug técnico) *
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingAttrId)}
                    value={attrId}
                    onChange={(e) => setAttrId(e.target.value)}
                    placeholder="ej. washing_instructions"
                    className={`${INPUT_CLASS} font-mono disabled:opacity-50`}
                  />
                </label>

                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Display Name *
                  <input
                    type="text"
                    required
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="ej. Instrucciones de lavado"
                    className={INPUT_CLASS}
                  />
                </label>

                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Value Type *
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as CustomAttributeType)}
                    className={INPUT_CLASS}
                  >
                    {VALUE_TYPES.map((vt) => (
                      <option key={vt.value} value={vt.value}>
                        {vt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Grupo
                  <select
                    value={group}
                    onChange={(e) => setGroup(e.target.value)}
                    className={INPUT_CLASS}
                  >
                    <option value="">Sin grupo</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Help Text (opcional)
                <input
                  type="text"
                  value={helpText}
                  onChange={(e) => setHelpText(e.target.value)}
                  placeholder="Texto de ayuda mostrado debajo del campo en el formulario"
                  className={INPUT_CLASS}
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Valor por defecto
                  <input
                    type="text"
                    value={defaultValue}
                    onChange={(e) => setDefaultValue(e.target.value)}
                    placeholder={type === 'boolean' ? 'true o false' : 'Opcional'}
                    className={INPUT_CLASS}
                  />
                </label>

                <div className="flex items-center pt-5">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-neutral-800 dark:text-neutral-200">
                    <input
                      type="checkbox"
                      checked={required}
                      onChange={(e) => setRequired(e.target.checked)}
                      className="h-4 w-4 rounded border-neutral-300"
                    />
                    <span>Obligatorio</span>
                  </label>
                </div>
              </div>

              {(type === 'enum_of_strings' || type === 'enum') && (
                <div className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-white/10 dark:bg-neutral-800/40">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                      Opciones (Clave / Etiqueta)
                    </span>
                    <button
                      type="button"
                      onClick={() => setEnumOptions((prev) => [...prev, { value: '', label: '' }])}
                      className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      + Agregar opción
                    </button>
                  </div>
                  {enumOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={opt.value}
                        onChange={(e) =>
                          setEnumOptions((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, value: e.target.value } : row
                            )
                          )
                        }
                        placeholder="valor (clave)"
                        className="w-1/2 rounded border border-neutral-300 bg-white px-2.5 py-1.5 font-mono text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                      />
                      <input
                        type="text"
                        value={opt.label}
                        onChange={(e) =>
                          setEnumOptions((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, label: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Etiqueta visible"
                        className="w-1/2 rounded border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEnumOptions((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-xs text-red-600 hover:underline dark:text-red-400"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-neutral-200 pt-4 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setAttrModalOpen(false)}
                  className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-800 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingAttr}
                  className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingAttr ? 'Guardando...' : 'Guardar atributo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL ASIGNAR ATRIBUTOS A GRUPO */}
      {assignGroup && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Asignar atributos a grupo"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-xl border border-neutral-200 bg-white p-5 shadow-2xl dark:border-white/15 dark:bg-neutral-900">
            <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
              Asignar atributos a “{assignGroup.name}”
            </h3>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Marca los atributos personalizados que pertenecen a este grupo.
            </p>

            <div className="mt-4 max-h-64 space-y-2 overflow-y-auto">
              {customAttributesOnly.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  Aún no hay atributos personalizados creados.
                </p>
              ) : (
                customAttributesOnly.map((attr) => (
                  <label
                    key={attr.id}
                    className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-neutral-200 px-3 py-2 text-sm dark:border-white/10"
                  >
                    <input
                      type="checkbox"
                      checked={assignSelectedIds.has(attr.id)}
                      onChange={() =>
                        setAssignSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(attr.id)) next.delete(attr.id);
                          else next.add(attr.id);
                          return next;
                        })
                      }
                      className="h-4 w-4 rounded border-neutral-300"
                    />
                    <span className="font-medium text-neutral-900 dark:text-neutral-100">
                      {attr.label}
                    </span>
                    <span className="font-mono text-xs text-neutral-400">({attr.id})</span>
                  </label>
                ))
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignGroup(null)}
                className="rounded-lg border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-800 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleSaveAssign()}
                className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Guardar asignación
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default AdminSystemObjectDetailPage;

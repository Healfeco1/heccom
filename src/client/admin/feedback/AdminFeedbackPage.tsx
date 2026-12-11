import { useCallback, useEffect, useState, type DragEvent, type FormEvent } from 'react';
import {
  BUG_AREA_LABELS,
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_PRIORITY_LABELS,
  FEEDBACK_STATUS_LABELS,
  type BugContextArea,
  type FeedbackCategory,
  type FeedbackPriority,
  type FeedbackStatus,
  type FeedbackTicket,
  type FeedbackType,
} from '@shared/types/feedback';
import { apiFetch, isAbortError } from '../../core/apiClient';
import { useAdminTenant } from '../layout/AdminTenantContext';

interface FeedbackListResponse {
  items: FeedbackTicket[];
  counts: {
    total: number;
    open: number;
    inProgress: number;
    resolved: number;
    closed: number;
    bugs: number;
    feedback: number;
  };
}

const KANBAN_COLUMNS: Array<{
  status: FeedbackStatus;
  label: string;
  dotClass: string;
  accentBorder: string;
}> = [
  {
    status: 'open',
    label: 'Abierto',
    dotClass: 'bg-rose-500',
    accentBorder: 'border-rose-500/40',
  },
  {
    status: 'in_progress',
    label: 'En revisión',
    dotClass: 'bg-amber-500',
    accentBorder: 'border-amber-500/40',
  },
  {
    status: 'resolved',
    label: 'Resuelto',
    dotClass: 'bg-emerald-500',
    accentBorder: 'border-emerald-500/40',
  },
  {
    status: 'closed',
    label: 'Cerrado',
    dotClass: 'bg-neutral-400',
    accentBorder: 'border-neutral-400/40',
  },
];

const ASSIGNEE_PRESETS = ['Sin asignar', 'Hector', 'Soporte', 'QA'];

function statusPillClasses(status: FeedbackStatus): { bg: string; dot: string } {
  switch (status) {
    case 'open':
      return { bg: 'bg-rose-500/10 text-rose-600 dark:text-rose-400', dot: 'bg-rose-500' };
    case 'in_progress':
      return { bg: 'bg-amber-500/10 text-amber-600 dark:text-amber-400', dot: 'bg-amber-500' };
    case 'resolved':
      return {
        bg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
        dot: 'bg-emerald-500',
      };
    case 'closed':
      return {
        bg: 'bg-neutral-500/10 text-neutral-600 dark:text-neutral-400',
        dot: 'bg-neutral-400',
      };
  }
}

function priorityBadgeClasses(priority: FeedbackPriority): string {
  switch (priority) {
    case 'urgent':
      return 'bg-red-500/15 text-red-700 dark:text-red-400';
    case 'high':
      return 'bg-orange-500/15 text-orange-700 dark:text-orange-400';
    case 'medium':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-400';
    case 'low':
      return 'bg-neutral-500/15 text-neutral-600 dark:text-neutral-400';
  }
}

function formatRelativeTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '—';
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (diffMin < 1) return 'ahora';
  if (diffMin < 60) return `hace ${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `hace ${diffHr}h`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `hace ${diffDays}d`;
  return new Date(ms).toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
}

function formatFullDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function resolveCategoryLabel(ticket: FeedbackTicket): string {
  if (ticket.type === 'bug' && ticket.bugArea) {
    return BUG_AREA_LABELS[ticket.bugArea];
  }
  return FEEDBACK_CATEGORY_LABELS[ticket.category];
}

export function AdminFeedbackPage() {
  const { tenantSlug } = useAdminTenant();

  const [viewMode, setViewMode] = useState<'board' | 'list'>('board');
  const [items, setItems] = useState<FeedbackTicket[]>([]);
  const [counts, setCounts] = useState({
    total: 0,
    open: 0,
    inProgress: 0,
    resolved: 0,
    closed: 0,
    bugs: 0,
    feedback: 0,
  });

  const [typeFilter, setTypeFilter] = useState<'all' | 'bug' | 'feedback'>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Drag & Drop Kanban
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<FeedbackStatus | null>(null);

  // Modal de detalle estilo Jira
  const [selected, setSelected] = useState<FeedbackTicket | null>(null);
  const [updatingField, setUpdatingField] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentAuthor, setCommentAuthor] = useState('Hector');
  const [postingComment, setPostingComment] = useState(false);

  // Modal + Nuevo ticket interno
  const [createOpen, setCreateOpen] = useState(false);
  const [newType, setNewType] = useState<FeedbackType>('bug');
  const [newCategory, setNewCategory] = useState<FeedbackCategory>('error_sistema');
  const [newBugArea, setNewBugArea] = useState<BugContextArea>('catalogo_producto');
  const [newPriority, setNewPriority] = useState<FeedbackPriority>('high');
  const [newAssignee, setNewAssignee] = useState('Hector');
  const [newStatus, setNewStatus] = useState<FeedbackStatus>('open');
  const [newMessage, setNewMessage] = useState('');
  const [newSteps, setNewSteps] = useState('');
  const [newExpected, setNewExpected] = useState('');
  const [creating, setCreating] = useState(false);

  const fetchTickets = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      apiFetch<FeedbackListResponse>('/admin/feedback', {
        params: {
          type: typeFilter,
          priority: priorityFilter,
          q: searchQuery.trim() || undefined,
        },
        headers: { 'x-tenant-slug': tenantSlug },
        signal,
      })
        .then((res) => {
          setItems(res.items ?? []);
          setCounts(
            res.counts ?? {
              total: 0,
              open: 0,
              inProgress: 0,
              resolved: 0,
              closed: 0,
              bugs: 0,
              feedback: 0,
            }
          );
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (isAbortError(err)) return;
          setError(err instanceof Error ? err.message : 'No se pudieron cargar los tickets');
          setLoading(false);
        });
    },
    [priorityFilter, searchQuery, tenantSlug, typeFilter]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchTickets(controller.signal);
    return () => controller.abort();
  }, [fetchTickets]);

  // Esc para cerrar modales
  useEffect(() => {
    if (!selected && !createOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelected(null);
        setCreateOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, createOpen]);

  const patchTicket = async (
    ticketId: string,
    patch: { status?: FeedbackStatus; priority?: FeedbackPriority; assignee?: string }
  ) => {
    setUpdatingField(true);
    setError(null);
    const prevItems = items;
    const prevSelected = selected;

    // Actualización optimista
    setItems((cur) => cur.map((t) => (t.id === ticketId ? { ...t, ...patch } : t)));
    if (selected?.id === ticketId) {
      setSelected((cur) => (cur ? { ...cur, ...patch } : cur));
    }

    try {
      const res = await apiFetch<{ ticket: FeedbackTicket }>(
        `/admin/feedback/${encodeURIComponent(ticketId)}`,
        {
          method: 'PATCH',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify({ ...patch, actor: commentAuthor || 'Equipo BM' }),
        }
      );
      setItems((cur) => cur.map((t) => (t.id === res.ticket.id ? res.ticket : t)));
      if (selected?.id === res.ticket.id) {
        setSelected(res.ticket);
      }
      // Recalcular contadores silenciosamente
      apiFetch<FeedbackListResponse>('/admin/feedback', {
        params: {
          type: typeFilter,
          priority: priorityFilter,
          q: searchQuery.trim() || undefined,
        },
        headers: { 'x-tenant-slug': tenantSlug },
      })
        .then((r) => setCounts(r.counts))
        .catch(() => undefined);
    } catch (err) {
      setItems(prevItems);
      setSelected(prevSelected);
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el ticket');
    } finally {
      setUpdatingField(false);
    }
  };

  const handleDropOnColumn = (e: DragEvent<HTMLDivElement>, targetStatus: FeedbackStatus) => {
    e.preventDefault();
    const ticketId = e.dataTransfer.getData('text/plain') || draggedId;
    setDragOverCol(null);
    setDraggedId(null);
    if (!ticketId) return;
    const current = items.find((t) => t.id === ticketId);
    if (!current || current.status === targetStatus) return;
    void patchTicket(ticketId, { status: targetStatus });
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected || !commentText.trim()) return;
    setPostingComment(true);
    setError(null);
    try {
      const res = await apiFetch<{ ticket: FeedbackTicket }>(
        `/admin/feedback/${encodeURIComponent(selected.id)}/comments`,
        {
          method: 'POST',
          headers: { 'x-tenant-slug': tenantSlug },
          body: JSON.stringify({
            author: commentAuthor.trim() || 'Equipo BM',
            text: commentText.trim(),
          }),
        }
      );
      setSelected(res.ticket);
      setItems((cur) => cur.map((t) => (t.id === res.ticket.id ? res.ticket : t)));
      setCommentText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el comentario');
    } finally {
      setPostingComment(false);
    }
  };

  const handleDelete = async (ticketId: string) => {
    if (!window.confirm(`¿Eliminar definitivamente el ticket ${ticketId}?`)) return;
    try {
      await apiFetch(`/admin/feedback/${encodeURIComponent(ticketId)}`, {
        method: 'DELETE',
        headers: { 'x-tenant-slug': tenantSlug },
      });
      if (selected?.id === ticketId) setSelected(null);
      fetchTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el ticket');
    }
  };

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await apiFetch<{ ticket: FeedbackTicket }>('/admin/feedback', {
        method: 'POST',
        headers: { 'x-tenant-slug': tenantSlug },
        body: JSON.stringify({
          type: newType,
          category: newType === 'bug' ? 'error_sistema' : newCategory,
          bugArea: newType === 'bug' ? newBugArea : undefined,
          priority: newPriority,
          assignee: newAssignee,
          status: newStatus,
          message: newMessage.trim(),
          stepsToReproduce: newSteps.trim() || undefined,
          expectedResult: newExpected.trim() || undefined,
        }),
      });
      setCreateOpen(false);
      setNewMessage('');
      setNewSteps('');
      setNewExpected('');
      setItems((cur) => [res.ticket, ...cur]);
      fetchTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el ticket');
    } finally {
      setCreating(false);
    }
  };

  return (
    <section className="space-y-5">
      {/* Encabezado + botón + Nuevo ticket */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">
              Feedback y Tickets
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 px-2.5 py-0.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
              {counts.open} {counts.open === 1 ? 'Abierto' : 'Abiertos'}
            </span>
          </div>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Tablero de incidencias QA, sugerencias de clientes y seguimiento del equipo.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
        >
          <span>+ Nuevo ticket</span>
        </button>
      </div>

      {/* Barra de filtros + Toggle Tablero / Lista */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-3.5 dark:border-white/10 dark:bg-neutral-900">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `Todos (${counts.total})` },
            { id: 'bug', label: `Errores / QA (${counts.bugs})` },
            { id: 'feedback', label: `Sugerencias (${counts.feedback})` },
          ].map((tab) => {
            const active = typeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id as 'all' | 'bug' | 'feedback')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                    : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar por prioridad"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-800 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200"
          >
            <option value="all">Todas las prioridades</option>
            <option value="urgent">Urgente</option>
            <option value="high">Alta</option>
            <option value="medium">Media</option>
            <option value="low">Baja</option>
          </select>

          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar folio, texto o asignado..."
            className="w-52 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
          />

          {/* Toggle Tablero / Lista */}
          <div className="inline-flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 dark:border-white/10 dark:bg-neutral-800">
            <button
              type="button"
              onClick={() => setViewMode('board')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                viewMode === 'board'
                  ? 'bg-white text-neutral-900 shadow-2xs dark:bg-neutral-900 dark:text-white'
                  : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              Tablero
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                viewMode === 'list'
                  ? 'bg-white text-neutral-900 shadow-2xs dark:bg-neutral-900 dark:text-white'
                  : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              Lista
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {/* VISTA TABLERO KANBAN (TRELLO / JIRA) */}
      {viewMode === 'board' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {KANBAN_COLUMNS.map((col) => {
            const colTickets = items.filter((t) => t.status === col.status);
            const isOver = dragOverCol === col.status;

            return (
              <div
                key={col.status}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverCol !== col.status) setDragOverCol(col.status);
                }}
                onDragLeave={() => {
                  if (dragOverCol === col.status) setDragOverCol(null);
                }}
                onDrop={(e) => handleDropOnColumn(e, col.status)}
                className={`flex min-h-[380px] flex-col rounded-xl border p-3 transition-colors ${
                  isOver
                    ? `${col.accentBorder} bg-blue-50/50 dark:bg-blue-950/20`
                    : 'border-neutral-200 bg-neutral-100/70 dark:border-white/10 dark:bg-neutral-900/60'
                }`}
              >
                {/* Encabezado de columna */}
                <div className="mb-3 flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${col.dotClass}`} />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-200">
                      {col.label}
                    </h2>
                  </div>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-neutral-600 shadow-2xs dark:bg-neutral-800 dark:text-neutral-300">
                    {colTickets.length}
                  </span>
                </div>

                {/* Tarjetas de la columna */}
                <div className="flex-1 space-y-2.5">
                  {loading && items.length === 0 ? (
                    <div className="h-24 animate-pulse rounded-lg bg-white/70 dark:bg-neutral-800/60" />
                  ) : colTickets.length === 0 ? (
                    <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-neutral-300/80 text-xs text-neutral-400 dark:border-white/10 dark:text-neutral-500">
                      Arrastra un ticket aquí
                    </div>
                  ) : (
                    colTickets.map((ticket) => {
                      const humanCommentsCount = ticket.comments.filter(
                        (c) => !c.isSystemEvent
                      ).length;

                      return (
                        <div
                          key={ticket.id}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', ticket.id);
                            e.dataTransfer.effectAllowed = 'move';
                            setDraggedId(ticket.id);
                          }}
                          onDragEnd={() => {
                            setDraggedId(null);
                            setDragOverCol(null);
                          }}
                          onClick={() => setSelected(ticket)}
                          className={`group cursor-pointer rounded-xl border border-neutral-200 bg-white p-3.5 shadow-2xs transition hover:border-blue-500/50 hover:shadow-md dark:border-white/10 dark:bg-neutral-900 dark:hover:border-blue-400/50 ${
                            draggedId === ticket.id ? 'opacity-50' : ''
                          }`}
                        >
                          {/* Fila superior: Folio + Tipo + Prioridad */}
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400">
                                {ticket.id}
                              </span>
                              {ticket.type === 'bug' ? (
                                <span className="rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                                  Bug / QA
                                </span>
                              ) : (
                                <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                                  Sugerencia
                                </span>
                              )}
                            </div>

                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${priorityBadgeClasses(ticket.priority)}`}
                            >
                              {FEEDBACK_PRIORITY_LABELS[ticket.priority]}
                            </span>
                          </div>

                          {/* Resumen del mensaje (2 líneas) */}
                          <p className="mt-2 line-clamp-2 text-xs leading-relaxed font-medium text-neutral-800 dark:text-neutral-100">
                            {ticket.actualResult || ticket.message}
                          </p>

                          {/* Chip de categoría + estrella si aplica */}
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                              {resolveCategoryLabel(ticket)}
                            </span>
                            {ticket.rating && (
                              <span className="text-[11px] font-semibold text-amber-500">
                                ★ {ticket.rating}/5
                              </span>
                            )}
                          </div>

                          {/* Pie de tarjeta: adjunto, comentarios, asignado y fecha relativa */}
                          <div className="mt-3 flex items-center justify-between border-t border-neutral-100 pt-2 text-[11px] text-neutral-500 dark:border-white/5 dark:text-neutral-400">
                            <div className="flex items-center gap-2">
                              {ticket.attachmentUrl && (
                                <span
                                  title={
                                    ticket.attachmentType === 'video'
                                      ? 'Incluye video adjunto'
                                      : 'Incluye imagen adjunta'
                                  }
                                >
                                  {ticket.attachmentType === 'video' ? '▶' : '🖼'}
                                </span>
                              )}
                              <span title="Comentarios del equipo">💬 {humanCommentsCount}</span>
                              {ticket.assignee && ticket.assignee !== 'Sin asignar' && (
                                <span
                                  title={`Asignado a ${ticket.assignee}`}
                                  className="rounded-full bg-neutral-200/80 px-1.5 py-0.2 text-[10px] font-semibold text-neutral-700 dark:bg-white/10 dark:text-neutral-200"
                                >
                                  {ticket.assignee}
                                </span>
                              )}
                            </div>
                            <span>{formatRelativeTime(ticket.metadata.createdAt)}</span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* VISTA LISTA (TABLA COMPACTA) */
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-neutral-900">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-500 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Folio</th>
                  <th className="px-3 py-3 font-semibold">Tipo</th>
                  <th className="px-3 py-3 font-semibold">Prioridad</th>
                  <th className="px-3 py-3 font-semibold">Categoría</th>
                  <th className="px-3 py-3 font-semibold">Mensaje</th>
                  <th className="px-3 py-3 font-semibold">Asignado</th>
                  <th className="px-3 py-3 font-semibold">Adjunto</th>
                  <th className="px-3 py-3 font-semibold">Estado</th>
                  <th className="px-4 py-3 text-right font-semibold">Fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-white/10">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-neutral-500">
                      Cargando tickets...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-neutral-500">
                      No hay tickets que coincidan con estos filtros.
                    </td>
                  </tr>
                ) : (
                  items.map((ticket) => {
                    const st = statusPillClasses(ticket.status);
                    return (
                      <tr
                        key={ticket.id}
                        onClick={() => setSelected(ticket)}
                        className="cursor-pointer transition hover:bg-neutral-50 dark:hover:bg-white/5"
                      >
                        <td className="px-4 py-3 font-mono font-semibold text-blue-600 dark:text-blue-400">
                          {ticket.id}
                        </td>
                        <td className="px-3 py-3">
                          {ticket.type === 'bug' ? (
                            <span className="inline-flex rounded-full bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                              Bug / QA
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                              Sugerencia
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${priorityBadgeClasses(ticket.priority)}`}
                          >
                            {FEEDBACK_PRIORITY_LABELS[ticket.priority]}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-neutral-700 dark:text-neutral-300">
                          {resolveCategoryLabel(ticket)}
                        </td>
                        <td className="max-w-xs truncate px-3 py-3 text-neutral-800 dark:text-neutral-200">
                          {ticket.actualResult || ticket.message}
                        </td>
                        <td className="px-3 py-3 text-neutral-600 dark:text-neutral-300">
                          {ticket.assignee || 'Sin asignar'}
                        </td>
                        <td className="px-3 py-3">
                          {ticket.attachmentUrl ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-700 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-300">
                              {ticket.attachmentType === 'video' ? '▶ Video' : '🖼 Imagen'}
                            </span>
                          ) : (
                            <span className="text-neutral-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${st.bg}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                            {FEEDBACK_STATUS_LABELS[ticket.status]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-neutral-500 dark:text-neutral-400">
                          {formatRelativeTime(ticket.metadata.createdAt)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL DE DETALLE ESTILO JIRA (2 COLUMNAS) */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelected(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-white/10 dark:bg-neutral-900"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Encabezado Jira */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 px-6 py-4 dark:border-white/10">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-base font-bold text-blue-600 dark:text-blue-400">
                  {selected.id}
                </span>
                {selected.type === 'bug' ? (
                  <span className="rounded-full bg-rose-500/10 px-2.5 py-0.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                    Bug / QA
                  </span>
                ) : (
                  <span className="rounded-full bg-blue-500/10 px-2.5 py-0.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
                    Sugerencia
                  </span>
                )}

                <select
                  aria-label="Cambiar estado"
                  value={selected.status}
                  disabled={updatingField}
                  onChange={(e) =>
                    void patchTicket(selected.id, { status: e.target.value as FeedbackStatus })
                  }
                  className="rounded-lg border border-neutral-300 bg-neutral-50 px-2.5 py-1 text-xs font-semibold text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                >
                  <option value="open">Abierto</option>
                  <option value="in_progress">En revisión</option>
                  <option value="resolved">Resuelto</option>
                  <option value="closed">Cerrado</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDelete(selected.id)}
                  className="rounded-lg border border-rose-200 px-3 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-950/40"
                >
                  Eliminar
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Cerrar"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-white/10"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Cuerpo 2 columnas (~65% izquierda / ~35% derecha) */}
            <div className="grid flex-1 overflow-y-auto lg:grid-cols-[1.85fr_1fr]">
              {/* Columna izquierda: Descripción, Evidencia y Actividad/Comentarios */}
              <div className="space-y-6 border-b border-neutral-200 p-6 lg:border-r lg:border-b-0 dark:border-white/10">
                {/* Descripción */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    {selected.type === 'bug' ? 'Descripción del problema' : 'Comentario del cliente'}
                  </h3>
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 text-sm leading-relaxed text-neutral-900 dark:border-white/10 dark:bg-neutral-800/40 dark:text-neutral-100">
                    <p className="whitespace-pre-line">
                      {selected.actualResult || selected.message}
                    </p>
                  </div>

                  {selected.stepsToReproduce && (
                    <div className="rounded-xl border border-neutral-200 bg-white p-3.5 text-xs dark:border-white/10 dark:bg-neutral-900">
                      <p className="font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                        Pasos realizados
                      </p>
                      <p className="mt-1 whitespace-pre-line text-sm text-neutral-800 dark:text-neutral-200">
                        {selected.stepsToReproduce}
                      </p>
                    </div>
                  )}

                  {selected.expectedResult && (
                    <div className="rounded-xl border border-neutral-200 bg-white p-3.5 text-xs dark:border-white/10 dark:bg-neutral-900">
                      <p className="font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                        Resultado esperado
                      </p>
                      <p className="mt-1 whitespace-pre-line text-sm text-neutral-800 dark:text-neutral-200">
                        {selected.expectedResult}
                      </p>
                    </div>
                  )}
                </div>

                {/* Evidencia adjunta */}
                {selected.attachmentUrl && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                        Evidencia adjunta
                      </h3>
                      <a
                        href={selected.attachmentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Abrir en nueva pestaña ↗
                      </a>
                    </div>
                    <div className="overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100 dark:border-white/10 dark:bg-neutral-950">
                      {selected.attachmentType === 'video' ? (
                        <video
                          src={selected.attachmentUrl}
                          controls
                          playsInline
                          className="max-h-80 w-full bg-black object-contain"
                        />
                      ) : (
                        <a
                          href={selected.attachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block"
                        >
                          <img
                            src={selected.attachmentUrl}
                            alt={`Evidencia de ${selected.id}`}
                            className="max-h-80 w-full object-contain"
                          />
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {/* Actividad y Comentarios */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Actividad y Comentarios ({selected.comments.length})
                  </h3>

                  <form onSubmit={handleAddComment} className="space-y-2">
                    <textarea
                      rows={2}
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder="Escribe una nota interna o actualización del equipo..."
                      className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                        <span>Autor:</span>
                        <input
                          type="text"
                          value={commentAuthor}
                          onChange={(e) => setCommentAuthor(e.target.value)}
                          className="w-28 rounded-md border border-neutral-300 bg-white px-2 py-0.5 text-xs text-neutral-800 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={postingComment || !commentText.trim()}
                        className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        {postingComment ? 'Enviando...' : 'Comentar'}
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2.5 pt-1">
                    {[...selected.comments].reverse().map((c) => (
                      <div
                        key={c.id}
                        className={`rounded-xl px-3.5 py-2.5 text-xs ${
                          c.isSystemEvent
                            ? 'border border-dashed border-neutral-200 bg-neutral-50/70 text-neutral-500 dark:border-white/10 dark:bg-neutral-800/30 dark:text-neutral-400'
                            : 'border border-neutral-200 bg-white text-neutral-800 dark:border-white/10 dark:bg-neutral-800/60 dark:text-neutral-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                            {c.author}
                          </span>
                          <span className="text-[11px] text-neutral-400">
                            {formatFullDate(c.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 whitespace-pre-line leading-relaxed">{c.text}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Columna derecha (~35%): Panel Detalles */}
              <div className="space-y-4 bg-neutral-50/60 p-6 text-xs dark:bg-neutral-950/40">
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Detalles
                </h3>

                <div className="space-y-3">
                  <div>
                    <label className="block font-semibold text-neutral-600 dark:text-neutral-400">
                      Estado
                    </label>
                    <select
                      value={selected.status}
                      disabled={updatingField}
                      onChange={(e) =>
                        void patchTicket(selected.id, { status: e.target.value as FeedbackStatus })
                      }
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    >
                      <option value="open">Abierto</option>
                      <option value="in_progress">En revisión</option>
                      <option value="resolved">Resuelto</option>
                      <option value="closed">Cerrado</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-neutral-600 dark:text-neutral-400">
                      Prioridad
                    </label>
                    <select
                      value={selected.priority}
                      disabled={updatingField}
                      onChange={(e) =>
                        void patchTicket(selected.id, {
                          priority: e.target.value as FeedbackPriority,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    >
                      <option value="urgent">Urgente</option>
                      <option value="high">Alta</option>
                      <option value="medium">Media</option>
                      <option value="low">Baja</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-neutral-600 dark:text-neutral-400">
                      Asignado a
                    </label>
                    <select
                      value={
                        ASSIGNEE_PRESETS.includes(selected.assignee)
                          ? selected.assignee
                          : 'Sin asignar'
                      }
                      disabled={updatingField}
                      onChange={(e) =>
                        void patchTicket(selected.id, { assignee: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-900 focus:border-blue-500 focus:outline-none dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    >
                      {ASSIGNEE_PRESETS.map((person) => (
                        <option key={person} value={person}>
                          {person}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-2 border-t border-neutral-200 pt-4 dark:border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500 dark:text-neutral-400">Categoría</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                      {resolveCategoryLabel(selected)}
                    </span>
                  </div>

                  {selected.rating && (
                    <div className="flex items-center justify-between">
                      <span className="text-neutral-500 dark:text-neutral-400">Calificación</span>
                      <span className="font-semibold text-amber-500">
                        {'★'.repeat(selected.rating)} ({selected.rating}/5)
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-500 dark:text-neutral-400">Contacto</span>
                    {selected.contactEmail ? (
                      <a
                        href={`mailto:${selected.contactEmail}`}
                        className="truncate font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {selected.contactEmail}
                      </a>
                    ) : (
                      <span className="font-medium text-neutral-800 dark:text-neutral-200">
                        {selected.contactInfo || '—'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Contexto técnico */}
                <div className="space-y-1.5 border-t border-neutral-200 pt-4 dark:border-white/10">
                  <p className="font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Contexto técnico
                  </p>
                  <p className="break-all text-neutral-600 dark:text-neutral-400">
                    <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                      URL:{' '}
                    </span>
                    {selected.metadata.pageUrl ? (
                      <a
                        href={selected.metadata.pageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {selected.metadata.pageUrl}
                      </a>
                    ) : (
                      '—'
                    )}
                  </p>
                  <p className="text-neutral-600 dark:text-neutral-400">
                    <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                      Resolución:{' '}
                    </span>
                    {selected.metadata.viewport || '—'}
                  </p>
                  <p className="break-words text-neutral-600 dark:text-neutral-400">
                    <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                      Navegador:{' '}
                    </span>
                    {selected.metadata.userAgent || '—'}
                  </p>
                  <p className="text-neutral-600 dark:text-neutral-400">
                    <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                      Creado:{' '}
                    </span>
                    {formatFullDate(selected.metadata.createdAt)}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL + NUEVO TICKET INTERNO */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-white/10 dark:bg-neutral-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4 dark:border-white/10">
              <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                Nuevo ticket interno
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg px-2 py-1 text-xs text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-white/10"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateTicket} className="space-y-4 p-5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-semibold text-neutral-700 dark:text-neutral-300">Tipo</span>
                  <select
                    value={newType}
                    onChange={(e) => {
                      const next = e.target.value as FeedbackType;
                      setNewType(next);
                      setNewPriority(next === 'bug' ? 'high' : 'medium');
                    }}
                    className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                  >
                    <option value="bug">Bug / QA</option>
                    <option value="feedback">Sugerencia / Mejora</option>
                  </select>
                </label>

                <label className="block">
                  <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                    Prioridad
                  </span>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as FeedbackPriority)}
                    className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                  >
                    <option value="urgent">Urgente</option>
                    <option value="high">Alta</option>
                    <option value="medium">Media</option>
                    <option value="low">Baja</option>
                  </select>
                </label>

                <label className="block">
                  <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                    {newType === 'bug' ? 'Área' : 'Categoría'}
                  </span>
                  {newType === 'bug' ? (
                    <select
                      value={newBugArea}
                      onChange={(e) => setNewBugArea(e.target.value as BugContextArea)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    >
                      {Object.entries(BUG_AREA_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value as FeedbackCategory)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    >
                      {Object.entries(FEEDBACK_CATEGORY_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  )}
                </label>

                <label className="block">
                  <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                    Asignado a
                  </span>
                  <select
                    value={newAssignee}
                    onChange={(e) => setNewAssignee(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                  >
                    {ASSIGNEE_PRESETS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                  Columna inicial
                </span>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as FeedbackStatus)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                >
                  <option value="open">Abierto</option>
                  <option value="in_progress">En revisión</option>
                  <option value="resolved">Resuelto</option>
                  <option value="closed">Cerrado</option>
                </select>
              </label>

              <label className="block">
                <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                  Descripción *
                </span>
                <textarea
                  rows={3}
                  required
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="Describe el bug o tarea de mejora..."
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                />
              </label>

              {newType === 'bug' && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="font-medium text-neutral-600 dark:text-neutral-400">
                      Pasos (opcional)
                    </span>
                    <textarea
                      rows={2}
                      value={newSteps}
                      onChange={(e) => setNewSteps(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    />
                  </label>
                  <label className="block">
                    <span className="font-medium text-neutral-600 dark:text-neutral-400">
                      Esperado (opcional)
                    </span>
                    <textarea
                      rows={2}
                      value={newExpected}
                      onChange={(e) => setNewExpected(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-100"
                    />
                  </label>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 dark:border-white/15 dark:text-neutral-300 dark:hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating || !newMessage.trim()}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {creating ? 'Creando...' : 'Crear ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

export default AdminFeedbackPage;

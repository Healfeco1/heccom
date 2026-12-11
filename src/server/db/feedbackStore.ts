import crypto from 'node:crypto';
import {
  FEEDBACK_PRIORITY_LABELS,
  FEEDBACK_STATUS_LABELS,
  type BugContextArea,
  type FeedbackAttachmentType,
  type FeedbackCategory,
  type FeedbackComment,
  type FeedbackMetadata,
  type FeedbackPriority,
  type FeedbackStatus,
  type FeedbackTicket,
  type FeedbackType,
} from '../../shared/types/feedback.js';

const ticketsByTenant = new Map<string, FeedbackTicket[]>();
let ticketCounter = 1042;

function nextTicketId(): string {
  ticketCounter += 1;
  return `TCK-${ticketCounter}`;
}

function makeComment(
  author: string,
  text: string,
  createdAt: string,
  isSystemEvent = false
): FeedbackComment {
  return {
    id: crypto.randomUUID(),
    author,
    text,
    createdAt,
    isSystemEvent,
  };
}

function seedTicketsForTenant(tenantSlug: string): FeedbackTicket[] {
  const now = Date.now();
  const baseUrl = `http://localhost:5173/?tenant=${encodeURIComponent(tenantSlug)}`;
  const t1Created = new Date(now - 1000 * 60 * 60 * 5).toISOString();
  const t1Updated = new Date(now - 1000 * 60 * 60 * 2).toISOString();
  const t2Created = new Date(now - 1000 * 60 * 45).toISOString();

  return [
    {
      id: nextTicketId(),
      tenant: tenantSlug,
      type: 'bug',
      category: 'error_sistema',
      bugArea: 'carrito_checkout',
      priority: 'high',
      assignee: 'Hector',
      rating: null,
      message: 'Al aplicar el cupón BIENVENIDO10 en móvil no se cerró el teclado automáticamente.',
      stepsToReproduce: 'Agregué un producto al carrito, fui a /cart y escribí BIENVENIDO10.',
      actualResult:
        'Al aplicar el cupón BIENVENIDO10 en móvil no se cerró el teclado automáticamente.',
      expectedResult: 'Que aplique el descuento y muestre el resumen actualizado sin tapar el total.',
      contactEmail: null,
      contactPhone: '3312345678',
      contactInfo: '3312345678',
      attachmentUrl: null,
      attachmentType: null,
      metadata: {
        pageUrl: `http://localhost:5173/cart?tenant=${encodeURIComponent(tenantSlug)}`,
        userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile',
        viewport: '412x915',
        createdAt: t2Created,
      },
      status: 'open',
      internalNotes: '',
      comments: [makeComment('Sistema', 'Ticket reportado desde el Storefront.', t2Created, true)],
      updatedAt: t2Created,
    },
    {
      id: nextTicketId(),
      tenant: tenantSlug,
      type: 'feedback',
      category: 'tienda',
      bugArea: null,
      priority: 'low',
      assignee: 'Soporte',
      rating: 5,
      message:
        'Me encantó la rapidez con la que cargan las fotos al cambiar de color. Muy fácil comprar desde el celular.',
      stepsToReproduce: null,
      actualResult: null,
      expectedResult: null,
      contactEmail: 'cliente.demo@correo.mx',
      contactPhone: null,
      contactInfo: 'cliente.demo@correo.mx',
      attachmentUrl: null,
      attachmentType: null,
      metadata: {
        pageUrl: baseUrl,
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile Safari',
        viewport: '390x844',
        createdAt: t1Created,
      },
      status: 'resolved',
      internalNotes: 'Comentario positivo compartido con el equipo.',
      comments: [
        makeComment('Sistema', 'Sugerencia registrada desde el Storefront.', t1Created, true),
        makeComment('Soporte', 'Comentario positivo compartido con el equipo.', t1Updated, false),
        makeComment('Sistema', 'Cambió el estado de Abierto a Resuelto.', t1Updated, true),
      ],
      updatedAt: t1Updated,
    },
  ];
}

function getStore(tenantSlug: string): FeedbackTicket[] {
  const key = tenantSlug.toLowerCase();
  let list = ticketsByTenant.get(key);
  if (!list) {
    list = seedTicketsForTenant(key);
    ticketsByTenant.set(key, list);
  }
  return list;
}

export interface CreateFeedbackInput {
  type: FeedbackType;
  category: FeedbackCategory;
  bugArea?: BugContextArea | null;
  priority?: FeedbackPriority;
  assignee?: string;
  status?: FeedbackStatus;
  rating?: number | null;
  message: string;
  stepsToReproduce?: string | null;
  actualResult?: string | null;
  expectedResult?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  contactInfo?: string | null;
  attachmentUrl?: string | null;
  attachmentType?: FeedbackAttachmentType | null;
  metadata: Partial<FeedbackMetadata>;
  sourceLabel?: string;
}

export function createFeedbackTicket(
  tenantSlug: string,
  input: CreateFeedbackInput
): FeedbackTicket {
  const now = new Date().toISOString();
  const list = getStore(tenantSlug);
  const defaultPriority: FeedbackPriority = input.type === 'bug' ? 'high' : 'medium';

  const ticket: FeedbackTicket = {
    id: nextTicketId(),
    tenant: tenantSlug.toLowerCase(),
    type: input.type,
    category: input.category,
    bugArea: input.bugArea ?? null,
    priority: input.priority ?? defaultPriority,
    assignee: input.assignee?.trim() || 'Sin asignar',
    rating: input.rating ?? null,
    message: input.message,
    stepsToReproduce: input.stepsToReproduce ?? null,
    actualResult: input.actualResult ?? null,
    expectedResult: input.expectedResult ?? null,
    contactEmail: input.contactEmail ?? null,
    contactPhone: input.contactPhone ?? null,
    contactInfo: input.contactInfo ?? null,
    attachmentUrl: input.attachmentUrl ?? null,
    attachmentType: input.attachmentType ?? null,
    metadata: {
      pageUrl: input.metadata.pageUrl || '',
      userAgent: input.metadata.userAgent || '',
      viewport: input.metadata.viewport || '',
      createdAt: input.metadata.createdAt || now,
    },
    status: input.status ?? 'open',
    internalNotes: '',
    comments: [
      makeComment(
        'Sistema',
        input.sourceLabel ||
          (input.type === 'bug'
            ? 'Ticket de error reportado desde el Storefront.'
            : 'Sugerencia enviada desde el Storefront.'),
        now,
        true
      ),
    ],
    updatedAt: now,
  };
  list.unshift(ticket);
  return ticket;
}

export interface FeedbackListFilters {
  type?: string;
  category?: string;
  status?: string;
  priority?: string;
  q?: string;
}

export function listFeedbackTickets(tenantSlug: string, filters: FeedbackListFilters = {}) {
  const all = getStore(tenantSlug);
  const typeFilter = filters.type?.trim().toLowerCase();
  const categoryFilter = filters.category?.trim().toLowerCase();
  const statusFilter = filters.status?.trim().toLowerCase();
  const priorityFilter = filters.priority?.trim().toLowerCase();
  const q = filters.q?.trim().toLowerCase();

  const items = all.filter((item) => {
    if (typeFilter && typeFilter !== 'all' && item.type !== typeFilter) return false;
    if (categoryFilter && categoryFilter !== 'all' && item.category !== categoryFilter) {
      return false;
    }
    if (statusFilter && statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (priorityFilter && priorityFilter !== 'all' && item.priority !== priorityFilter) {
      return false;
    }
    if (q) {
      const hay = `${item.id} ${item.message} ${item.stepsToReproduce ?? ''} ${item.actualResult ?? ''} ${item.expectedResult ?? ''} ${item.contactInfo ?? ''} ${item.assignee}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const counts = {
    total: all.length,
    open: all.filter((t) => t.status === 'open').length,
    inProgress: all.filter((t) => t.status === 'in_progress').length,
    resolved: all.filter((t) => t.status === 'resolved').length,
    closed: all.filter((t) => t.status === 'closed').length,
    bugs: all.filter((t) => t.type === 'bug').length,
    feedback: all.filter((t) => t.type === 'feedback').length,
  };

  return { items, counts };
}

export function updateFeedbackTicket(
  tenantSlug: string,
  ticketId: string,
  patch: {
    status?: FeedbackStatus;
    priority?: FeedbackPriority;
    assignee?: string;
    internalNotes?: string;
    actor?: string;
  }
): FeedbackTicket | null {
  const list = getStore(tenantSlug);
  const idx = list.findIndex((t) => t.id === ticketId);
  if (idx < 0) return null;

  const current = list[idx];
  const now = new Date().toISOString();
  const actor = patch.actor?.trim() || 'Equipo BM';
  const nextComments = [...current.comments];

  if (patch.status && patch.status !== current.status) {
    nextComments.push(
      makeComment(
        actor,
        `Cambió el estado de ${FEEDBACK_STATUS_LABELS[current.status]} a ${FEEDBACK_STATUS_LABELS[patch.status]}.`,
        now,
        true
      )
    );
  }

  if (patch.priority && patch.priority !== current.priority) {
    nextComments.push(
      makeComment(
        actor,
        `Cambió la prioridad de ${FEEDBACK_PRIORITY_LABELS[current.priority]} a ${FEEDBACK_PRIORITY_LABELS[patch.priority]}.`,
        now,
        true
      )
    );
  }

  const normalizedAssignee =
    patch.assignee !== undefined ? patch.assignee.trim() || 'Sin asignar' : current.assignee;
  if (patch.assignee !== undefined && normalizedAssignee !== current.assignee) {
    nextComments.push(
      makeComment(actor, `Reasignó el ticket a ${normalizedAssignee}.`, now, true)
    );
  }

  const updated: FeedbackTicket = {
    ...current,
    status: patch.status ?? current.status,
    priority: patch.priority ?? current.priority,
    assignee: normalizedAssignee,
    internalNotes: patch.internalNotes !== undefined ? patch.internalNotes : current.internalNotes,
    comments: nextComments,
    updatedAt: now,
  };
  list[idx] = updated;
  return updated;
}

export function addFeedbackComment(
  tenantSlug: string,
  ticketId: string,
  input: { author?: string; text: string }
): FeedbackTicket | null {
  const list = getStore(tenantSlug);
  const idx = list.findIndex((t) => t.id === ticketId);
  if (idx < 0) return null;

  const current = list[idx];
  const now = new Date().toISOString();
  const comment = makeComment(
    input.author?.trim() || 'Equipo BM',
    input.text.trim(),
    now,
    false
  );

  const updated: FeedbackTicket = {
    ...current,
    comments: [...current.comments, comment],
    updatedAt: now,
  };
  list[idx] = updated;
  return updated;
}

export function deleteFeedbackTicket(tenantSlug: string, ticketId: string): boolean {
  const list = getStore(tenantSlug);
  const idx = list.findIndex((t) => t.id === ticketId);
  if (idx < 0) return false;
  list.splice(idx, 1);
  return true;
}

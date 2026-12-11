import type { NextFunction, Request, Response } from 'express';
import type {
  BugContextArea,
  FeedbackCategory,
  FeedbackPriority,
  FeedbackStatus,
  FeedbackType,
} from '../../../shared/types/feedback.js';
import {
  addFeedbackComment,
  createFeedbackTicket,
  deleteFeedbackTicket,
  listFeedbackTickets,
  updateFeedbackTicket,
} from '../../db/feedbackStore.js';
import { AppError } from '../../middlewares/errorHandler.js';

const VALID_STATUSES = new Set<FeedbackStatus>(['open', 'in_progress', 'resolved', 'closed']);
const VALID_PRIORITIES = new Set<FeedbackPriority>(['low', 'medium', 'high', 'urgent']);
const VALID_CATEGORIES = new Set<FeedbackCategory>([
  'sitio_web',
  'tienda',
  'soporte',
  'venta',
  'devolucion',
  'error_sistema',
  'otro',
]);
const VALID_BUG_AREAS = new Set<BugContextArea>([
  'catalogo_producto',
  'carrito_checkout',
  'busqueda_filtros',
  'cuenta_pedidos',
  'otro',
]);

export function getAdminFeedback(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const result = listFeedbackTickets(req.tenant.slug, {
      type: typeof req.query.type === 'string' ? req.query.type : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      priority: typeof req.query.priority === 'string' ? req.query.priority : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export function createAdminFeedback(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const type: FeedbackType = body.type === 'feedback' ? 'feedback' : 'bug';
    const message = typeof body.message === 'string' ? body.message.trim() : '';

    if (!message) {
      throw new AppError(400, 'MESSAGE_REQUIRED', 'Describe brevemente el ticket antes de crearlo.');
    }

    const rawCategory = String(body.category ?? (type === 'bug' ? 'error_sistema' : 'sitio_web')) as FeedbackCategory;
    const category: FeedbackCategory = VALID_CATEGORIES.has(rawCategory)
      ? rawCategory
      : type === 'bug'
        ? 'error_sistema'
        : 'otro';

    const rawBugArea = String(body.bugArea ?? '') as BugContextArea;
    const bugArea: BugContextArea | null =
      type === 'bug' && VALID_BUG_AREAS.has(rawBugArea) ? rawBugArea : null;

    const rawPriority = String(body.priority ?? (type === 'bug' ? 'high' : 'medium')) as FeedbackPriority;
    const priority: FeedbackPriority = VALID_PRIORITIES.has(rawPriority)
      ? rawPriority
      : type === 'bug'
        ? 'high'
        : 'medium';

    const rawStatus = String(body.status ?? 'open') as FeedbackStatus;
    const status: FeedbackStatus = VALID_STATUSES.has(rawStatus) ? rawStatus : 'open';

    const ticket = createFeedbackTicket(req.tenant.slug, {
      type,
      category,
      bugArea,
      priority,
      status,
      assignee: typeof body.assignee === 'string' ? body.assignee : 'Sin asignar',
      message,
      actualResult: type === 'bug' ? message : null,
      stepsToReproduce:
        typeof body.stepsToReproduce === 'string' && body.stepsToReproduce.trim()
          ? body.stepsToReproduce.trim()
          : null,
      expectedResult:
        typeof body.expectedResult === 'string' && body.expectedResult.trim()
          ? body.expectedResult.trim()
          : null,
      metadata: {
        pageUrl: typeof body.pageUrl === 'string' ? body.pageUrl.trim() : '',
        userAgent: 'Business Manager (interno)',
        viewport: '',
      },
      sourceLabel: 'Ticket interno creado desde el Business Manager.',
    });

    res.status(201).json({ ticket });
  } catch (error) {
    next(error);
  }
}

export function patchAdminFeedback(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const id = req.params.id;
    const body = (req.body ?? {}) as {
      status?: string;
      priority?: string;
      assignee?: string;
      internalNotes?: string;
      actor?: string;
    };

    let nextStatus: FeedbackStatus | undefined;
    if (body.status !== undefined) {
      if (!VALID_STATUSES.has(body.status as FeedbackStatus)) {
        throw new AppError(400, 'INVALID_STATUS', 'Estado de ticket inválido');
      }
      nextStatus = body.status as FeedbackStatus;
    }

    let nextPriority: FeedbackPriority | undefined;
    if (body.priority !== undefined) {
      if (!VALID_PRIORITIES.has(body.priority as FeedbackPriority)) {
        throw new AppError(400, 'INVALID_PRIORITY', 'Prioridad de ticket inválida');
      }
      nextPriority = body.priority as FeedbackPriority;
    }

    const updated = updateFeedbackTicket(req.tenant.slug, id, {
      status: nextStatus,
      priority: nextPriority,
      assignee: typeof body.assignee === 'string' ? body.assignee : undefined,
      internalNotes: typeof body.internalNotes === 'string' ? body.internalNotes : undefined,
      actor: typeof body.actor === 'string' ? body.actor : undefined,
    });

    if (!updated) {
      throw new AppError(404, 'TICKET_NOT_FOUND', `No existe el ticket ${id}`);
    }

    res.json({ ticket: updated });
  } catch (error) {
    next(error);
  }
}

export function postAdminFeedbackComment(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const id = req.params.id;
    const body = (req.body ?? {}) as { author?: string; text?: string };
    const text = typeof body.text === 'string' ? body.text.trim() : '';

    if (!text) {
      throw new AppError(400, 'COMMENT_REQUIRED', 'Escribe un comentario antes de enviar.');
    }

    const updated = addFeedbackComment(req.tenant.slug, id, {
      author: typeof body.author === 'string' ? body.author : 'Equipo BM',
      text,
    });

    if (!updated) {
      throw new AppError(404, 'TICKET_NOT_FOUND', `No existe el ticket ${id}`);
    }

    res.status(201).json({ ticket: updated });
  } catch (error) {
    next(error);
  }
}

export function removeAdminFeedback(req: Request, res: Response, next: NextFunction): void {
  try {
    if (!req.tenant) throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    const deleted = deleteFeedbackTicket(req.tenant.slug, req.params.id);
    if (!deleted) {
      throw new AppError(404, 'TICKET_NOT_FOUND', `No existe el ticket ${req.params.id}`);
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (error) {
    next(error);
  }
}

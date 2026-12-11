export type FeedbackType = 'feedback' | 'bug';

export type FeedbackCategory =
  | 'sitio_web'
  | 'tienda'
  | 'soporte'
  | 'venta'
  | 'devolucion'
  | 'error_sistema'
  | 'otro';

export type BugContextArea =
  | 'catalogo_producto'
  | 'carrito_checkout'
  | 'busqueda_filtros'
  | 'cuenta_pedidos'
  | 'otro';

export type FeedbackStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export type FeedbackPriority = 'low' | 'medium' | 'high' | 'urgent';

export type FeedbackAttachmentType = 'image' | 'video';

export interface FeedbackComment {
  id: string;
  author: string;
  text: string;
  createdAt: string;
  isSystemEvent?: boolean;
}

export interface FeedbackMetadata {
  pageUrl: string;
  userAgent: string;
  viewport: string;
  createdAt: string;
}

export interface FeedbackTicket {
  id: string;
  tenant: string;
  type: FeedbackType;
  category: FeedbackCategory;
  bugArea?: BugContextArea | null;
  priority: FeedbackPriority;
  assignee: string;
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
  metadata: FeedbackMetadata;
  status: FeedbackStatus;
  internalNotes: string;
  comments: FeedbackComment[];
  updatedAt: string;
}

export const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  sitio_web: 'Sitio web',
  tienda: 'Tienda / Productos',
  soporte: 'Soporte',
  venta: 'Servicio de venta',
  devolucion: 'Devoluciones',
  error_sistema: 'Error de sistema',
  otro: 'Otro',
};

export const BUG_AREA_LABELS: Record<BugContextArea, string> = {
  catalogo_producto: 'Producto',
  carrito_checkout: 'Carrito / Pago',
  busqueda_filtros: 'Búsqueda',
  cuenta_pedidos: 'Cuenta',
  otro: 'Otro',
};

export const FEEDBACK_STATUS_LABELS: Record<FeedbackStatus, string> = {
  open: 'Abierto',
  in_progress: 'En revisión',
  resolved: 'Resuelto',
  closed: 'Cerrado',
};

export const FEEDBACK_PRIORITY_LABELS: Record<FeedbackPriority, string> = {
  urgent: 'Urgente',
  high: 'Alta',
  medium: 'Media',
  low: 'Baja',
};

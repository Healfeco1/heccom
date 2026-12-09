/**
 * Engine skeleton para notificaciones de pedidos nuevos (Email, Web Push y enlace WhatsApp prellenado).
 */
export class NotificationEngine {
  public buildWhatsAppOrderUrl(phone: string, message: string): string {
    const cleanPhone = phone.replace(/[^\d]/g, '');
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
  }

  public async notifyNewOrder(_tenantId: string, _orderId: string): Promise<void> {
    // Implementación en fases posteriores (Email + Web Push)
  }
}

export const notificationEngine = new NotificationEngine();

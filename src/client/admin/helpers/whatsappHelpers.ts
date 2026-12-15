export interface PaymentReminderParams {
  customerName: string;
  orderNumber: string;
  formattedTotal: string;
  storeName: string;
}

/**
 * Construye el mensaje amable de recordatorio de pago pendiente.
 */
export function buildPaymentReminderMessage(params: PaymentReminderParams): string {
  const name = params.customerName.trim() || 'cliente';
  const store = params.storeName.trim() || 'nuestra tienda';
  return (
    `Hola ${name}, te saludamos de ${store}. ` +
    `Te recordamos que tu pedido #${params.orderNumber} por ${params.formattedTotal} ` +
    `se encuentra pendiente de pago. ` +
    `Cuando realices tu pago o si necesitas ayuda, respóndenos por aquí y con gusto te apoyamos.`
  );
}

/**
 * Normaliza un número telefónico (agrega prefijo 52 si son 10 dígitos locales de México)
 * y genera la URL `https://wa.me/...` con el recordatorio prellenado.
 */
export function buildPaymentReminderWhatsAppUrl(
  params: PaymentReminderParams & { phone: string }
): string {
  const digits = params.phone.replace(/[^\d]/g, '');
  const normalizedPhone = digits.length === 10 ? `52${digits}` : digits;
  const text = buildPaymentReminderMessage(params);
  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(text)}`;
}

/**
 * Formatea el conteo de unidades vendidas al estilo Mercado Libre:
 * - 0 (o inválido) -> null (no mostrar nada)
 * - 1 -> "1 vendido"
 * - 2..49 -> "X vendidos"
 * - 50..99 -> "+50 vendidos"
 * - 100..249 -> "+100 vendidos"
 * - 250..499 -> "+250 vendidos"
 * - 500..999 -> "+500 vendidos"
 * - >= 1000 -> "+1 mil vendidos", "+10 mil vendidos", etc.
 */
export function formatSoldCount(count: number | null | undefined): string | null {
  if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0) {
    return null;
  }

  const n = Math.floor(count);
  if (n === 1) return '1 vendido';
  if (n < 50) return `${n} vendidos`;
  if (n < 100) return '+50 vendidos';
  if (n < 250) return '+100 vendidos';
  if (n < 500) return '+250 vendidos';
  if (n < 1000) return '+500 vendidos';

  const thousands = Math.floor(n / 1000);
  return `+${thousands} mil vendidos`;
}

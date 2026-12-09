/** Presentación de atributos de variación (color, talla, sabor, presentación, tamaño). */

export const ATTRIBUTE_ORDER = ['color', 'talla', 'sabor', 'presentacion', 'tamano'];

const ATTRIBUTE_LABELS: Record<string, string> = {
  color: 'Color',
  talla: 'Talla',
  sabor: 'Sabor',
  presentacion: 'Presentación',
  tamano: 'Tamaño',
};

export const COLOR_HEX: Record<string, string> = {
  negro: '#111827',
  blanco: '#f9fafb',
  amarillo: '#fde68a',
  rosa: '#f472b6',
  vino: '#7f1d1d',
  'azul-marino': '#1e3a8a',
  'verde-salvia': '#84a98c',
  morado: '#7c3aed',
  gris: '#9ca3af',
  lila: '#c4b5fd',
  coral: '#fb7185',
  arena: '#d6c3a3',
};

export function getAttributeLabel(name: string): string {
  return ATTRIBUTE_LABELS[name] ?? name.charAt(0).toUpperCase() + name.slice(1);
}

export function getAttributeDisplayType(name: string): 'swatch' | 'button' {
  return name === 'color' ? 'swatch' : 'button';
}

export function getColorHex(value: string): string {
  return COLOR_HEX[value] ?? '#d1d5db';
}

export function formatAttributeValue(name: string, value: string): string {
  if (name === 'talla') return value.toUpperCase();
  const spaced = value.replace(/-/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function sortAttributeNames(names: string[]): string[] {
  return [...names].sort((a, b) => {
    const ia = ATTRIBUTE_ORDER.indexOf(a);
    const ib = ATTRIBUTE_ORDER.indexOf(b);
    if (ia === -1 && ib === -1) return a.localeCompare(b);
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
}

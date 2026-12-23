// Ventanas y balconeras: cómo abren (abatible, oscilobatiente o corredera), cuántas hojas tienen y la
// persiana, montada en la propia ventana (el cajón arriba, dentro del hueco): abierta, entreabierta o
// cerrada, y de qué color. Aquí está el reparto de las hojas, que usan igual el plano y el 3D.

import type { Opening, Shutter, ShutterPosition, WindowType } from './types';

export const WINDOW_TYPES: { id: WindowType; label: string; hint: string }[] = [
  { id: 'abatible', label: 'Abatible', hint: 'Las hojas giran hacia dentro sobre las bisagras de un lado.' },
  { id: 'oscilobatiente', label: 'Oscilobatiente', hint: 'Abre como la abatible y además bascula hacia dentro por arriba, para ventilar.' },
  { id: 'corredera', label: 'Corredera', hint: 'Las hojas se deslizan por dos carriles, una por delante de la otra.' },
];

export const SHUTTER_POSITIONS: { id: ShutterPosition; label: string }[] = [
  { id: 'abierta', label: 'Abierta' },
  { id: 'entreabierta', label: 'Entreabierta' },
  { id: 'cerrada', label: 'Cerrada' },
];

export const SHUTTER_COLORS: { label: string; color: string }[] = [
  { label: 'Blanco', color: '#f1f0ec' },
  { label: 'Crema', color: '#e6dcc3' },
  { label: 'Gris plata', color: '#b8bcbf' },
  { label: 'Gris antracita', color: '#4a4f54' },
  { label: 'Negro', color: '#2a2c2f' },
  { label: 'Marrón', color: '#6b4a33' },
  { label: 'Madera', color: '#b0814f' },
  { label: 'Verde', color: '#4f6650' },
];

/** Color de la persiana si no se elige otro: blanco. */
export const SHUTTER_DEFAULT = SHUTTER_COLORS[0].color;
/** Color del marco y las hojas de las ventanas (PVC blanco). */
export const WINDOW_FRAME = '#f4f4f1';

export const MAX_LEAVES = 4;

export const windowType = (o: Pick<Opening, 'windowType'>): WindowType => o.windowType ?? 'abatible';

/** Hojas que tiene una ventana sin elegirlas: una si es estrecha (menos de 90 cm), dos si no; la corredera, dos. */
export const defaultLeaves = (type: WindowType, width: number): number => (type === 'corredera' || width >= 90 ? 2 : 1);

/** Número de hojas de una ventana, de 1 a 4; la corredera tiene al menos 2. */
export function leafCount(o: Pick<Opening, 'windowType' | 'leaves' | 'width'>): number {
  const type = windowType(o);
  const n = Math.min(MAX_LEAVES, Math.max(1, Math.round(o.leaves ?? defaultLeaves(type, o.width))));
  return type === 'corredera' ? Math.max(2, n) : n;
}

/**
 * Una hoja, de t0 a t1 a lo ancho del hueco (desde su principio). Las abatibles giran sobre `hinge`
 * (el lado de sus bisagras); `handle` dice si lleva la manilla (las sueltas y la principal de cada
 * pareja) y `tilt`, si además bascula (la oscilobatiente). Las correderas van en un carril: 0 el de
 * dentro, 1 el de fuera.
 */
export interface WindowLeaf {
  t0: number;
  t1: number;
  hinge: 'start' | 'end' | null;
  handle: boolean;
  tilt: boolean;
  track: 0 | 1 | null;
}

/** Lo que se solapan dos hojas correderas vecinas, como mucho. */
export const SLIDE_OVERLAP = 4;

/**
 * Hojas de una ventana a lo largo de `width` (por defecto, su ancho). Las abatibles y oscilobatientes
 * son iguales y van por parejas que cierran una contra otra: con 1, sobre el lado de `hinge`; con 2,
 * cada una en su jamba; con 3, las de los lados en su jamba y la del centro, sobre el lado de
 * `hinge`; con 4, dos parejas. Las correderas se reparten el ancho solapándose, en carriles alternos.
 */
export function windowLeaves(o: Pick<Opening, 'windowType' | 'leaves' | 'width' | 'hinge'>, width = o.width): WindowLeaf[] {
  const type = windowType(o);
  const n = leafCount(o);
  if (type === 'corredera') {
    const overlap = Math.min(SLIDE_OVERLAP, width / (4 * n));
    const lw = (width + overlap * (n - 1)) / n;
    return Array.from({ length: n }, (_, i) => ({ t0: i * (lw - overlap), t1: i * (lw - overlap) + lw, hinge: null, handle: i === 0 || i === n - 1, tilt: false, track: (i % 2) as 0 | 1 }));
  }
  const side = o.hinge === 'b' ? 'end' : 'start';
  const hinges: ('start' | 'end')[] = n === 1 ? [side] : n === 2 ? ['start', 'end'] : n === 3 ? ['start', side, 'end'] : ['start', 'end', 'start', 'end'];
  const lw = width / n;
  const leaves: WindowLeaf[] = hinges.map((hinge, i) => ({ t0: i * lw, t1: (i + 1) * lw, hinge, handle: true, tilt: false, track: null }));
  // En cada pareja, la manilla va en la segunda (la que cierra encima).
  for (let i = 0; i + 1 < n; i++) if (leavesMeet(leaves, i)) leaves[i].handle = false;
  for (const l of leaves) l.tilt = l.handle && type === 'oscilobatiente';
  return leaves;
}

/** ¿Cierran una contra otra la hoja i y la siguiente (sin montante entre ellas)? */
export const leavesMeet = (leaves: WindowLeaf[], i: number): boolean => leaves[i]?.hinge === 'start' && leaves[i + 1]?.hinge === 'end';

/** Lo que baja la persiana: 0 recogida, 0,5 a media altura, 1 bajada del todo. */
export const shutterDown = (s: Shutter): number => (s.position === 'cerrada' ? 1 : s.position === 'entreabierta' ? 0.5 : 0);

const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

/** Lo de la ventana leído de un fichero: solo lo que tiene sentido (en las puertas, nada). */
export function cleanWindow(o: Record<string, unknown>): Pick<Opening, 'windowType' | 'leaves' | 'shutter' | 'inside'> {
  const out: Pick<Opening, 'windowType' | 'leaves' | 'shutter' | 'inside'> = {};
  if (WINDOW_TYPES.some((t) => t.id === o.windowType)) out.windowType = o.windowType as WindowType;
  if (typeof o.leaves === 'number' && Number.isInteger(o.leaves) && o.leaves >= 1 && o.leaves <= MAX_LEAVES) out.leaves = o.leaves;
  const s = o.shutter as Record<string, unknown> | undefined;
  if (s && typeof s === 'object') {
    const position = SHUTTER_POSITIONS.some((p) => p.id === s.position) ? (s.position as ShutterPosition) : 'abierta';
    out.shutter = { position, ...(isColor(s.color) ? { color: s.color } : {}) };
  }
  if (o.inside === 1 || o.inside === -1) out.inside = o.inside;
  return out;
}

/** Descripción para el presupuesto y los avisos: «abatible de 2 hojas, con persiana». */
export function windowDescription(o: Pick<Opening, 'windowType' | 'leaves' | 'width' | 'shutter'>): string {
  const n = leafCount(o);
  const type = WINDOW_TYPES.find((t) => t.id === windowType(o))!.label.toLowerCase();
  return `${type} de ${n} ${n === 1 ? 'hoja' : 'hojas'}${o.shutter ? ', con persiana' : ''}`;
}

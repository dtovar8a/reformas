// Aspecto de las puertas: diseño y color de la hoja, manilla y su acabado, y si está abierta,
// entreabierta o cerrada. Cada puerta toma lo que no tenga de los acabados generales (Superficies ›
// General) y, si tampoco está allí, lo de serie.

import type { DoorHandle, DoorLook, DoorStyle, HandleFinish, Opening, OpeningKind, Plan } from './types';

export const DOOR_STYLES: { id: DoorStyle; label: string; hint: string }[] = [
  { id: 'lisa', label: 'Lisa', hint: 'Hoja lisa, sin nada.' },
  { id: 'rayas-v', label: 'Rayas verticales', hint: 'Ranuras de arriba abajo, cada 11 cm más o menos.' },
  { id: 'rayas-h', label: 'Rayas horizontales', hint: 'Ranuras de lado a lado, cada 20 cm más o menos.' },
  { id: 'clasica', label: 'Clásica, de plafones', hint: 'Cuatro plafones con su moldura (dos en las hojas estrechas).' },
  { id: 'cristal', label: 'Vidriera', hint: 'Cristal en los dos tercios de arriba y un plafón abajo.' },
  { id: 'franja', label: 'Franja de cristal', hint: 'Hoja lisa con una franja vertical de cristal.' },
  { id: 'granero', label: 'Granero', hint: 'Tablas verticales con marco, travesaños y cruces en Z.' },
  { id: 'industrial', label: 'Industrial', hint: 'Cristal con cuadrícula de perfiles, mejor en negro.' },
];

export const DOOR_HANDLES: { id: DoorHandle; label: string }[] = [
  { id: 'manilla', label: 'Manilla con roseta' },
  { id: 'placa', label: 'Manilla con placa' },
  { id: 'pomo', label: 'Pomo' },
  { id: 'tirador', label: 'Tirador largo' },
  { id: 'unero', label: 'Uñero (sin tirador)' },
];

export const HANDLE_FINISHES: { id: HandleFinish; label: string }[] = [
  { id: 'inox', label: 'Acero inoxidable' },
  { id: 'negro', label: 'Negro mate' },
  { id: 'laton', label: 'Latón' },
  { id: 'cromo', label: 'Cromo brillo' },
];

export const DOOR_COLORS: { label: string; color: string }[] = [
  { label: 'Blanco', color: '#f4f2ee' },
  { label: 'Marfil', color: '#ece4d2' },
  { label: 'Gris perla', color: '#d5d3ce' },
  { label: 'Gris antracita', color: '#4a4f54' },
  { label: 'Negro', color: '#2a2c2f' },
  { label: 'Roble', color: '#c39a6b' },
  { label: 'Nogal', color: '#6f4a31' },
  { label: 'Verde salvia', color: '#a9b8a0' },
  { label: 'Azul noche', color: '#2e4566' },
];

/** Lo de serie: hoja lisa del color del tema, manilla con roseta de acero. */
export const DOOR_DEFAULT = { style: 'lisa', handle: 'manilla', handleFinish: 'inox' } as const satisfies DoorLook;

/** Aspecto con todo decidido (el color puede faltar: el del tema). */
export type DoorLookFull = { style: DoorStyle; handle: DoorHandle; handleFinish: HandleFinish; color?: string };

/** Puertas con hoja (las de paso no tienen; las ventanas no son puertas). */
export const hasLeaf = (kind: OpeningKind): boolean => kind === 'abatible' || kind === 'doble' || kind === 'corredera' || kind === 'empotrada';

export const isSliding = (kind: OpeningKind): boolean => kind === 'corredera' || kind === 'empotrada';

/**
 * Puerta que toma lo de General: todas las que tienen hoja menos la doble exterior acristalada, que es
 * carpintería exterior (como las ventanas). Esa solo usa lo que se le ponga a ella.
 */
export const takesGeneral = (o: Opening): boolean => hasLeaf(o.kind) && !(o.kind === 'doble' && o.exterior);

/**
 * Aspecto de una puerta: lo suyo, lo de General y lo de serie, por este orden. En las correderas y las
 * empotradas, las manillas y los pomos se cambian por un uñero (no dejarían correr la hoja; en la
 * empotrada, tampoco el tirador).
 */
export function doorLook(plan: Plan, o: Opening): DoorLookFull {
  const general = takesGeneral(o) ? plan.general?.door : undefined;
  const pick = <K extends keyof DoorLook>(k: K) => o.look?.[k] ?? general?.[k];
  const color = pick('color');
  let handle = pick('handle') ?? DOOR_DEFAULT.handle;
  // La empotrada se esconde en el muro: ni siquiera un tirador.
  if ((isSliding(o.kind) && handle !== 'tirador') || o.kind === 'empotrada') handle = 'unero';
  return { style: pick('style') ?? DOOR_DEFAULT.style, handle, handleFinish: pick('handleFinish') ?? DOOR_DEFAULT.handleFinish, ...(color ? { color } : {}) };
}

/** Cuánto está cerrada la hoja: 0 abierta, 0,5 entreabierta, 1 cerrada. */
export const doorClosed = (o: Opening): number => (o.position === 'cerrada' ? 1 : o.position === 'entreabierta' ? 0.5 : 0);

/** Ángulo de apertura de una hoja abatible, en grados: 90 abierta, 40 entreabierta, 0 cerrada. */
export const doorAngle = (o: Opening): number => (o.position === 'cerrada' ? 0 : o.position === 'entreabierta' ? 40 : 90);

const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

/** Aspecto leído de un fichero: solo lo que tiene sentido. */
export function cleanDoorLook(input: unknown): DoorLook | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const s = input as Record<string, unknown>;
  const out: DoorLook = {};
  if (DOOR_STYLES.some((x) => x.id === s.style)) out.style = s.style as DoorStyle;
  if (isColor(s.color)) out.color = s.color;
  if (DOOR_HANDLES.some((x) => x.id === s.handle)) out.handle = s.handle as DoorHandle;
  if (HANDLE_FINISHES.some((x) => x.id === s.handleFinish)) out.handleFinish = s.handleFinish as HandleFinish;
  return Object.keys(out).length ? out : undefined;
}

/** Quita lo vacío de un aspecto (para guardarlo sin claves sueltas); sin nada, undefined. */
export function compactLook(look: DoorLook): DoorLook | undefined {
  const out: DoorLook = {};
  for (const [k, v] of Object.entries(look) as [keyof DoorLook, string | undefined][]) if (v) (out as Record<string, string>)[k] = v;
  return Object.keys(out).length ? out : undefined;
}

// Catálogo de muebles precargados. Cada mueble se dibuja con unas pocas primitivas en 2D (símbolo de
// plano) y en 3D (cajas, cilindros y bolas, como en el artefacto), calculadas a partir de sus medidas,
// así que se pueden cambiar ancho, fondo y alto sin deformar los detalles. Las primitivas y sus
// coordenadas están en parts.ts; las piezas con detalle (frentes, tiradores, cojines, módulos de
// cocina…), en build.ts; los complementos (plantas, cuadros, espejos, relojes, lámparas…), en decor.ts.

import { furnitureAxes, restElevation, snapFurniture, type FurnitureSnap } from '../model/furniture';
import { ceilingAt } from '../model/rooms';
import type { FigureKind } from '../model/figures';
import type { FigureLook, Furniture, Id, Plan, Vec } from '../model/types';
import {
  barV,
  baseUnit,
  bedParts,
  bidetParts,
  books,
  caseUnit,
  chairParts,
  chaiseSofa,
  cornerKitchen,
  fball,
  fcylE,
  fire,
  islandParts,
  jars,
  kitchenware,
  legsAt,
  shift,
  swapXY,
  tableParts,
  tallUnit,
  tap,
  toiletParts,
  upholstered,
  vanity,
  wallUnit,
  wardrobe,
  washerParts,
} from './build';
import { DECOR } from './decor';
import { FIGURES } from './figures';
import { box, cbox, circle, ellipse, fbox, fcyl, fdisc, frod, lim, line, rect, type Fin, type Part, type Prim } from './parts';

export type { Fill, Fin, Mat, Part, Prim } from './parts';

export type Category = 'salon' | 'comedor' | 'dormitorio' | 'cocina' | 'bano' | 'trabajo' | 'plantas' | 'deco' | 'espejos' | 'luz' | 'habitantes' | 'otros';

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'salon', label: 'Salón' },
  { id: 'comedor', label: 'Comedor' },
  { id: 'dormitorio', label: 'Dormitorio' },
  { id: 'cocina', label: 'Cocina' },
  { id: 'bano', label: 'Baño' },
  { id: 'trabajo', label: 'Trabajo' },
  { id: 'plantas', label: 'Plantas' },
  { id: 'deco', label: 'Decoración' },
  { id: 'espejos', label: 'Espejos' },
  { id: 'luz', label: 'Iluminación' },
  { id: 'habitantes', label: 'Habitantes' },
  { id: 'otros', label: 'Otros' },
];

/**
 * Lo que un mueble colocado aporta a su dibujo además de las medidas: su altura (las piernas de quien
 * está sentado bajan hasta el suelo) y el aspecto de los habitantes.
 */
export interface Placed {
  elevation: number;
  figure?: FigureLook;
  options?: Record<string, string>;
}

/** Opción que se elige en el panel para un mueble del catálogo: la mampara de un plato de ducha. */
export interface ItemOption {
  key: string;
  label: string;
  /** Valores posibles; el primero es el de serie. */
  values: { id: string; label: string }[];
}

/** Valor elegido de una opción del mueble, o el de serie si no hay ninguno (o no es uno de los suyos). */
export function optionOf(item: Pick<CatalogItem, 'options'>, f: Placed | undefined, key: string): string {
  const opt = item.options?.find((o) => o.key === key);
  if (!opt) return '';
  const v = f?.options?.[key];
  return v && opt.values.some((x) => x.id === v) ? v : opt.values[0].id;
}

export interface CatalogItem {
  id: string;
  name: string;
  cat: Category;
  /** Otras categorías en las que sale también en el catálogo: los espejos de baño, en Baño. */
  also?: Category[];
  /** Medidas por defecto en cm. */
  w: number;
  d: number;
  h: number;
  /** Altura a la que se cuelga (muebles altos, campana). */
  z0?: number;
  /**
   * Mueble de rincón en L, con un brazo en la trasera y otro en el costado izquierdo: al encajarlo en
   * una esquina con la pared a la derecha se refleja solo.
   */
  corner?: true;
  /**
   * Se pone atravesando un muro o una separación, con una cara a cada lado (chimeneas de doble cara):
   * el imán lo centra en el muro, no avisa de que se mete en él ni de que ocupa un paso, y en 3D quita el
   * muro en su ancho y su alto (su cuerpo ocupa ese trozo y el hogar se ve de lado a lado).
   */
  through?: true;
  /**
   * Altura de lo que se mete debajo de otros muebles, para decidir qué tapa a qué en el plano: el asiento
   * de una silla, que queda bajo el tablero de la mesa aunque el respaldo sea más alto. Sin ella, el alto.
   */
  top?(h: number): number;
  /**
   * Altura sobre la que se posan los complementos pequeños, si no es el alto: el colchón de una cama,
   * el asiento de un sofá, la repisa de una chimenea.
   */
  surface?(h: number): number;
  /**
   * Complemento pequeño (una maceta, una lámpara de mesa, unos libros): al colocarlo o moverlo se posa
   * encima del mueble que tenga debajo.
   */
  rests?: true;
  /** Habitante (persona o mascota): se dibuja según su aspecto y se sienta o se tumba en los muebles. */
  figure?: FigureKind;
  /**
   * Va en el techo (ojos de buey, focos, lámparas de techo): se pone donde se suelte, sin imán a las
   * paredes pero alineado con las otras luces del techo, y siempre pegado al techo de la estancia (o al
   * falso techo): su alto es lo que cuelga.
   */
  ceiling?: true;
  /**
   * Tamaños de serie, para elegirlos de un toque en el panel (las teles, por pulgadas; los ojos de buey,
   * por diámetro, con el fondo `d`). Al cambiar de tamaño, lo colgado deja el centro a la misma altura y
   * lo del techo sigue pegado al techo.
   */
  sizes?: { label: string; w: number; h: number; d?: number }[];
  /** Nota para el panel, con las medidas que tenga (la diagonal de una tele, la capacidad de un calentador). */
  info?(w: number, d: number, h: number, f?: Placed): string;
  /** Opciones para elegir en el panel (tipo de mampara, color de los perfiles); el mueble guarda lo elegido. */
  options?: ItemOption[];
  /**
   * Medidas que dan las opciones elegidas (la capacidad y la colocación de un calentador): al cambiar una
   * opción en el panel, el mueble toma estas medidas (ver `refit`). Las de serie, w, d y h, son las de
   * sus opciones de serie.
   */
  fit?(f?: Placed): { w: number; d: number; h: number };
  plan(w: number, d: number, f?: Placed): Prim[];
  body(w: number, d: number, h: number, f?: Placed): Part[];
}

// ---------------------------------------------------------------------------
// Ayudas

/** Colocación y capacidad del calentador de agua (un termo eléctrico). */
const HEATER_OPTIONS: ItemOption[] = [
  {
    key: 'colocacion',
    label: 'Colocación',
    values: [
      { id: 'vertical', label: 'Vertical' },
      { id: 'horizontal', label: 'Horizontal' },
    ],
  },
  {
    key: 'capacidad',
    label: 'Capacidad',
    values: [
      { id: '80', label: '80 litros' },
      { id: '100', label: '100 litros' },
      { id: '120', label: '120 litros' },
      { id: '150', label: '150 litros' },
    ],
  },
];

/**
 * Depósito de cada capacidad, en cm: diámetro y largo, como los termos eléctricos de catálogo (los de 120
 * y 150 litros, más gruesos, para no pasar de 1,2 m de largo).
 */
const HEATER_TANKS: Record<string, { dia: number; len: number }> = {
  '80': { dia: 45, len: 76 },
  '100': { dia: 45, len: 91 },
  '120': { dia: 50, len: 98 },
  '150': { dia: 50, len: 118 },
};
/** Lo que se separa de la pared (las garras), lo que asoma por delante el termostato y lo que bajan las tomas. */
const HEATER_GAP = 3;
const HEATER_FRONT = 2;
const HEATER_PIPES = 6;

/** Lo elegido en un calentador: si va de pie y su capacidad en litros, con las medidas de su depósito. */
function heaterOf(f?: Placed) {
  const of = (k: string) => optionOf({ options: HEATER_OPTIONS }, f, k);
  const cap = of('capacidad');
  return { vertical: of('colocacion') === 'vertical', cap, ...HEATER_TANKS[cap] };
}

/** Medidas del calentador por su capacidad y su colocación: de pie, el largo del depósito es el alto; tumbado, el ancho. */
function heaterFit(f?: Placed): { w: number; d: number; h: number } {
  const t = heaterOf(f);
  const d = t.dia + HEATER_GAP + HEATER_FRONT;
  return t.vertical ? { w: t.dia, d, h: t.len + HEATER_PIPES } : { w: t.len, d, h: t.dia + HEATER_PIPES };
}

/** Dónde va el depósito del calentador a lo hondo: separado de la pared y con sitio delante para el termostato. */
function heaterDepth(d: number) {
  const gap = Math.min(HEATER_GAP, d * 0.06);
  const ry = Math.max(1, (d - gap - Math.min(HEATER_FRONT, d * 0.04)) / 2);
  return { gap, ry, cy: gap + ry, front: gap + 2 * ry };
}

/**
 * El calentador en el plano, visto desde arriba: de pie, el círculo del depósito con su tapa; tumbado, el
 * depósito con las dos tapas abombadas. Las garras, contra la pared.
 */
function heaterPlan(w: number, d: number, f?: Placed): Prim[] {
  const { gap, ry, cy } = heaterDepth(d);
  if (heaterOf(f).vertical) {
    const rx = w / 2;
    return [rect(rx * 0.6, 0, rx * 0.8, gap + ry * 0.3, { fill: 'dark' }), ellipse(rx, cy, rx, ry), ellipse(rx, cy, rx * 0.55, ry * 0.55, { fill: 'none' })];
  }
  const e = Math.min(6, w * 0.08);
  return [
    ...[0.25, 0.75].map((k) => rect(w * k - 3, 0, 6, gap + ry * 0.3, { fill: 'dark' })),
    rect(0, gap, w, 2 * ry, { r: Math.min(e, ry) }),
    line(e, gap, e, gap + 2 * ry),
    line(w - e, gap, w - e, gap + 2 * ry),
  ];
}

/**
 * El calentador en 3D: depósito blanco con las tapas abombadas, la tapa gris de la resistencia (abajo si
 * va de pie; a la derecha, tumbado), el termostato con su mando en el frente, las garras de la pared y las
 * dos tomas de agua por debajo, con su marca roja (caliente) y azul (fría).
 */
function heaterBody(w: number, d: number, h: number, f?: Placed): Part[] {
  const { gap, ry, cy, front } = heaterDepth(d);
  const pipes = Math.min(HEATER_PIPES, h * 0.12);
  const tank = h - pipes;
  const tapsAt = (xs: [number, number], top: number): Part[] =>
    xs.flatMap((x, i) => [
      fcyl(x, cy, 1.1, 0, top, 'chrome'),
      fcyl(x, cy, 1.5, pipes * 0.5, Math.min(1.2, pipes * 0.2), i ? 'coldMark' : 'hotMark'),
    ]);
  if (heaterOf(f).vertical) {
    const rx = w / 2;
    const dome = Math.min(rx, ry, tank / 4) * 0.35;
    const panel = Math.min(10, tank * 0.12);
    const zp = pipes + 2 * dome + Math.min(3, tank * 0.03);
    return [
      fbox(rx * 0.6, 0, rx * 0.8, gap + ry * 0.3, h - dome - tank * 0.2, tank * 0.1, 'steelDark'),
      fball(rx, cy, rx, ry, pipes, 2 * dome, 'lacquerGrey'),
      fcylE(rx, cy, rx, ry, pipes + dome, tank - 2 * dome, 'lacquer'),
      fball(rx, cy, rx, ry, h - 2 * dome, 2 * dome, 'lacquer'),
      fbox(rx * 0.7, front - 1, rx * 0.6, Math.min(2, d - front + 1), zp, panel, 'lacquerGrey', 0.6),
      fdisc(rx, Math.max(front, d - 1.2), d - Math.max(front, d - 1.2), Math.min(2, rx * 0.15), zp + panel / 2 - Math.min(2, panel / 2), Math.min(4, panel), 'blackMetal'),
      ...tapsAt([rx * 0.7, rx * 1.3], pipes + dome),
    ];
  }
  const e = Math.min(6, w * 0.08);
  const zc = pipes + tank / 2;
  const panel = Math.min(8, tank * 0.25);
  const px = Math.max(e, w - e - 14);
  return [
    ...[0.25, 0.75].map((k) => fbox(w * k - 3, 0, 6, gap + ry * 0.3, pipes + tank * 0.2, tank * 0.6, 'steelDark')),
    fball(e, cy, e, ry, pipes, tank, 'lacquer'),
    frod(e, w - 2 * e, cy, ry, pipes, tank, 'lacquer'),
    fball(w - e, cy, e, ry, pipes, tank, 'lacquerGrey'),
    fbox(px, front - 1, Math.min(10, w - e - px), Math.min(2, d - front + 1), zc - panel / 2, panel, 'lacquerGrey', 0.6),
    fdisc(px + Math.min(5, (w - e - px) / 2), Math.max(front, d - 1.2), d - Math.max(front, d - 1.2), Math.min(2, panel / 4), zc - Math.min(2, panel / 4), Math.min(4, panel / 2), 'blackMetal'),
    ...tapsAt([Math.max(e, w - e - 18), Math.max(e, w - e - 8)], pipes + tank * 0.15),
  ];
}

/** Mampara del plato de ducha y color de sus perfiles. */
const SHOWER_OPTIONS: ItemOption[] = [
  {
    key: 'mampara',
    label: 'Mampara',
    values: [
      { id: 'fija', label: 'Fija, de un panel' },
      { id: 'corredera', label: 'Corredera de dos hojas' },
      { id: 'abatible', label: 'Con puerta abatible' },
      { id: 'esquina', label: 'En esquina, frontal y lateral' },
      { id: 'cortina', label: 'Cortina' },
      { id: 'sin', label: 'Sin mampara' },
    ],
  },
  {
    key: 'perfil',
    label: 'Perfiles',
    values: [
      { id: 'cromo', label: 'Cromados' },
      { id: 'negro', label: 'Negro mate' },
      { id: 'dorado', label: 'Dorados' },
    ],
  },
];
const PROFILE_FIN: Record<string, Fin> = { cromo: 'chrome', negro: 'blackMetal', dorado: 'brass' };

/**
 * La mampara en el plano: el cristal fijo con trazo seguido, lo que se abre o se corre en discontinuo
 * (la cortina, recogida a un lado).
 */
function screenPlan(w: number, d: number, kind: string): Prim[] {
  const glass = (x: number, y: number, len: number, dash = false) => rect(x, y, len, 1.5, { fill: 'glass', dash });
  switch (kind) {
    case 'corredera':
      return [glass(0, d - 2, w * 0.55), glass(w * 0.45, d - 4, w * 0.55, true)];
    case 'abatible': {
      // La puerta, con bisagras junto a la pared de la derecha, barre hacia fuera del plato.
      const L = w * 0.55;
      const arc: [number, number][] = Array.from({ length: 9 }, (_, i) => {
        const t = (i / 8) * (Math.PI / 2);
        return [w - L * Math.cos(t), d + L * Math.sin(t)];
      });
      return [glass(0, d - 2, w * 0.45), glass(w * 0.45, d - 2, L, true), { k: 'poly', pts: [[w, d], ...arc], fill: 'none', dash: true }];
    }
    case 'esquina':
      return [glass(0, d - 2, w * 0.4), glass(w * 0.35, d - 4, w * 0.65 - 2, true), rect(w - 2, 0, 1.5, d - 2, { fill: 'glass' })];
    case 'cortina':
      return [line(0, d - 2.5, w, d - 2.5, true), rect(1, d - 5, w * 0.3, 4, { r: 2 })];
    case 'sin':
      return [];
    default:
      return [glass(0, d - 2, w * 0.55)];
  }
}

/**
 * La mampara en 3D, por dentro del plato (el frente es y = d): cristales de 1 cm, perfiles contra la
 * pared, guía arriba en las correderas, bisagras y tirador en la abatible, barra con la cortina recogida.
 */
function screenBody(w: number, d: number, h: number, kind: string, P: Fin): Part[] {
  const z = 5;
  const top = h - 5;
  const pane = (x: number, y: number, len: number, z0 = z, z1 = top) => box(x, y, len, 1, z0, z1 - z0, 'glass');
  const wallPost = (x: number) => fbox(x, d - 4, 1.5, 4, z, top - z, P);
  const handle = (x: number, y: number) => fbox(x, y, 1.5, 0.6, 85, 35, P, 0.3);
  switch (kind) {
    case 'corredera':
      // Dos hojas que se cruzan; guía arriba y perfiles en las dos paredes.
      return [
        pane(1.5, d - 1.6, w * 0.55 - 1.5, z + 1, top - 5),
        pane(w * 0.45, d - 3.4, w * 0.55 - 1.5, z + 1, top - 5),
        fbox(0, d - 4, w, 4, top - 4, 3, P, 0.5),
        wallPost(0),
        wallPost(w - 1.5),
        handle(w * 0.55 - 6, d - 0.6),
        handle(w * 0.45 + 4.5, d - 4),
      ];
    case 'abatible':
      // Panel fijo y puerta con bisagras en el perfil de la pared y tirador junto al panel.
      return [
        pane(1.5, d - 1.6, w * 0.45 - 2),
        pane(w * 0.45 + 0.5, d - 1.6, w * 0.55 - 2.5, z + 1, top - 1),
        fbox(0, d - 2.5, 1.5, 2.5, z, top - z, P),
        fbox(w - 1.5, d - 2.5, 1.5, 2.5, z, top - z, P),
        fbox(w - 5, d - 2.4, 4, 2.4, z + 20, 7, P, 0.4),
        fbox(w - 5, d - 2.4, 4, 2.4, top - 30, 7, P, 0.4),
        handle(w * 0.45 + 4, d - 0.6),
      ];
    case 'esquina':
      // Frontal con un fijo y una corredera, lateral fijo a la derecha y poste en la esquina.
      return [
        pane(1.5, d - 1.6, w * 0.4),
        pane(w * 0.35, d - 3.4, w * 0.65 - 3.5, z + 1, top - 5),
        box(w - 1.6, 1.5, 1, d - 3.5, z, top - z, 'glass'),
        fbox(0, d - 4, w, 4, top - 4, 3, P, 0.5),
        wallPost(0),
        fbox(w - 2.5, d - 2.5, 2.5, 2.5, z, top - z, P),
        fbox(w - 2.5, 0, 2.5, 1.5, z, top - z, P),
        handle(w * 0.35 + 4.5, d - 4),
      ];
    case 'cortina': {
      // Barra de pared a pared y la cortina recogida a la izquierda, en pliegues.
      const out: Part[] = [fbox(0, d - 3.25, w, 1.5, top - 1.5, 1.5, P, 0.7)];
      const cw = w * 0.3;
      const n = 7;
      for (let i = 0; i < n; i++) out.push(cbox(1 + (i * cw) / n, d - (i % 2 ? 4 : 5), cw / n, 2.5, z + 10, top - z - 14, '#dde5e8'));
      return out;
    }
    case 'sin':
      return [];
    default:
      // Fija: un panel con perfil en la pared y barra estabilizadora hasta la pared del fondo.
      return [pane(1.5, d - 1.6, w * 0.55 - 1.5), fbox(0, d - 2.5, 1.5, 2.5, z, top - z, P), fbox(w * 0.55 - 1.5, 0, 1.5, d - 1.6, top - 3, 1.5, P, 0.6)];
  }
}

/** Alturas de las baldas de una estantería de `h` cm, una cada `gap` cm más o menos (suelo y techo incluidos). */
const shelfLevels = (h: number, gap = 38): number[] => {
  const n = Math.max(2, Math.round(h / gap));
  return Array.from({ length: n + 1 }, (_, i) => Math.min(h - 2, (h / n) * i));
};

/** Lo que se pone en una balda: libros en el salón, botes y cajas en la despensa. */
type Filler = typeof books;

/** Estantería abierta de madera: costados, trasera y baldas, con libros (o botes) en cada balda. */
const shelving = (gap = 38, fill: Filler = books) => ({
  plan: (w: number, d: number): Prim[] => [rect(0, 0, w, d), rect(2, 2, w - 4, d - 4, { fill: 'none' })],
  body(w: number, d: number, h: number): Part[] {
    const out: Part[] = [fbox(0, 0, 2, d, 0, h, 'oak'), fbox(w - 2, 0, 2, d, 0, h, 'oak'), fbox(2, 0, w - 4, 1.5, 0, h, 'oakLight')];
    const levels = shelfLevels(h, gap);
    levels.forEach((z, i) => {
      out.push(fbox(2, 0, w - 4, d, z, 2, 'oak'));
      if (i < levels.length - 1) out.push(...fill(3, w - 3, z + 2, levels[i + 1] - z - 2, d, i + 1));
    });
    return out;
  },
});

/**
 * Mueble de rincón en L: un brazo a lo largo de la trasera y otro por el costado izquierdo, los dos de
 * `arm` cm de fondo (sin pasar de las medidas del mueble). `doors` es el módulo bajo de cocina, con
 * encimera; `plain`, el alto colgado; `shelves`, estantería de despensa abierta con baldas en L.
 */
const cornerUnit = (arm: number, kind: 'doors' | 'plain' | 'shelves') => {
  const a = (w: number, d: number) => Math.max(10, Math.min(arm, w - 10, d - 10));
  const ell = (w: number, d: number, t: number, i = 0): [number, number][] => [[i, i], [w - i, i], [w - i, t - i], [t - i, t - i], [t - i, d - i], [i, d - i]];
  return {
    corner: true as const,
    plan(w: number, d: number): Prim[] {
      const t = a(w, d);
      // El alto de esquina, como el mueble alto: en discontinuo y sin tapar lo de debajo.
      const out: Prim[] = [{ k: 'poly', pts: ell(w, d, t), ...(kind === 'plain' ? { fill: 'none' as const, dash: true } : {}) }];
      if (kind === 'doors') out.push(line(w, t - 3, t - 3, t - 3), line(t - 3, t - 3, t - 3, d), line(0, 0, t - 3, t - 3, true));
      if (kind === 'shelves') out.push({ k: 'poly', pts: ell(w, d, t, 2), fill: 'none' });
      return out;
    },
    body(w: number, d: number, h: number): Part[] {
      const t = a(w, d);
      if (kind !== 'shelves') return cornerKitchen(w, d, h, t, kind === 'doors');
      // Traseras en las dos paredes, costados en los extremos de los brazos y baldas en L, con botes.
      const out: Part[] = [fbox(0, 0, w, 1.5, 0, h, 'oakLight'), fbox(0, 1.5, 1.5, d - 1.5, 0, h, 'oakLight'), fbox(w - 2, 0, 2, t, 0, h, 'oak'), fbox(0, d - 2, t, 2, 0, h, 'oak')];
      const levels = shelfLevels(h);
      levels.forEach((z, i) => {
        out.push(fbox(1.5, 1.5, w - 3.5, t - 1.5, z, 2, 'oak'), fbox(1.5, t, t - 1.5, d - t - 2, z, 2, 'oak'));
        if (i === levels.length - 1) return;
        const space = levels[i + 1] - z - 2;
        out.push(...shift(jars(t, w - 3, z + 2, space, t - 1.5, i + 1), 0, 1.5));
        out.push(...shift(swapXY(jars(t, d - 3, z + 2, space, t - 1.5, i + 7)), 1.5, 0));
      });
      return out;
    },
  };
};

/**
 * Estantería de cocina, vacía o con menaje (platos, cuencos, tazas, tarros, ollas…): `float`, balda
 * volada de madera, sin soportes a la vista (vacía, su alto es el grueso de la balda; con menaje, la
 * balda va abajo y el menaje encima); `wall`, de pared, con baldas de madera entre dos costados de
 * varilla negra; `floor`, de pie, con cuatro postes de metal negro y la balda de abajo levantada del
 * suelo. Las colgadas se dibujan en discontinuo, como los muebles altos.
 */
const kitchenShelf = (kind: 'float' | 'wall' | 'floor', ware: boolean) => {
  /** Grueso de la balda volada con menaje. */
  const slab = (h: number) => Math.min(4, h * 0.15);
  const POST = kind === 'floor' ? 2.5 : 1.5;
  /** Alturas de las baldas (su cara de abajo), de pared o de pie. */
  const levels = (h: number) => {
    if (kind === 'wall') return shelfLevels(h, 34).map((z) => Math.min(z, h - 2.5));
    const n = Math.max(2, Math.round((h - 12) / 38));
    return Array.from({ length: n + 1 }, (_, i) => 12 + ((h - 14.5) * i) / n);
  };
  return {
    ...(kind === 'float' && ware ? { surface: slab } : {}),
    plan(w: number, d: number): Prim[] {
      const out: Prim[] = [rect(0, 0, w, d)];
      if (kind === 'wall') out.push(line(POST, 0, POST, d), line(w - POST, 0, w - POST, d));
      if (kind === 'floor') for (const [x, y] of [[0, 0], [w - POST, 0], [0, d - POST], [w - POST, d - POST]]) out.push(rect(x, y, POST, POST, { fill: 'dark' }));
      if (ware) {
        const r = Math.min(d * 0.38, 11);
        out.push(circle(POST + 2 + r, d / 2, r, { fill: 'none' }), circle(w * 0.62, d / 2, r * 0.55, { fill: 'none' }), circle(w * 0.62 + r * 1.3, d / 2, r * 0.55, { fill: 'none' }));
      }
      return out;
    },
    body(w: number, d: number, h: number): Part[] {
      if (kind === 'float') {
        if (!ware) return [fbox(0, 0, w, d, 0, h, 'oak', 0.4)];
        const t = slab(h);
        return [fbox(0, 0, w, d, 0, t, 'oak', 0.4), ...kitchenware(2, w - 2, t, h - t, d - 1, 3)];
      }
      const out: Part[] = [];
      for (const x of [0, w - POST]) for (const y of [0, d - POST]) out.push(fbox(x, y, POST, POST, 0, h, 'blackMetal'));
      const zs = levels(h);
      zs.forEach((z, i) => {
        out.push(fbox(POST, 0, w - 2 * POST, d, z, 2.5, 'oak'));
        if (kind === 'floor') for (const x of [0, w - POST]) out.push(fbox(x, POST, POST, d - 2 * POST, z, 2, 'blackMetal'));
        if (ware && i < zs.length - 1) out.push(...kitchenware(POST + 1, w - POST - 1, z + 2.5, zs[i + 1] - z - 2.5, d - 1, i + (kind === 'floor' ? 11 : 5)));
      });
      return out;
    },
  };
};

/**
 * Chimenea de doble cara: bancada de piedra, hogar de cristal que se ve de cara a cara con las brasas y
 * las llamas dentro, y campana encima. `base` y `fire` son la altura de la bancada y del hogar en partes
 * del alto.
 */
const doubleSided = (base: number, fireH: number) => ({
  through: true as const,
  plan: (w: number, d: number): Prim[] => [rect(0, 0, w, d), rect(w * 0.15, 0, w * 0.7, d, { fill: 'glass' }), rect(w * 0.2, d * 0.35, w * 0.6, d * 0.3, { fill: 'dark', r: 2 })],
  body(w: number, d: number, h: number): Part[] {
    const z = Math.min(45, h * base);
    const fh = Math.min(55, h * fireH);
    const m = w * 0.15;
    return [
      fbox(0, 0, w, d, 0, z, 'stoneDark', 0.6),
      fbox(0, 0, m, d, z, fh, 'plaster'),
      fbox(w - m, 0, m, d, z, fh, 'plaster'),
      box(m, 0, w - 2 * m, d, z, fh, 'glass'),
      fbox(m + 4, d * 0.3, w - 2 * m - 8, d * 0.4, z, 3, 'blackMetal', 0, 'dark'),
      ...fire(m + 8, w - m - 8, d * 0.38, d * 0.62, z + 3, fh * 0.45),
      fbox(0, 0, w, d, z + fh, h - z - fh, 'plaster'),
    ];
  },
});

/** Columna de despensa: una puerta abajo y otra arriba (dos hojas desde 80 cm), con tiradores de pie. */
const pantryColumn = {
  plan(w: number, d: number): Prim[] {
    const out: Prim[] = [rect(0, 0, w, d), line(0, d - 3, w, d - 3), line(0, 0, w, d - 3, true), line(w, 0, 0, d - 3, true)];
    if (w >= 80) out.push(line(w / 2, d - 3, w / 2, d));
    return out;
  },
  body: (w: number, d: number, h: number): Part[] => tallUnit(w, d, h, 'doors'),
};

/** Símbolo de mueble de caja con una línea en el frente (cajones, puertas). */
const frontPlan = (w: number, d: number): Prim[] => [rect(0, 0, w, d), line(0, d - 3, w, d - 3)];

function sofa(seats: number) {
  const dims = (w: number, d: number) => ({ arm: lim(18, w * 0.15), back: lim(20, d * 0.22) });
  return {
    surface: (h: number) => lim(42, h),
    plan(w: number, d: number): Prim[] {
      const { arm, back } = dims(w, d);
      const out: Prim[] = [rect(0, 0, w, d, { r: 6 }), rect(0, 0, w, back, { r: 4 }), rect(0, 0, arm, d, { r: 4 }), rect(w - arm, 0, arm, d, { r: 4 })];
      const seat = (w - 2 * arm) / seats;
      for (let i = 1; i < seats; i++) out.push(line(arm + seat * i, back, arm + seat * i, d - 4));
      return out;
    },
    body: (w: number, d: number, h: number): Part[] => upholstered(w, d, h, seats, { pillow: seats > 1 }),
  };
}

function bed(pillows: number) {
  const HB = 7;
  return {
    surface: (h: number) => lim(50, h),
    plan(w: number, d: number): Prim[] {
      const pw = (w - 12 - (pillows - 1) * 6) / pillows;
      const out: Prim[] = [rect(0, 0, w, d, { r: 3 }), rect(0, 0, w, HB)];
      for (let i = 0; i < pillows; i++) out.push(rect(6 + i * (pw + 6), HB + 6, pw, 22, { r: 5 }));
      out.push(line(0, HB + 42, w, HB + 42), line(0, HB + 42, w * 0.18, HB + 58), line(w * 0.18, HB + 58, w, HB + 58));
      return out;
    },
    body: (w: number, d: number, h: number): Part[] => bedParts(w, d, h, pillows, HB),
  };
}

/** Mesa con sillas a los dos lados largos; las sillas entran un poco bajo el tablero. */
function diningSet(perSide: number) {
  const CW = 45;
  const CD = 50;
  const seats = (w: number) => Array.from({ length: perSide }, (_, i) => (w / perSide) * (i + 0.5));
  return {
    plan(w: number, d: number): Prim[] {
      const out: Prim[] = [];
      for (const cx of seats(w)) {
        out.push(rect(cx - CW / 2, 8, CW, CD - 8, { r: 3 }), rect(cx - CW / 2, 0, CW, 7, { r: 2 }));
        out.push(rect(cx - CW / 2, d - CD, CW, CD - 8, { r: 3 }), rect(cx - CW / 2, d - 7, CW, 7, { r: 2 }));
      }
      out.push(rect(0, CD - 10, w, d - 2 * (CD - 10), { r: 2 }));
      return out;
    },
    body(w: number, d: number, h: number): Part[] {
      const out: Part[] = shift(tableParts(w, d - 2 * (CD - 10), h), 0, CD - 10);
      for (const cx of seats(w)) out.push(...chairParts(cx - CW / 2, 0, CW, CD, 85), ...chairParts(cx - CW / 2, d - CD, CW, CD, 85, true));
      return out;
    },
  };
}

/** Lámpara de mesa: pie de cerámica, vástago de latón y pantalla (que se enciende con «Acabados»). */
const tableLamp = (cx: number, cy: number, z: number): Part[] => [
  fcyl(cx, cy, 6, z, 10, 'ceramic', 0.7),
  fcyl(cx, cy, 0.8, z + 10, 20, 'brass'),
  fcyl(cx, cy, 12, z + 30, 18, 'lamp', 0.72),
];

// ---------------------------------------------------------------------------
// Catálogo

export const CATALOG: CatalogItem[] = [
  // Salón
  { id: 'sofa-3', name: 'Sofá de 3 plazas', cat: 'salon', w: 210, d: 90, h: 80, ...sofa(3) },
  { id: 'sofa-2', name: 'Sofá de 2 plazas', cat: 'salon', w: 160, d: 90, h: 80, ...sofa(2) },
  {
    id: 'sofa-chaise',
    name: 'Sofá con chaise longue',
    cat: 'salon',
    w: 260,
    d: 160,
    h: 80,
    surface: (h) => lim(42, h),
    plan(w, d) {
      const md = lim(95, d * 0.6);
      const cw = lim(95, w * 0.4);
      const arm = 18;
      const back = 20;
      const out: Prim[] = [rect(0, 0, w, md, { r: 6 }), rect(w - cw, 0, cw, d, { r: 6 }), rect(0, 0, w, back, { r: 4 }), rect(0, 0, arm, md, { r: 4 })];
      const seat = (w - cw - arm) / 2;
      out.push(line(arm + seat, back, arm + seat, md - 4), line(w - cw, back, w - cw, md - 4));
      return out;
    },
    body: (w, d, h) => chaiseSofa(w, d, h, lim(95, d * 0.6), lim(95, w * 0.4)),
  },
  { id: 'sillon', name: 'Sillón', cat: 'salon', w: 85, d: 85, h: 80, ...sofa(1) },
  {
    id: 'mesa-centro',
    name: 'Mesa de centro',
    cat: 'salon',
    w: 110,
    d: 60,
    h: 40,
    plan: (w, d) => [rect(0, 0, w, d, { r: 4 }), rect(6, 6, w - 12, d - 12, { r: 2 })],
    // Tablero de roble, patas finas de metal negro y una balda abajo.
    body: (w, d, h) => [fbox(0, 0, w, d, h - 4, 4, 'oak', 1), ...legsAt(w, d, h - 4, 'blackMetal', 2.5, 3), fbox(3, 3, w - 6, d - 6, Math.min(10, h * 0.25), 2, 'oak')],
  },
  {
    // Colgada de la pared, sin mueble: con el imán se pega a la pared y, encima de un mueble bajo, se
    // centra sobre él. La de 55″ por defecto, con el centro a unos 110 cm (los ojos, sentado).
    id: 'television',
    name: 'Televisión de pared (TV)',
    cat: 'salon',
    also: ['dormitorio'],
    w: 123,
    d: 6,
    h: 70,
    z0: 75,
    sizes: [
      { label: '43″', w: 96, h: 56 },
      { label: '50″', w: 112, h: 64 },
      { label: '55″', w: 123, h: 70 },
      { label: '65″', w: 145, h: 83 },
      { label: '75″', w: 167, h: 96 },
      { label: '85″', w: 190, h: 109 },
    ],
    // Pulgadas de la pantalla, por su ancho (el de fuera menos el marco) en 16:9.
    info: (w) =>
      `Pantalla de unas ${Math.round(((w - 1.5) * Math.hypot(16, 9)) / 16 / 2.54)}″. Se suele colgar con el centro de la pantalla a la altura de los ojos, sentado: unos 100-110 cm del suelo.`,
    plan: (w, d) => [rect(0, 0, w, d, { fill: 'dark' })],
    body(w, d, h) {
      // Soporte contra la pared, cuerpo fino con el marco y la pantalla delante.
      const bd = Math.min(3, d * 0.4);
      const bw = Math.min(30, w * 0.4);
      const bh = Math.min(30, h * 0.5);
      const f = Math.min(1, w * 0.02, h * 0.02);
      return [
        fbox((w - bw) / 2, 0, bw, bd, (h - bh) / 2, bh, 'blackMetal', 0, 'dark'),
        fbox(0, bd, w, d - bd - 0.3, 0, h, 'blackMetal', 0.6, 'dark'),
        fbox(f, d - 0.3, w - 2 * f, 0.3, f, h - 2 * f, 'blackGlass', 0, 'dark'),
      ];
    },
  },
  {
    id: 'mueble-tv',
    name: 'Mueble de TV',
    cat: 'salon',
    w: 180,
    d: 45,
    h: 50,
    plan(w, d) {
      const tv = lim(145, w * 0.8);
      return [rect(0, 0, w, d), rect((w - tv) / 2, 6, tv, 5, { fill: 'dark' })];
    },
    body(w, d, h) {
      const tv = lim(145, w * 0.8);
      return [
        ...caseUnit(w, d, h, { fin: 'oakLight', rows: [1], cols: Math.max(2, Math.round(w / 60)), legs: 12, handle: 'none' }),
        fbox((w - tv) / 2, 6, tv, 3, h + 5, tv * 0.58, 'blackGlass', 0.5, 'dark'),
        fbox(w / 2 - 3, 7, 6, 2, h + 1, 5, 'blackMetal'),
        fbox(w / 2 - 15, 5, 30, 15, h, 1.2, 'blackMetal', 0.4),
      ];
    },
  },
  {
    id: 'estanteria',
    name: 'Estantería',
    cat: 'salon',
    w: 100,
    d: 35,
    h: 200,
    ...shelving(),
  },

  // Chimeneas (llegan al techo: 260 cm, la altura de los muros nuevos)
  {
    id: 'chimenea-obra',
    name: 'Chimenea de obra',
    cat: 'salon',
    w: 140,
    d: 60,
    h: 260,
    // Lo que se pone encima, en la repisa.
    surface: (h) => Math.min(115, h * 0.45) + 6,
    // Solera de piedra delante, jambas, boca del hogar con la leña, repisa y campana hasta el techo.
    plan(w, d) {
      const dm = d - 12;
      const jw = w * 0.22;
      const fb = dm * 0.35;
      return [
        rect(0, 0, w, d),
        { k: 'poly', pts: [[0, 0], [w, 0], [w, dm], [w - jw, dm], [w - jw, fb], [jw, fb], [jw, dm], [0, dm]] },
        rect(jw + 4, fb + 3, w - 2 * jw - 8, (dm - fb) * 0.5, { fill: 'dark', r: 2 }),
      ];
    },
    body(w, d, h) {
      const dm = d - 12;
      const jw = w * 0.22;
      const fb = dm * 0.35;
      const zt = Math.min(115, h * 0.45);
      const oh = (zt - 6) * 0.72;
      const iw = w - 2 * jw;
      const ld = Math.min(7, (dm - fb) * 0.2);
      return [
        fbox(0, 0, w, d, 0, 6, 'stone', 0.5),
        fbox(0, 0, jw, dm, 6, zt - 6, 'plaster'),
        fbox(w - jw, 0, jw, dm, 6, zt - 6, 'plaster'),
        fbox(jw, 0, iw, fb, 6, zt - 6, 'stoneDark'),
        fbox(jw, fb, iw, dm - fb, 6 + oh, zt - 6 - oh, 'plaster'),
        fbox(jw, fb - 0.5, iw, 1, 6, oh, 'soot', 0, 'dark'),
        // La leña: dos troncos cruzados sobre las brasas.
        ...fire(jw + 6, w - jw - 6, fb + 4, fb + 4 + (dm - fb) * 0.45, 6, oh * 0.4),
        fbox(jw + 10, fb + 6, iw - 20, ld, 8, ld, 'walnut', ld / 2 - 0.1),
        fbox(jw + 14, fb + 6 + ld + 1, iw - 28, ld, 8, ld, 'walnut', ld / 2 - 0.1),
        fbox(0, 0, w, Math.min(d, dm + 5), zt, 6, 'oak', 0.8),
        fbox(w * 0.14, 0, w * 0.72, dm * 0.8, zt + 6, h - zt - 6, 'plaster'),
      ];
    },
  },
  {
    id: 'chimenea-empotrada',
    name: 'Chimenea empotrada de cristal',
    cat: 'salon',
    w: 120,
    d: 50,
    h: 260,
    // Frente de pladur hasta el techo con el hogar de cristal.
    plan: (w, d) => [rect(0, 0, w, d), rect(w * 0.15, d - 5, w * 0.7, 3, { fill: 'glass' })],
    body(w, d, h) {
      const z = Math.min(45, h * 0.2);
      const fh = Math.min(55, h * 0.25);
      return [
        fbox(0, 0, w, d - 1.5, 0, h, 'plaster'),
        fbox(w * 0.15, d - 1.5, w * 0.7, 1.2, z, fh, 'blackGlass', 0, 'dark'),
        ...fire(w * 0.2, w * 0.8, d - 0.3, d, z + 3, fh * 0.5),
      ];
    },
  },
  { id: 'chimenea-doble', name: 'Chimenea de doble cara', cat: 'salon', w: 120, d: 60, h: 260, ...doubleSided(0.2, 0.25) },
  { id: 'bioetanol-doble', name: 'Chimenea de bioetanol de doble cara', cat: 'salon', w: 150, d: 40, h: 110, ...doubleSided(0.45, 0.35) },
  {
    id: 'estufa-lena',
    name: 'Estufa de leña',
    cat: 'salon',
    w: 55,
    d: 50,
    h: 260,
    plan: (w, d) => [rect(0, 0, w, d, { r: 4 }), rect(w * 0.18, d - 4, w * 0.64, 3, { fill: 'glass' }), circle(w / 2, d * 0.35, lim(w, d) * 0.13)],
    body(w, d, h) {
      const zs = Math.min(100, h * 0.4);
      const r = lim(w, d) * 0.13;
      const zd = 10 + (zs - 10) * 0.25;
      const dh = (zs - 10) * 0.5;
      return [
        ...legsAt(w, d - 1.5, 10, 'blackMetal', 4, 3),
        fbox(0, 0, w, d - 1.5, 10, zs - 10, 'blackMetal', 1.5),
        fbox(w * 0.18, d - 1.5, w * 0.64, 1.2, zd, dh, 'blackGlass', 0, 'dark'),
        ...fire(w * 0.24, w * 0.76, d - 0.3, d, zd + 2, dh * 0.6),
        barV(w * 0.85, d - 1.5, dh * 0.6, zd + dh * 0.2),
        fcyl(w / 2, d * 0.35, r, zs, h - zs, 'blackMetal', 1, 'dark'),
      ];
    },
  },
  {
    id: 'chimenea-suspendida',
    name: 'Chimenea suspendida central',
    cat: 'salon',
    w: 80,
    d: 80,
    h: 260,
    // Placa en el suelo, cuenco con el fuego, la boca abierta con una chapa detrás, campana y tubo
    // hasta el techo.
    plan: (w, d) => [ellipse(w / 2, d / 2, w / 2, d / 2), ellipse(w / 2, d / 2, w * 0.4, d * 0.4, { fill: 'none', dash: true }), circle(w / 2, d / 2, 9)],
    body(w, d, h) {
      const z = Math.min(70, h * 0.3);
      const fh = Math.min(70, h * 0.3);
      const cx = w / 2;
      const cy = d / 2;
      return [
        fcylE(cx, cy, w / 2, d / 2, 0, 2, 'stoneDark'),
        fcylE(cx, cy, w / 2, d / 2, z, fh * 0.35, 'blackMetal', 1),
        fbox(cx - w * 0.2, cy - d * 0.45, w * 0.4, 3, z + fh * 0.35, fh * 0.4, 'blackMetal', 0, 'dark'),
        ...fire(cx - w * 0.25, cx + w * 0.25, cy - d * 0.15, cy + d * 0.15, z + fh * 0.35, fh * 0.36, true),
        fcylE(cx, cy, w / 2, d / 2, z + fh * 0.75, fh * 0.25, 'blackMetal', 0.4),
        fcyl(cx, cy, 9, z + fh, h - z - fh, 'blackMetal', 1, 'dark'),
      ];
    },
  },
  {
    id: 'alfombra',
    name: 'Alfombra',
    cat: 'salon',
    w: 200,
    d: 140,
    h: 1,
    plan: (w, d) => [rect(0, 0, w, d, { fill: 'none', dash: true }), rect(8, 8, w - 16, d - 16, { fill: 'none', dash: true })],
    body: (w, d, h) => [fbox(0, 0, w, d, 0, h, 'rug')],
  },

  // Comedor
  {
    id: 'mesa-comedor',
    name: 'Mesa de comedor',
    cat: 'comedor',
    w: 160,
    d: 90,
    h: 75,
    plan: (w, d) => [rect(0, 0, w, d, { r: 2 })],
    body: (w, d, h) => tableParts(w, d, h),
  },
  {
    id: 'mesa-redonda',
    name: 'Mesa redonda',
    cat: 'comedor',
    w: 110,
    d: 110,
    h: 75,
    plan: (w, d) => [ellipse(w / 2, d / 2, w / 2, d / 2)],
    // Tablero de roble y pie central de nogal que se abre hacia abajo sobre un disco.
    body: (w, d, h) => [
      fcylE(w / 2, d / 2, w / 2, d / 2, h - 4, 4, 'oak'),
      fcylE(w / 2, d / 2, 7, 7, 3, h - 7, 'walnut', 0.6),
      fcylE(w / 2, d / 2, w * 0.25, d * 0.25, 0, 3, 'walnut'),
    ],
  },
  { id: 'comedor-4', name: 'Mesa con 4 sillas', cat: 'comedor', w: 150, d: 170, h: 75, ...diningSet(2) },
  { id: 'comedor-6', name: 'Mesa con 6 sillas', cat: 'comedor', w: 200, d: 170, h: 75, ...diningSet(3) },
  {
    id: 'silla',
    name: 'Silla',
    cat: 'comedor',
    w: 45,
    d: 50,
    h: 85,
    top: (h) => lim(45, h),
    plan: (w, d) => [rect(0, 8, w, d - 8, { r: 3 }), rect(0, 0, w, 7, { r: 2 })],
    body: (w, d, h) => chairParts(0, 0, w, d, h),
  },
  {
    id: 'aparador',
    name: 'Aparador',
    cat: 'comedor',
    w: 160,
    d: 45,
    h: 85,
    plan: frontPlan,
    body: (w, d, h) => caseUnit(w, d, h, { fin: 'walnut', rows: [1], cols: Math.max(1, Math.round(w / 50)), legs: 15, handle: 'bar', handleFin: 'brass' }),
  },

  // Dormitorio
  { id: 'cama-150', name: 'Cama de matrimonio (150)', cat: 'dormitorio', w: 150, d: 200, h: 105, ...bed(2) },
  { id: 'cama-135', name: 'Cama de 135', cat: 'dormitorio', w: 135, d: 190, h: 105, ...bed(2) },
  { id: 'cama-90', name: 'Cama individual (90)', cat: 'dormitorio', w: 90, d: 190, h: 100, ...bed(1) },
  {
    id: 'mesilla',
    name: 'Mesilla',
    cat: 'dormitorio',
    w: 45,
    d: 40,
    h: 50,
    plan: (w, d) => [rect(0, 0, w, d), circle(w / 2, d / 2, lim(w, d) * 0.25, { fill: 'none' })],
    body: (w, d, h) => [...caseUnit(w, d, h, { fin: 'oakLight', rows: [1, 1], cols: 1, legs: 12, handle: 'knob' }), ...tableLamp(w / 2, d / 2, h)],
  },
  {
    id: 'armario',
    name: 'Armario',
    cat: 'dormitorio',
    w: 200,
    d: 60,
    h: 230,
    plan(w, d) {
      const out: Prim[] = [rect(0, 0, w, d), line(4, d / 2, w - 4, d / 2, true), line(0, d - 3, w, d - 3)];
      const n = Math.max(1, Math.round(w / 50));
      for (let i = 1; i < n; i++) out.push(line((w / n) * i, d - 3, (w / n) * i, d));
      return out;
    },
    body: (w, d, h) => wardrobe(w, d, h),
  },
  {
    id: 'comoda',
    name: 'Cómoda',
    cat: 'dormitorio',
    w: 100,
    d: 50,
    h: 85,
    plan: frontPlan,
    body: (w, d, h) => caseUnit(w, d, h, { fin: 'oakLight', rows: [1.2, 1, 1, 0.8], cols: w >= 90 ? 2 : 1, legs: 10, handle: 'knob' }),
  },
  {
    id: 'cuna',
    name: 'Cuna',
    cat: 'dormitorio',
    w: 70,
    d: 130,
    h: 90,
    plan: (w, d) => [rect(0, 0, w, d), rect(4, 4, w - 8, d - 8, { fill: 'none' })],
    body(w, d, h) {
      // Postes, barandillas con barrotes en los lados largos, cabeceros lisos y el colchón con su manta.
      const out: Part[] = [...legsAt(w, d, h, 'lacquer', 4, 0)];
      const z0 = Math.min(20, h * 0.22);
      for (const x of [0.5, w - 3.5]) {
        out.push(fbox(x, 4, 3, d - 8, z0, 4, 'lacquer'), fbox(x, 4, 3, d - 8, h - 5, 5, 'lacquer', 1));
        const n = Math.max(2, Math.round((d - 8) / 8));
        for (let i = 1; i < n; i++) out.push(fbox(x + 0.5, 4 + ((d - 8) * i) / n - 1, 2, 2, z0 + 4, h - 5 - z0 - 4, 'oakLight'));
      }
      for (const y of [0.5, d - 2.5]) out.push(fbox(4, y, w - 8, 2, z0, h - 5 - z0, 'lacquer'), fbox(4, y, w - 8, 2, h - 5, 5, 'lacquer', 1));
      out.push(fbox(3, 3, w - 6, d - 6, z0 + 5, 12, 'mattress', 3), fbox(3.5, d * 0.45, w - 7, d * 0.5, z0 + 17, 2, 'duvet', 1));
      return out;
    },
  },

  // Cocina
  { id: 'mueble-bajo', name: 'Mueble bajo', cat: 'cocina', w: 60, d: 60, h: 90, plan: frontPlan, body: (w, d, h) => baseUnit(w, d, h, 'door') },
  { id: 'esquina-baja', name: 'Mueble bajo de esquina', cat: 'cocina', w: 90, d: 90, h: 90, ...cornerUnit(60, 'doors') },
  {
    id: 'fregadero',
    name: 'Fregadero',
    cat: 'cocina',
    w: 80,
    d: 60,
    h: 90,
    plan: (w, d) => [rect(0, 0, w, d), line(0, d - 3, w, d - 3), rect(w * 0.15, d * 0.22, w * 0.7, d * 0.55, { r: 6 }), circle(w / 2, d * 0.12, 2.5)],
    // Bajo con puertas, seno de acero (el borde y el fondo, más oscuro) y grifo alto.
    body: (w, d, h) => [
      ...baseUnit(w, d, h, 'sink'),
      fbox(w * 0.15, d * 0.22, w * 0.7, d * 0.55, h, 0.4, 'steel', 3),
      fbox(w * 0.15 + 2, d * 0.22 + 2, w * 0.7 - 4, d * 0.55 - 4, h + 0.4, 0.2, 'steelDark', 2, 'dark'),
      ...tap(w / 2, d * 0.12, h, 28, 16),
    ],
  },
  {
    id: 'placa',
    name: 'Placa de cocina',
    cat: 'cocina',
    w: 60,
    d: 60,
    h: 90,
    plan(w, d) {
      const r = lim(w, d) * 0.13;
      return [rect(0, 0, w, d), line(0, d - 3, w, d - 3), circle(w * 0.3, d * 0.32, r), circle(w * 0.7, d * 0.32, r), circle(w * 0.3, d * 0.7, r), circle(w * 0.7, d * 0.7, r)];
    },
    // Placa de cristal negro con sus cuatro fuegos, y el horno debajo.
    body(w, d, h) {
      const r = lim(w, d) * 0.13;
      const rings = [[0.3, 0.32], [0.7, 0.32], [0.3, 0.7], [0.7, 0.7]].map(([kx, ky]) => fcyl(w * kx, d * ky, r, h + 0.8, 0.15, 'steelDark', 1, 'dark'));
      return [...baseUnit(w, d, h, 'oven'), fbox(w * 0.06, d * 0.08, w * 0.88, d * 0.8, h, 0.8, 'blackGlass', 0.4, 'dark'), ...rings];
    },
  },
  {
    id: 'frigorifico',
    name: 'Frigorífico',
    cat: 'cocina',
    w: 60,
    d: 65,
    h: 200,
    plan: (w, d) => [rect(0, 0, w, d), rect(3, 3, w - 6, d - 6, { fill: 'none' }), line(3, 3, w - 3, d - 3)],
    // Acero, con el congelador abajo y la nevera arriba, y tiradores de pie.
    body(w, d, h) {
      const fy = d - 1.8 - 1.5;
      const zc = h * 0.36;
      return [
        fbox(0, 0, w, fy, 0, h, 'steel', 1),
        fbox(0.2, fy, w - 0.4, 1.8, 0.5, zc - 0.7, 'steel', 0.6),
        fbox(0.2, fy, w - 0.4, 1.8, zc + 0.2, h - zc - 0.7, 'steel', 0.6),
        barV(w - 5, fy + 1.8, Math.min(40, zc * 0.6), zc - Math.min(40, zc * 0.6) - 6, 'steelDark'),
        barV(w - 5, fy + 1.8, Math.min(60, (h - zc) * 0.45), zc + 8, 'steelDark'),
      ];
    },
  },
  {
    id: 'columna-horno',
    name: 'Columna de horno',
    cat: 'cocina',
    w: 60,
    d: 60,
    h: 220,
    plan: (w, d) => [rect(0, 0, w, d), line(0, 0, w, d), line(w, 0, 0, d)],
    body: (w, d, h) => tallUnit(w, d, h, 'oven'),
  },

  // Despensa
  { id: 'columna-despensa', name: 'Columna despensa', cat: 'cocina', w: 60, d: 60, h: 220, ...pantryColumn },
  {
    id: 'despensa-extraible',
    name: 'Despensa extraíble',
    cat: 'cocina',
    w: 30,
    d: 60,
    h: 220,
    // La flecha dice hacia dónde sale.
    plan: (w, d) => [rect(0, 0, w, d), line(0, d - 3, w, d - 3), line(w / 2, 5, w / 2, d - 5), line(w / 2 - 4, d - 11, w / 2, d - 5), line(w / 2 + 4, d - 11, w / 2, d - 5)],
    body: (w, d, h) => tallUnit(w, d, h, 'pullout'),
  },
  { id: 'estanteria-despensa', name: 'Estantería de despensa', cat: 'cocina', w: 100, d: 40, h: 200, ...shelving(35, jars) },
  { id: 'esquina-despensa', name: 'Estantería de despensa en esquina', cat: 'cocina', w: 120, d: 120, h: 200, ...cornerUnit(40, 'shelves') },

  // Estanterías de cocina, vacías y con menaje: colgadas encima de la encimera, a la altura de los
  // muebles altos, o de pie.
  { id: 'balda-cocina', name: 'Balda de cocina', cat: 'cocina', w: 90, d: 25, h: 4, z0: 150, ...kitchenShelf('float', false) },
  { id: 'balda-cocina-menaje', name: 'Balda de cocina con menaje', cat: 'cocina', w: 90, d: 25, h: 34, z0: 150, ...kitchenShelf('float', true) },
  { id: 'estanteria-cocina-pared', name: 'Estantería de cocina de pared', cat: 'cocina', w: 80, d: 25, h: 70, z0: 150, ...kitchenShelf('wall', false) },
  { id: 'estanteria-cocina-pared-menaje', name: 'Estantería de cocina de pared con menaje', cat: 'cocina', w: 80, d: 25, h: 70, z0: 150, ...kitchenShelf('wall', true) },
  { id: 'estanteria-cocina', name: 'Estantería de cocina de pie', cat: 'cocina', w: 80, d: 40, h: 180, ...kitchenShelf('floor', false) },
  { id: 'estanteria-cocina-menaje', name: 'Estantería de cocina de pie con menaje', cat: 'cocina', w: 80, d: 40, h: 180, ...kitchenShelf('floor', true) },
  {
    id: 'lavavajillas',
    name: 'Lavavajillas',
    cat: 'cocina',
    w: 60,
    d: 60,
    h: 90,
    plan: (w, d) => [rect(0, 0, w, d), line(0, d - 3, w, d - 3), rect(6, 6, w - 12, d - 14, { fill: 'none', dash: true })],
    body: (w, d, h) => baseUnit(w, d, h, 'panel'),
  },
  {
    id: 'mueble-alto',
    name: 'Mueble alto',
    cat: 'cocina',
    w: 60,
    d: 35,
    h: 70,
    z0: 150,
    plan: (w, d) => [rect(0, 0, w, d, { fill: 'none', dash: true })],
    body: (w, d, h) => wallUnit(w, d, h),
  },
  { id: 'esquina-alta', name: 'Mueble alto de esquina', cat: 'cocina', w: 65, d: 65, h: 70, z0: 150, ...cornerUnit(35, 'plain') },
  {
    id: 'campana',
    name: 'Campana',
    cat: 'cocina',
    w: 60,
    d: 50,
    h: 60,
    z0: 150,
    plan: (w, d) => [rect(0, 0, w, d, { fill: 'none', dash: true }), rect(w * 0.3, 0, w * 0.4, d * 0.5, { fill: 'none', dash: true })],
    // Acero: la visera con la franja de los mandos y la chimenea hasta arriba.
    body: (w, d, h) => [
      fbox(0, 0, w, d - 0.4, 0, 10, 'steel', 0.6),
      fbox(w * 0.3, d - 0.4, w * 0.4, 0.4, 3, 4, 'blackGlass', 0, 'dark'),
      fbox(w * 0.3, 0, w * 0.4, d * 0.5, 10, h - 10, 'steel'),
    ],
  },
  {
    id: 'isla',
    name: 'Isla de cocina',
    cat: 'cocina',
    w: 180,
    d: 90,
    h: 90,
    plan: (w, d) => [rect(0, 0, w, d), rect(3, 3, w - 6, d - 6, { fill: 'none' })],
    body: (w, d, h) => islandParts(w, d, h),
  },
  {
    id: 'taburete',
    name: 'Taburete',
    cat: 'cocina',
    w: 35,
    d: 35,
    h: 65,
    plan: (w, d) => [ellipse(w / 2, d / 2, w / 2, d / 2)],
    // Asiento de madera, pie de metal negro con reposapiés y base redonda.
    body: (w, d, h) => [
      fcylE(w / 2, d / 2, w / 2, d / 2, h - 5, 5, 'oak'),
      fcyl(w / 2, d / 2, 2.5, 2, h - 7, 'blackMetal'),
      fcylE(w / 2, d / 2, w * 0.33, d * 0.33, Math.min(25, h * 0.38), 1.2, 'blackMetal'),
      fcylE(w / 2, d / 2, w * 0.4, d * 0.4, 0, 2, 'blackMetal'),
    ],
  },

  // Baño
  {
    id: 'inodoro',
    name: 'Inodoro',
    cat: 'bano',
    w: 38,
    d: 65,
    h: 40,
    plan: (w, d) => [rect(0, 0, w, 16, { r: 2 }), ellipse(w / 2, 16 + (d - 16) / 2, w / 2 - 1, (d - 16) / 2), ellipse(w / 2, 18 + (d - 18) / 2, w / 2 - 6, (d - 18) / 2 - 6, { fill: 'none' })],
    body: (w, d, h) => toiletParts(w, d, h),
  },
  {
    id: 'bide',
    name: 'Bidé',
    cat: 'bano',
    w: 38,
    d: 55,
    h: 40,
    plan: (w, d) => [ellipse(w / 2, d / 2, w / 2, d / 2), ellipse(w / 2, d / 2 + 3, w / 2 - 6, d / 2 - 9, { fill: 'none' }), circle(w / 2, 8, 2)],
    body: (w, d, h) => bidetParts(w, d, h),
  },
  {
    id: 'lavabo',
    name: 'Lavabo con mueble',
    cat: 'bano',
    w: 80,
    d: 45,
    h: 85,
    plan: (w, d) => [rect(0, 0, w, d, { r: 2 }), ellipse(w / 2, d * 0.55, w * 0.32, d * 0.3), circle(w / 2, d * 0.15, 2)],
    body: (w, d, h) => vanity(w, d, h, [0.5]),
  },
  {
    id: 'lavabo-doble',
    name: 'Lavabo de doble seno con mueble',
    cat: 'bano',
    w: 140,
    d: 50,
    h: 85,
    // Un seno y un grifo en cada mitad.
    plan: (w, d) => [rect(0, 0, w, d, { r: 2 }), ...[0.25, 0.75].flatMap((k) => [ellipse(w * k, d * 0.55, w * 0.16, d * 0.3), circle(w * k, d * 0.15, 2)])],
    body: (w, d, h) => vanity(w, d, h, [0.25, 0.75]),
  },
  {
    id: 'ducha',
    name: 'Plato de ducha',
    cat: 'bano',
    w: 120,
    d: 80,
    h: 200,
    options: SHOWER_OPTIONS,
    plan(w, d, f) {
      return [rect(0, 0, w, d), line(0, 0, w, d), line(w, 0, 0, d), circle(w / 2, d / 2, 4), ...screenPlan(w, d, optionOf({ options: SHOWER_OPTIONS }, f, 'mampara'))];
    },
    // Plato, sumidero, columna de ducha en la pared del fondo y la mampara que se elija, con sus perfiles.
    body(w, d, h, f) {
      const cx = w * 0.25;
      const zm = Math.min(110, h * 0.55);
      const zh = h - 12;
      const of = (k: string) => optionOf({ options: SHOWER_OPTIONS }, f, k);
      return [
        fbox(0, 0, w, d, 0, 5, 'ceramic', 1),
        fcyl(w / 2, d / 2, 4, 5, 0.2, 'chrome'),
        fbox(cx - 7, 0, 14, 6, zm, 6, 'chrome', 1.5),
        fcyl(cx, 3, 1.1, zm + 6, zh - zm - 6, 'chrome'),
        fbox(cx - 1, 3, 2, Math.min(28, d * 0.35), zh, 2, 'chrome', 0.8),
        fcyl(cx, 3 + Math.min(28, d * 0.35), Math.min(12, d * 0.15), zh - 2, 1.5, 'chrome'),
        ...screenBody(w, d, h, of('mampara'), PROFILE_FIN[of('perfil')] ?? 'chrome'),
      ];
    },
  },
  {
    id: 'banera',
    name: 'Bañera',
    cat: 'bano',
    w: 170,
    d: 75,
    h: 55,
    plan: (w, d) => [rect(0, 0, w, d, { r: 4 }), rect(8, 8, w - 16, d - 16, { r: lim(28, (d - 16) / 2), fill: 'none' }), circle(w - 22, d / 2, 3)],
    // Hueca: los cuatro bordes, el fondo, el desagüe y el grifo en el borde de atrás.
    body(w, d, h) {
      const t = 8;
      const zf = h * 0.35;
      return [
        fbox(0, 0, w, t, 0, h, 'ceramic', 2),
        fbox(0, d - t, w, t, 0, h, 'ceramic', 2),
        fbox(0, t, t, d - 2 * t, 0, h, 'ceramic', 2),
        fbox(w - t, t, t, d - 2 * t, 0, h, 'ceramic', 2),
        fbox(t, t, w - 2 * t, d - 2 * t, 0, zf, 'ceramicShade'),
        fcyl(w - 22, d / 2, 3, zf, 0.2, 'chrome'),
        ...tap(w - 22, t / 2, h, 12, 10),
      ];
    },
  },
  {
    id: 'lavadora',
    name: 'Lavadora',
    cat: 'bano',
    w: 60,
    d: 60,
    h: 85,
    plan: (w, d) => [rect(0, 0, w, d), circle(w / 2, d / 2, lim(w, d) * 0.32, { fill: 'none' })],
    body: (w, d, h) => washerParts(w, d, h),
  },
  {
    // Termo eléctrico colgado de la pared: de serie, vertical de 80 litros, con lo de arriba a 2 m.
    id: 'calentador',
    name: 'Calentador de agua (termo)',
    cat: 'bano',
    also: ['cocina'],
    ...heaterFit(),
    z0: 200 - heaterFit().h,
    options: HEATER_OPTIONS,
    fit: heaterFit,
    info(w, d, h, f) {
      const t = heaterOf(f);
      const z = heaterFit(f);
      const text = `${t.cap} litros, ${t.vertical ? 'vertical' : 'horizontal'}: depósito de ${t.dia} cm de diámetro y ${t.len} cm de ${t.vertical ? 'alto' : 'largo'}.`;
      const same = Math.abs(w - z.w) < 0.5 && Math.abs(d - z.d) < 0.5 && Math.abs(h - z.h) < 0.5;
      return same ? text : `${text} Tiene las medidas cambiadas a mano; las suyas son ${z.w} × ${z.d} × ${z.h} cm.`;
    },
    plan: heaterPlan,
    body: heaterBody,
  },

  // Trabajo
  {
    id: 'escritorio',
    name: 'Escritorio',
    cat: 'trabajo',
    w: 140,
    d: 70,
    h: 75,
    plan: (w, d) => [rect(0, 0, w, d)],
    // Tablero de roble sobre patas de metal negro, con un travesaño detrás.
    body: (w, d, h) => [fbox(0, 0, w, d, h - 3, 3, 'oak', 0.6), ...legsAt(w, d, h - 3, 'blackMetal', 4, 2), fbox(6, 3, w - 12, 2, h - 13, 10, 'blackMetal')],
  },
  {
    id: 'silla-oficina',
    name: 'Silla de oficina',
    cat: 'trabajo',
    w: 60,
    d: 60,
    h: 100,
    top: (h) => lim(50, h),
    plan: (w, d) => [ellipse(w / 2, d / 2 + 4, w * 0.38, d * 0.36), rect(w * 0.2, 0, w * 0.6, 9, { r: 4 })],
    // Base de cruz con ruedas, pistón, asiento y respaldo tapizados y brazos.
    body(w, d, h) {
      const cx = w / 2;
      const cy = d / 2;
      const wheel = (x: number, y: number): Part => ({ k: 'ball', cx: x, cy: y, rx: 2.5, ry: 2.5, z0: 0, h: 5, m: 'dark', fin: 'rubber' });
      const out: Part[] = [
        fbox(w * 0.06, cy - 1.5, w * 0.88, 3, 4, 2.5, 'blackMetal', 1),
        fbox(cx - 1.5, d * 0.06, 3, d * 0.88, 4, 2.5, 'blackMetal', 1),
        wheel(w * 0.08, cy),
        wheel(w * 0.92, cy),
        wheel(cx, d * 0.08),
        wheel(cx, d * 0.92),
        fcyl(cx, cy, 2.5, 6, 36, 'chrome'),
        fbox(w * 0.12, d * 0.18, w * 0.76, d * 0.72, 42, 8, 'fabricDark', 4),
        fbox(cx - 2, 2.5, 4, 4, 44, 14, 'blackMetal'),
        fbox(w * 0.2, 2, w * 0.6, 6, 55, h - 55, 'fabricDark', 3),
      ];
      for (const x of [w * 0.06, w * 0.94 - 5]) out.push(fbox(x + 1, d * 0.45, 3, 3, 50, 14, 'blackMetal'), fbox(x, d * 0.32, 5, d * 0.35, 64, 2.5, 'rubber', 1));
      return out;
    },
  },
  {
    id: 'archivador',
    name: 'Archivador',
    cat: 'trabajo',
    w: 45,
    d: 60,
    h: 70,
    plan: frontPlan,
    body: (w, d, h) => caseUnit(w, d, h, { fin: 'lacquerGrey', rows: [1, 1, 1], cols: 1, legs: 0, handle: 'bar', handleFin: 'steel' }),
  },

  // Otros
  {
    id: 'caja',
    name: 'Mueble a medida',
    cat: 'otros',
    w: 100,
    d: 60,
    h: 80,
    plan: (w, d) => [rect(0, 0, w, d), line(0, 0, w, d, true), line(w, 0, 0, d, true)],
    body: (w, d, h) => [fbox(0, 0, w, d, 0, h, 'lacquer')],
  },
  {
    id: 'cilindro',
    name: 'Pieza redonda a medida',
    cat: 'otros',
    w: 60,
    d: 60,
    h: 80,
    plan: (w, d) => [ellipse(w / 2, d / 2, w / 2, d / 2)],
    body: (w, d, h) => [fcylE(w / 2, d / 2, w / 2, d / 2, 0, h, 'lacquer')],
  },
  {
    id: 'radiador',
    name: 'Radiador',
    cat: 'otros',
    w: 80,
    d: 10,
    h: 60,
    z0: 15,
    plan: (w, d) => [rect(0, 0, w, d, { fill: 'dark' })],
    // Elementos de aluminio de unos 8 cm, juntos.
    body(w, d, h) {
      const n = Math.max(1, Math.round(w / 8));
      const ew = w / n;
      return Array.from({ length: n }, (_, i) => fbox(i * ew + 0.3, 0, ew - 0.6, d, 0, h, 'lacquer', Math.min(1.5, ew / 3)));
    },
  },

  ...DECOR,
  ...FIGURES,
];

/**
 * Lo que cambia en un mueble al elegir otras opciones, si sus opciones fijan las medidas (ver `fit`): las
 * medidas nuevas, con la trasera contra la pared donde estaba, lo de arriba a la misma altura (un
 * calentador colgado no sube ni baja de donde se puso) y, si está encajado en un rincón del plano, el
 * costado del rincón en el rincón; si no, crece o encoge a los dos lados. Sin `fit`, solo las opciones.
 */
export function refit(f: Furniture, options: Record<string, string> | undefined, plan?: Plan): Partial<Furniture> {
  const z = catalogItem(f.type).fit?.({ elevation: f.elevation, options });
  if (!z) return { options };
  const { ux, uy } = furnitureAxes(f.rotation);
  const corner = plan ? snapPlaced(plan, f, { tol: 1 }).corner : undefined;
  const kx = ((z.w - f.width) / 2) * (corner === 'left' ? 1 : corner === 'right' ? -1 : 0);
  const ky = (z.d - f.depth) / 2;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return {
    options,
    width: z.w,
    depth: z.d,
    height: z.h,
    x: r1(f.x + ux.x * kx + uy.x * ky),
    y: r1(f.y + ux.y * kx + uy.y * ky),
    elevation: Math.max(0, r1(f.elevation + f.height - z.h)),
  };
}

/** Altura de lo que se ve desde arriba de un mueble colocado (ver `top`). */
export const seenTop = (f: { type: string; height: number; elevation: number }): number => f.elevation + (catalogItem(f.type).top?.(f.height) ?? f.height);

/**
 * Orden para dibujar los muebles en el plano: lo más bajo primero, para que lo más alto lo tape (la
 * alfombra bajo la mesa, el asiento de la silla bajo el tablero). A la misma altura, los grandes debajo.
 */
export function planOrder<T extends { type: string; height: number; elevation: number; width: number; depth: number }>(list: T[]): T[] {
  return [...list].sort((a, b) => seenTop(a) - seenTop(b) || b.width * b.depth - a.width * a.depth);
}

const BY_ID = new Map(CATALOG.map((i) => [i.id, i]));

/** Mueble del catálogo; si el tipo no existe (un fichero de otra versión), el mueble a medida. */
export const catalogItem = (type: string): CatalogItem => BY_ID.get(type) ?? BY_ID.get('caja')!;

export const hasCatalogItem = (type: string): boolean => BY_ID.has(type);

/** Los complementos y los habitantes no hacen de apoyo de otros (ni una maceta encima de un cuadro o de una persona). */
const DECOR_CATS = new Set<Category>(['plantas', 'deco', 'espejos', 'luz', 'habitantes']);

/**
 * A qué altura se posa un complemento pequeño puesto en p: encima del mueble que haya debajo (en su
 * superficie: el colchón, el asiento, la repisa…), o en el suelo.
 */
export const restHeight = (plan: Plan, p: Vec, exclude?: Id): number =>
  restElevation(plan, p, (f) => {
    const item = catalogItem(f.type);
    return DECOR_CATS.has(item.cat) ? null : item.surface?.(f.height) ?? f.height;
  }, exclude);

/** Altura a la que empieza algo del techo de `height` cm puesto en p: lo que cuelga, desde el techo. */
export const ceilingElevation = (plan: Plan, p: Vec, height: number): number => Math.max(0, Math.round((ceilingAt(plan, p) - height) * 10) / 10);

/**
 * Altura de un mueble puesto en p sin imán (con Mayús): los complementos pequeños, encima de lo que
 * tengan debajo; lo del techo, pegado al techo; lo demás, a la que tenía.
 */
export function freeElevation(plan: Plan, f: Pick<Furniture, 'type' | 'height' | 'elevation'> & { id?: Id }, p: Vec): number {
  const item = catalogItem(f.type);
  if (item.rests) return restHeight(plan, p, f.id);
  if (item.ceiling) return ceilingElevation(plan, p, f.height);
  return f.elevation;
}

/**
 * Luces del techo: donde se suelten, alineadas en x o en y con otra del techo que quede a menos de tol
 * (para hacer filas de ojos de buey) y subidas hasta el techo.
 */
function snapCeiling(plan: Plan, f: Pick<Furniture, 'x' | 'y' | 'rotation' | 'height'> & { id?: Id }, tol: number): FurnitureSnap & { elevation: number } {
  let x = f.x;
  let y = f.y;
  let bx = tol;
  let by = tol;
  for (const o of Object.values(plan.furniture)) {
    if (o.id === f.id || !catalogItem(o.type).ceiling) continue;
    if (Math.abs(o.x - f.x) < bx) [bx, x] = [Math.abs(o.x - f.x), o.x];
    if (Math.abs(o.y - f.y) < by) [by, y] = [Math.abs(o.y - f.y), o.y];
  }
  const p = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  return { ...p, rotation: f.rotation, wall: null, elevation: ceilingElevation(plan, p, f.height) };
}

/**
 * Dónde queda un mueble que se coloca o se mueve: pegado a la pared con el imán (centrado en el muro si
 * es de doble cara; encima o debajo de los vecinos que están a otra altura) y, si es un complemento
 * pequeño, posado encima del mueble que tenga debajo. `id`: el mueble que se mueve, que no cuenta.
 */
export function snapPlaced(
  plan: Plan,
  f: Pick<Furniture, 'type' | 'x' | 'y' | 'rotation' | 'width' | 'depth' | 'height' | 'elevation'> & { id?: Id },
  opts: { tol: number; backToWall?: boolean },
): FurnitureSnap & { elevation: number } {
  const item = catalogItem(f.type);
  if (item.ceiling) return snapCeiling(plan, f, opts.tol);
  const z0 = item.rests ? restHeight(plan, f, f.id) : f.elevation;
  const sn = snapFurniture(plan, f, {
    tol: opts.tol,
    backToWall: opts.backToWall,
    exclude: f.id ? new Set([f.id]) : undefined,
    center: !!item.through,
    z: [z0, z0 + f.height],
  });
  return { ...sn, elevation: item.rests ? restHeight(plan, sn, f.id) : f.elevation };
}

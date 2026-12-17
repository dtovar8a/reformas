// Catálogo de muebles precargados. Cada mueble se dibuja con unas pocas primitivas en 2D (símbolo de
// plano) y en 3D (cajas, cilindros y bolas, como en el artefacto), calculadas a partir de sus medidas,
// así que se pueden cambiar ancho, fondo y alto sin deformar los detalles. Las primitivas y sus
// coordenadas están en parts.ts; los complementos (plantas, cuadros, espejos, relojes, lámparas…), en decor.ts.

import { restElevation, snapFurniture, type FurnitureSnap } from '../model/furniture';
import type { Furniture, Id, Plan, Vec } from '../model/types';
import { DECOR } from './decor';
import { box, circle, cyl, ellipse, legs, lim, line, rect, type Part, type Prim } from './parts';

export type { Fill, Mat, Part, Prim } from './parts';

export type Category = 'salon' | 'comedor' | 'dormitorio' | 'cocina' | 'bano' | 'trabajo' | 'plantas' | 'deco' | 'espejos' | 'luz' | 'otros';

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
  { id: 'otros', label: 'Otros' },
];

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
  plan(w: number, d: number): Prim[];
  body(w: number, d: number, h: number): Part[];
}

// ---------------------------------------------------------------------------
// Ayudas

/** Mesa de patas: tablero de 4 cm. */
const tableBody = (w: number, d: number, h: number): Part[] => [box(0, 0, w, d, h - 4, 4), ...legs(w, d, h - 4, 6, 4)];

/** Alturas de las baldas de una estantería de `h` cm, una cada `gap` cm más o menos (suelo y techo incluidos). */
const shelfLevels = (h: number, gap = 38): number[] => {
  const n = Math.max(2, Math.round(h / gap));
  return Array.from({ length: n + 1 }, (_, i) => Math.min(h - 2, (h / n) * i));
};

/** Estantería abierta: costados, trasera y baldas. */
const shelving = (gap = 38) => ({
  plan: (w: number, d: number): Prim[] => [rect(0, 0, w, d), rect(2, 2, w - 4, d - 4, { fill: 'none' })],
  body(w: number, d: number, h: number): Part[] {
    const out: Part[] = [box(0, 0, 2, d, 0, h), box(w - 2, 0, 2, d, 0, h), box(0, 0, w, 1.5, 0, h)];
    for (const z of shelfLevels(h, gap)) out.push(box(2, 0, w - 4, d, z, 2));
    return out;
  },
});

/**
 * Mueble de rincón en L: un brazo a lo largo de la trasera y otro por el costado izquierdo, los dos de
 * `arm` cm de fondo (sin pasar de las medidas del mueble). `doors` dibuja el frente de las puertas;
 * `shelves` lo hace estantería abierta, con baldas en L.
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
      if (kind !== 'shelves') return [box(0, 0, w, t, 0, h), box(0, t, t, d - t, 0, h)];
      // Traseras en las dos paredes, costados en los extremos de los brazos y baldas en L.
      const out: Part[] = [box(0, 0, w, 1.5, 0, h), box(0, 1.5, 1.5, d - 1.5, 0, h), box(w - 2, 0, 2, t, 0, h), box(0, d - 2, t, 2, 0, h)];
      for (const z of shelfLevels(h)) out.push(box(1.5, 1.5, w - 3.5, t - 1.5, z, 2), box(1.5, t, t - 1.5, d - t - 2, z, 2));
      return out;
    },
  };
};

/**
 * Chimenea de doble cara: bancada, hogar de cristal que se ve de cara a cara con las brasas dentro y
 * campana encima. `base` y `fire` son la altura de la bancada y del hogar en partes del alto.
 */
const doubleSided = (base: number, fire: number) => ({
  through: true as const,
  plan: (w: number, d: number): Prim[] => [rect(0, 0, w, d), rect(w * 0.15, 0, w * 0.7, d, { fill: 'glass' }), rect(w * 0.2, d * 0.35, w * 0.6, d * 0.3, { fill: 'dark', r: 2 })],
  body(w: number, d: number, h: number): Part[] {
    const z = Math.min(45, h * base);
    const fh = Math.min(55, h * fire);
    const m = w * 0.15;
    return [
      box(0, 0, w, d, 0, z),
      box(0, 0, m, d, z, fh),
      box(w - m, 0, m, d, z, fh),
      box(m, 0, w - 2 * m, d, z, fh, 'glass'),
      box(m + 4, d * 0.3, w - 2 * m - 8, d * 0.4, z, 5, 'dark'),
      box(0, 0, w, d, z + fh, h - z - fh),
    ];
  },
});

/** Columna de despensa: una puerta, o dos desde 80 cm de ancho, con su tirador. */
const pantryColumn = {
  plan(w: number, d: number): Prim[] {
    const out: Prim[] = [rect(0, 0, w, d), line(0, d - 3, w, d - 3), line(0, 0, w, d - 3, true), line(w, 0, 0, d - 3, true)];
    if (w >= 80) out.push(line(w / 2, d - 3, w / 2, d));
    return out;
  },
  body(w: number, d: number, h: number): Part[] {
    const z = Math.min(95, h * 0.45);
    const bar = (x: number) => box(x, d - 0.5, 1.5, 1.5, z, Math.min(40, h * 0.2), 'dark');
    return [box(0, 0, w, d, 0, h), ...(w >= 80 ? [bar(w / 2 - 5), bar(w / 2 + 3.5)] : [bar(w - 6)])];
  },
};

/** Mueble de caja sencillo con una línea en el frente (cajones, puertas). */
const cabinet = (front = true) => ({
  plan: (w: number, d: number): Prim[] => [rect(0, 0, w, d), ...(front ? [line(0, d - 3, w, d - 3)] : [])],
  body: (w: number, d: number, h: number): Part[] => [box(0, 0, w, d, 0, h)],
});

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
    body(w: number, d: number, h: number): Part[] {
      const { arm, back } = dims(w, d);
      return [box(0, 0, w, d, 0, lim(42, h)), box(0, 0, w, back, 0, h), box(0, 0, arm, d, 0, lim(60, h)), box(w - arm, 0, arm, d, 0, lim(60, h))];
    },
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
    body(w: number, d: number, h: number): Part[] {
      const pw = (w - 12 - (pillows - 1) * 6) / pillows;
      const out: Part[] = [box(0, HB, w, d - HB, 0, lim(50, h)), box(0, 0, w, HB, 0, h)];
      for (let i = 0; i < pillows; i++) out.push(box(6 + i * (pw + 6), HB + 6, pw, 22, lim(50, h), 12));
      return out;
    },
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
      const td = d - 2 * (CD - 10);
      const out: Part[] = tableBody(w, td, h).map((p) => (p.k === 'box' ? { ...p, y: p.y + CD - 10 } : p));
      for (const cx of seats(w)) {
        out.push(box(cx - CW / 2, 7, CW, CD - 7, 0, 45), box(cx - CW / 2, 0, CW, 6, 0, 85));
        out.push(box(cx - CW / 2, d - CD, CW, CD - 7, 0, 45), box(cx - CW / 2, d - 6, CW, 6, 0, 85));
      }
      return out;
    },
  };
}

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
    body(w, d, h) {
      const md = lim(95, d * 0.6);
      const cw = lim(95, w * 0.4);
      return [box(0, 0, w, md, 0, lim(42, h)), box(w - cw, 0, cw, d, 0, lim(42, h)), box(0, 0, w, 20, 0, h), box(0, 0, 18, md, 0, lim(60, h))];
    },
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
    body: (w, d, h) => [box(0, 0, w, d, h - 5, 5), box(4, 4, w - 8, d - 8, 0, h - 5)],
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
      return [box(0, 0, w, d, 0, h), box((w - tv) / 2, 6, tv, 6, h + 5, tv * 0.58, 'dark'), box(w / 2 - 15, 8, 30, 15, h, 5, 'dark')];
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
      return [
        box(0, 0, w, d, 0, 6),
        box(0, 0, jw, dm, 6, zt - 6),
        box(w - jw, 0, jw, dm, 6, zt - 6),
        box(jw, 0, w - 2 * jw, fb, 6, zt - 6),
        box(jw, fb, w - 2 * jw, dm - fb, 6 + oh, zt - 6 - oh),
        box(jw, fb - 0.5, w - 2 * jw, 1, 6, oh, 'dark'),
        box(jw + 6, fb + 4, w - 2 * jw - 12, (dm - fb) * 0.45, 6, 8, 'dark'),
        box(0, 0, w, Math.min(d, dm + 5), zt, 6),
        box(w * 0.14, 0, w * 0.72, dm * 0.8, zt + 6, h - zt - 6),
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
    body: (w, d, h) => [box(0, 0, w, d, 0, h), box(w * 0.15, d - 0.5, w * 0.7, 1.5, Math.min(45, h * 0.2), Math.min(55, h * 0.25), 'dark')],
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
      return [
        ...legs(w, d, 10, 4, 3),
        box(0, 0, w, d, 10, zs - 10),
        box(w * 0.18, d - 0.5, w * 0.64, 1.5, 10 + (zs - 10) * 0.25, (zs - 10) * 0.5, 'dark'),
        cyl(w / 2, d * 0.35, r, r, zs, h - zs, 'dark'),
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
    // Placa en el suelo, cuenco con la boca abierta, campana y tubo hasta el techo.
    plan: (w, d) => [ellipse(w / 2, d / 2, w / 2, d / 2), ellipse(w / 2, d / 2, w * 0.4, d * 0.4, { fill: 'none', dash: true }), circle(w / 2, d / 2, 9)],
    body(w, d, h) {
      const z = Math.min(70, h * 0.3);
      const fh = Math.min(70, h * 0.3);
      return [
        cyl(w / 2, d / 2, w / 2, d / 2, 0, 2),
        cyl(w / 2, d / 2, w / 2, d / 2, z, fh * 0.35),
        cyl(w / 2, d / 2, w * 0.4, d * 0.4, z + fh * 0.35, fh * 0.4, 'dark'),
        cyl(w / 2, d / 2, w / 2, d / 2, z + fh * 0.75, fh * 0.25),
        cyl(w / 2, d / 2, 9, 9, z + fh, h - z - fh, 'dark'),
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
    body: (w, d, h) => [box(0, 0, w, d, 0, h)],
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
    body: tableBody,
  },
  {
    id: 'mesa-redonda',
    name: 'Mesa redonda',
    cat: 'comedor',
    w: 110,
    d: 110,
    h: 75,
    plan: (w, d) => [ellipse(w / 2, d / 2, w / 2, d / 2)],
    body: (w, d, h) => [cyl(w / 2, d / 2, w / 2, d / 2, h - 4, 4), cyl(w / 2, d / 2, 6, 6, 0, h - 4), cyl(w / 2, d / 2, w * 0.25, d * 0.25, 0, 3)],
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
    body: (w, d, h) => [box(0, 6, w, d - 6, 0, lim(45, h)), box(0, 0, w, 6, 0, h)],
  },
  {
    id: 'aparador',
    name: 'Aparador',
    cat: 'comedor',
    w: 160,
    d: 45,
    h: 85,
    ...cabinet(),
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
    body: (w, d, h) => [box(0, 0, w, d, 0, h), cyl(w / 2, d / 2, 6, 6, h, 2), cyl(w / 2, d / 2, 1.5, 1.5, h + 2, 30), cyl(w / 2, d / 2, 12, 12, h + 30, 18)],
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
    body: (w, d, h) => [box(0, 0, w, d, 0, h)],
  },
  { id: 'comoda', name: 'Cómoda', cat: 'dormitorio', w: 100, d: 50, h: 85, ...cabinet() },
  {
    id: 'cuna',
    name: 'Cuna',
    cat: 'dormitorio',
    w: 70,
    d: 130,
    h: 90,
    plan: (w, d) => [rect(0, 0, w, d), rect(4, 4, w - 8, d - 8, { fill: 'none' })],
    body: (w, d, h) => [box(0, 0, w, 3, 0, h), box(0, d - 3, w, 3, 0, h), box(0, 0, 3, d, 0, h), box(w - 3, 0, 3, d, 0, h), box(3, 3, w - 6, d - 6, 25, 12)],
  },

  // Cocina
  { id: 'mueble-bajo', name: 'Mueble bajo', cat: 'cocina', w: 60, d: 60, h: 90, ...cabinet() },
  { id: 'esquina-baja', name: 'Mueble bajo de esquina', cat: 'cocina', w: 90, d: 90, h: 90, ...cornerUnit(60, 'doors') },
  {
    id: 'fregadero',
    name: 'Fregadero',
    cat: 'cocina',
    w: 80,
    d: 60,
    h: 90,
    plan: (w, d) => [rect(0, 0, w, d), line(0, d - 3, w, d - 3), rect(w * 0.15, d * 0.22, w * 0.7, d * 0.55, { r: 6 }), circle(w / 2, d * 0.12, 2.5)],
    body: (w, d, h) => [box(0, 0, w, d, 0, h), box(w * 0.15, d * 0.22, w * 0.7, d * 0.55, h, 0.6, 'dark'), cyl(w / 2, d * 0.12, 1.5, 1.5, h, 28)],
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
    body: (w, d, h) => [box(0, 0, w, d, 0, h), box(w * 0.08, d * 0.08, w * 0.84, d * 0.8, h, 1, 'dark')],
  },
  {
    id: 'frigorifico',
    name: 'Frigorífico',
    cat: 'cocina',
    w: 60,
    d: 65,
    h: 200,
    plan: (w, d) => [rect(0, 0, w, d), rect(3, 3, w - 6, d - 6, { fill: 'none' }), line(3, 3, w - 3, d - 3)],
    body: (w, d, h) => [box(0, 0, w, d, 0, h)],
  },
  {
    id: 'columna-horno',
    name: 'Columna de horno',
    cat: 'cocina',
    w: 60,
    d: 60,
    h: 220,
    plan: (w, d) => [rect(0, 0, w, d), line(0, 0, w, d), line(w, 0, 0, d)],
    body: (w, d, h) => [box(0, 0, w, d, 0, h), box(w * 0.1, d - 0.5, w * 0.8, 1.5, 85, 55, 'dark')],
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
    body: (w, d, h) => [box(0, 0, w, d, 0, h), box(w * 0.25, d - 0.5, w * 0.5, 1.5, h - 20, 2, 'dark')],
  },
  { id: 'estanteria-despensa', name: 'Estantería de despensa', cat: 'cocina', w: 100, d: 40, h: 200, ...shelving(35) },
  { id: 'esquina-despensa', name: 'Estantería de despensa en esquina', cat: 'cocina', w: 120, d: 120, h: 200, ...cornerUnit(40, 'shelves') },
  {
    id: 'lavavajillas',
    name: 'Lavavajillas',
    cat: 'cocina',
    w: 60,
    d: 60,
    h: 90,
    plan: (w, d) => [rect(0, 0, w, d), line(0, d - 3, w, d - 3), rect(6, 6, w - 12, d - 14, { fill: 'none', dash: true })],
    body: (w, d, h) => [box(0, 0, w, d, 0, h)],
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
    body: (w, d, h) => [box(0, 0, w, d, 0, h)],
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
    body: (w, d, h) => [box(0, 0, w, d, 0, 10), box(w * 0.3, 0, w * 0.4, d * 0.5, 10, h - 10)],
  },
  {
    id: 'isla',
    name: 'Isla de cocina',
    cat: 'cocina',
    w: 180,
    d: 90,
    h: 90,
    plan: (w, d) => [rect(0, 0, w, d), rect(3, 3, w - 6, d - 6, { fill: 'none' })],
    body: (w, d, h) => [box(0, 0, w, d, 0, h)],
  },
  {
    id: 'taburete',
    name: 'Taburete',
    cat: 'cocina',
    w: 35,
    d: 35,
    h: 65,
    plan: (w, d) => [ellipse(w / 2, d / 2, w / 2, d / 2)],
    body: (w, d, h) => [cyl(w / 2, d / 2, w / 2, d / 2, h - 5, 5), cyl(w / 2, d / 2, 3, 3, 0, h - 5), cyl(w / 2, d / 2, w * 0.4, d * 0.4, 0, 2)],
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
    body: (w, d, h) => [box(0, 0, w, 16, 0, lim(80, h * 2)), cyl(w / 2, 16 + (d - 16) / 2, w / 2 - 1, (d - 16) / 2, 0, h)],
  },
  {
    id: 'bide',
    name: 'Bidé',
    cat: 'bano',
    w: 38,
    d: 55,
    h: 40,
    plan: (w, d) => [ellipse(w / 2, d / 2, w / 2, d / 2), ellipse(w / 2, d / 2 + 3, w / 2 - 6, d / 2 - 9, { fill: 'none' }), circle(w / 2, 8, 2)],
    body: (w, d, h) => [cyl(w / 2, d / 2, w / 2, d / 2, 0, h)],
  },
  {
    id: 'lavabo',
    name: 'Lavabo con mueble',
    cat: 'bano',
    w: 80,
    d: 45,
    h: 85,
    plan: (w, d) => [rect(0, 0, w, d, { r: 2 }), ellipse(w / 2, d * 0.55, w * 0.32, d * 0.3), circle(w / 2, d * 0.15, 2)],
    body: (w, d, h) => [box(0, 0, w, d, 0, h), cyl(w / 2, d * 0.15, 1.5, 1.5, h, 22)],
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
    body: (w, d, h) => [box(0, 0, w, d, 0, h), ...[0.25, 0.75].map((k) => cyl(w * k, d * 0.15, 1.5, 1.5, h, 22))],
  },
  {
    id: 'ducha',
    name: 'Plato de ducha',
    cat: 'bano',
    w: 120,
    d: 80,
    h: 200,
    plan: (w, d) => [rect(0, 0, w, d), line(0, 0, w, d), line(w, 0, 0, d), circle(w / 2, d / 2, 4), line(0, d - 1, w * 0.55, d - 1)],
    body: (w, d, h) => [box(0, 0, w, d, 0, 5), box(0, d - 2, w * 0.55, 2, 5, h - 5, 'glass')],
  },
  {
    id: 'banera',
    name: 'Bañera',
    cat: 'bano',
    w: 170,
    d: 75,
    h: 55,
    plan: (w, d) => [rect(0, 0, w, d, { r: 4 }), rect(8, 8, w - 16, d - 16, { r: lim(28, (d - 16) / 2), fill: 'none' }), circle(w - 22, d / 2, 3)],
    body: (w, d, h) => [box(0, 0, w, d, 0, h)],
  },
  {
    id: 'lavadora',
    name: 'Lavadora',
    cat: 'bano',
    w: 60,
    d: 60,
    h: 85,
    plan: (w, d) => [rect(0, 0, w, d), circle(w / 2, d / 2, lim(w, d) * 0.32, { fill: 'none' })],
    body: (w, d, h) => [box(0, 0, w, d, 0, h)],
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
    body: (w, d, h) => [box(0, 0, w, d, h - 3, 3), ...legs(w, d, h - 3, 5, 2)],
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
    body: (w, d, h) => [
      cyl(w / 2, d / 2, w * 0.45, d * 0.45, 0, 4, 'dark'),
      cyl(w / 2, d / 2, 3, 3, 4, 38, 'dark'),
      cyl(w / 2, d / 2 + 4, w * 0.38, d * 0.36, 42, 8),
      box(w * 0.2, 2, w * 0.6, 6, 50, h - 50),
    ],
  },
  { id: 'archivador', name: 'Archivador', cat: 'trabajo', w: 45, d: 60, h: 70, ...cabinet() },

  // Otros
  {
    id: 'caja',
    name: 'Mueble a medida',
    cat: 'otros',
    w: 100,
    d: 60,
    h: 80,
    plan: (w, d) => [rect(0, 0, w, d), line(0, 0, w, d, true), line(w, 0, 0, d, true)],
    body: (w, d, h) => [box(0, 0, w, d, 0, h)],
  },
  {
    id: 'cilindro',
    name: 'Pieza redonda a medida',
    cat: 'otros',
    w: 60,
    d: 60,
    h: 80,
    plan: (w, d) => [ellipse(w / 2, d / 2, w / 2, d / 2)],
    body: (w, d, h) => [cyl(w / 2, d / 2, w / 2, d / 2, 0, h)],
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
    body: (w, d, h) => [box(0, 0, w, d, 0, h)],
  },

  ...DECOR,
];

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

/** Los complementos no hacen de apoyo de otros (ni una maceta encima de un cuadro o de una lámpara). */
const DECOR_CATS = new Set<Category>(['plantas', 'deco', 'espejos', 'luz']);

/**
 * A qué altura se posa un complemento pequeño puesto en p: encima del mueble que haya debajo (en su
 * superficie: el colchón, el asiento, la repisa…), o en el suelo.
 */
export const restHeight = (plan: Plan, p: Vec, exclude?: Id): number =>
  restElevation(plan, p, (f) => {
    const item = catalogItem(f.type);
    return DECOR_CATS.has(item.cat) ? null : item.surface?.(f.height) ?? f.height;
  }, exclude);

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

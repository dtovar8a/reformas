// Piezas para componer muebles con detalle: patas, frentes con sus holguras y tiradores, módulos de
// cocina, sillas, sofás, camas, mesas, cajoneras, sanitarios, chimeneas… Cada pieza lleva su acabado
// (madera, tela, lacado, metal, cerámica), que solo se ve con «Acabados»; sin él, todo es la maqueta
// blanca. Medidas en cm y en coordenadas del mueble (ver parts.ts): x a lo ancho, y de la trasera (0)
// al frente (d), alturas desde la base.

import { cyl, fbox, fcyl, fdisc, type Fin, type Mat, type Part } from './parts';

/** Holgura entre puertas y cajones, grueso de los frentes y lo que asoman los tiradores. */
export const GAP = 0.4;
export const FRONT = 1.8;
export const HANDLE = 1.5;

/** Acabados de la cocina: frentes, encimera, zócalo y tiradores. */
export const KITCHEN = { front: 'lacquerGrey', top: 'stone', plinth: 'plinth', handle: 'blackMetal' } as const satisfies Record<string, Fin>;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// ---------------------------------------------------------------------------
// Piezas sueltas

/** Cilindro (o elipse) con acabado, de radios rx y ry. */
export const fcylE = (cx: number, cy: number, rx: number, ry: number, z0: number, h: number, fin: Fin, taper = 1, m: Mat = 'furn'): Part => ({
  k: 'cyl',
  cx,
  cy,
  rx,
  ry,
  z0,
  h,
  m,
  fin,
  ...(taper !== 1 ? { taper } : {}),
});
/** Bola (elipsoide) con acabado. */
export const fball = (cx: number, cy: number, rx: number, ry: number, z0: number, h: number, fin: Fin, m: Mat = 'furn'): Part => ({ k: 'ball', cx, cy, rx, ry, z0, h, m, fin });

/** Mueve las piezas dx a lo ancho y dy a lo hondo. */
export const shift = (parts: Part[], dx: number, dy: number): Part[] =>
  parts.map((p) =>
    p.k === 'box' ? { ...p, x: p.x + dx, y: p.y + dy } : p.k === 'disc' ? { ...p, cx: p.cx + dx, y: p.y + dy } : p.k === 'rod' ? { ...p, x: p.x + dx, cy: p.cy + dy } : { ...p, cx: p.cx + dx, cy: p.cy + dy },
  );

/** Cambia el ancho por el fondo (refleja en la diagonal): lo hecho a lo largo de x, a lo largo de y. */
export const swapXY = (parts: Part[]): Part[] =>
  parts.map((p): Part => {
    if (p.k === 'box') return { ...p, x: p.y, y: p.x, w: p.d, d: p.w };
    if (p.k === 'disc') return { k: 'rod', x: p.y, w: p.d, cy: p.cx, ry: p.rx, z0: p.z0, h: p.h, m: p.m, ...(p.color ? { color: p.color } : {}), ...(p.fin ? { fin: p.fin } : {}) };
    if (p.k === 'rod') return { k: 'disc', cx: p.cy, y: p.x, d: p.w, rx: p.ry, z0: p.z0, h: p.h, m: p.m, ...(p.color ? { color: p.color } : {}), ...(p.fin ? { fin: p.fin } : {}) };
    return { ...p, cx: p.cy, cy: p.cx, rx: p.ry, ry: p.rx };
  });

// ---------------------------------------------------------------------------
// Patas y tiradores

/**
 * Cuatro patas de s cm a `inset` de las esquinas y h de alto: cuadradas o redondas, que se estrechan
 * hacia el suelo.
 */
export function legsAt(w: number, d: number, h: number, fin: Fin, s = 4, inset = 3, round = false): Part[] {
  const pts: [number, number][] = [
    [inset, inset],
    [w - inset - s, inset],
    [inset, d - inset - s],
    [w - inset - s, d - inset - s],
  ];
  return pts.map(([x, y]) => (round ? fcyl(x + s / 2, y + s / 2, s / 2 / 1.4, 0, h, fin, 1.4) : fbox(x, y, s, s, 0, h, fin)));
}

/** Tirador de barra tumbado, centrado en cx a la altura z, sobre un frente cuya cara está en y. */
export const barH = (cx: number, y: number, len: number, z: number, fin: Fin = KITCHEN.handle): Part => fbox(cx - len / 2, y, len, 1.2, z - 0.6, 1.2, fin);
/** Tirador de barra de pie, en x, de z0 a z0 + len. */
export const barV = (x: number, y: number, len: number, z0: number, fin: Fin = KITCHEN.handle): Part => fbox(x - 0.6, y, 1.2, 1.2, z0, len, fin);
/** Pomo pequeño. */
export const knob = (cx: number, y: number, z: number, fin: Fin = 'brass'): Part => fbox(cx - 1.1, y, 2.2, HANDLE, z - 1.1, 2.2, fin, 0.6);

// ---------------------------------------------------------------------------
// Frentes

export interface Cell {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/**
 * Rejilla de frentes (puertas o cajones) de x0 a x1 y de z0 a z1, con la cara trasera en y: `cols`
 * columnas iguales y filas de las alturas `rows` (en partes, de abajo arriba), con holgura entre ellos.
 */
export function frontGrid(x0: number, x1: number, z0: number, z1: number, y: number, fin: Fin, cols = 1, rows: number[] = [1]): { parts: Part[]; cells: Cell[][] } {
  const parts: Part[] = [];
  const cells: Cell[][] = [];
  const total = rows.reduce((a, b) => a + b, 0);
  const cw = (x1 - x0) / cols;
  let z = z0;
  for (const r of rows) {
    const rh = ((z1 - z0) * r) / total;
    const row: Cell[] = [];
    for (let c = 0; c < cols; c++) {
      const cell = { x0: x0 + c * cw + GAP / 2, x1: x0 + (c + 1) * cw - GAP / 2, z0: z + GAP / 2, z1: z + rh - GAP / 2 };
      parts.push(fbox(cell.x0, y, cell.x1 - cell.x0, FRONT, cell.z0, cell.z1 - cell.z0, fin));
      row.push(cell);
    }
    cells.push(row);
    z += rh;
  }
  return { parts, cells };
}

const barLen = (c: Cell, max = 32) => clamp((c.x1 - c.x0) * 0.5, 8, max);
/** Tirador de barra arriba y en el centro de cada frente (puertas bajas). */
const topBars = (cells: Cell[], y: number, fin: Fin = KITCHEN.handle): Part[] => cells.map((c) => barH((c.x0 + c.x1) / 2, y, barLen(c), Math.max(c.z0 + 2, c.z1 - 4), fin));
/** Tirador de barra en el centro de cada frente (cajones). */
const midBars = (cells: Cell[], y: number, fin: Fin = KITCHEN.handle): Part[] => cells.map((c) => barH((c.x0 + c.x1) / 2, y, barLen(c), (c.z0 + c.z1) / 2, fin));

// ---------------------------------------------------------------------------
// Cocina

const PLINTH = 10;
const COUNTER = 4;
/** Lo que sobresale la encimera de los frentes. */
const OVERHANG = 2;

export type BaseKind = 'door' | 'drawers' | 'panel' | 'oven' | 'sink';

/** Horno: cristal negro, franja de mandos y tirador, de z0 a z1 en un frente cuya cara trasera está en y. */
function oven(w: number, y: number, z0: number, z1: number): Part[] {
  const strip = clamp((z1 - z0) * 0.16, 3, 9);
  return [
    fbox(GAP, y, w - 2 * GAP, FRONT, z0 + GAP, z1 - strip - z0 - GAP, 'blackGlass', 0, 'dark'),
    fbox(GAP, y, w - 2 * GAP, FRONT, z1 - strip, strip - GAP / 2, 'steelDark'),
    barH(w / 2, y + FRONT, w * 0.7, z1 - strip - 4, 'steel'),
  ];
}

/**
 * Módulo bajo de cocina: zócalo metido, cuerpo, frentes con tiradores y encimera (si `counter`).
 * `door`: una puerta (o dos desde 80 cm) y un cajón arriba; `drawers`: tres cajones; `panel`: un frente
 * entero (lavavajillas integrado); `oven`: horno con un cajón debajo; `sink`: solo puertas.
 */
export function baseUnit(w: number, d: number, h: number, kind: BaseKind = 'door', counter = true): Part[] {
  const top = Math.min(COUNTER, h * 0.08);
  const pl = Math.min(PLINTH, h * 0.12);
  const fy = Math.max(1, d - OVERHANG - FRONT);
  const face = fy + FRONT;
  const z0 = pl;
  const z1 = h - top;
  const out: Part[] = [fbox(0, 0, w, Math.max(1, d - 7), 0, pl, KITCHEN.plinth), fbox(0, 0, w, fy, pl, z1 - pl, KITCHEN.front)];
  if (counter) out.push(fbox(0, 0, w, d, z1, top, KITCHEN.top, 0.4));
  if (kind === 'oven') {
    const drawer = clamp((z1 - z0) * 0.2, 6, 16);
    const g = frontGrid(0, w, z0, z0 + drawer, fy, KITCHEN.front);
    return [...out, ...g.parts, ...midBars(g.cells[0], face), ...oven(w, fy, z0 + drawer, z1)];
  }
  const rows = kind === 'drawers' ? [0.4, 0.32, 0.28] : kind === 'door' ? [0.78, 0.22] : [1];
  const total = rows.reduce((a, b) => a + b, 0);
  let from = z0;
  rows.forEach((r, i) => {
    const to = from + ((z1 - z0) * r) / total;
    const doors = (kind === 'door' && i === 0) || kind === 'sink';
    const g = frontGrid(0, w, from, to, fy, KITCHEN.front, doors && w >= 80 ? 2 : 1);
    out.push(...g.parts, ...(kind === 'drawers' ? midBars(g.cells[0], face) : topBars(g.cells[0], face)));
    from = to;
  });
  return out;
}

/** Módulo alto de cocina (colgado): cuerpo y puertas con el tirador abajo. */
export function wallUnit(w: number, d: number, h: number): Part[] {
  const fy = Math.max(1, d - FRONT - HANDLE);
  const g = frontGrid(0, w, 0, h, fy, KITCHEN.front, w >= 80 ? 2 : 1);
  return [fbox(0, 0, w, fy, 0, h, KITCHEN.front), ...g.parts, ...g.cells[0].map((c) => barH((c.x0 + c.x1) / 2, fy + FRONT, barLen(c), c.z0 + 3))];
}

export type TallKind = 'doors' | 'oven' | 'pullout';

/**
 * Columna de cocina hasta arriba: zócalo, cuerpo y frentes. `doors`: despensa con una puerta abajo y
 * otra arriba (dos hojas desde 80 cm), con tiradores de pie; `oven`: dos cajones, el horno y una puerta
 * arriba; `pullout`: un frente entero con el tirador arriba.
 */
export function tallUnit(w: number, d: number, h: number, kind: TallKind): Part[] {
  const pl = Math.min(PLINTH, h * 0.06);
  const fy = Math.max(1, d - FRONT - HANDLE);
  const face = fy + FRONT;
  const out: Part[] = [fbox(0, 0, w, Math.max(1, d - 5), 0, pl, KITCHEN.plinth), fbox(0, 0, w, fy, pl, h - pl, KITCHEN.front)];
  if (kind === 'pullout') {
    const g = frontGrid(0, w, pl, h, fy, KITCHEN.front);
    return [...out, ...g.parts, barH(w / 2, face, clamp(w * 0.5, 8, 24), h - 8)];
  }
  if (kind === 'oven') {
    // Cajones hasta 82 cm, el horno hasta 142 y una puerta hasta arriba (a escala si es más baja).
    const k = h / 220;
    const zo = pl + (82 - PLINTH) * k;
    const zt = zo + 60 * k;
    const g = frontGrid(0, w, pl, zo, fy, KITCHEN.front, 1, [1, 1]);
    const up = frontGrid(0, w, zt, h, fy, KITCHEN.front);
    return [...out, ...g.parts, ...g.cells.flatMap((row) => midBars(row, face)), ...oven(w, fy, zo, zt), ...up.parts, ...up.cells[0].map((c) => barH((c.x0 + c.x1) / 2, face, barLen(c, 30), c.z0 + 4))];
  }
  const cols = w >= 80 ? 2 : 1;
  const g = frontGrid(0, w, pl, h, fy, KITCHEN.front, cols, [0.68, 0.32]);
  out.push(...g.parts);
  // Tiradores de pie en el lado por donde abre cada puerta (en el centro si son dos hojas).
  g.cells.forEach((row, r) =>
    row.forEach((c, i) => {
      const x = cols === 2 && i === 1 ? c.x0 + 4 : c.x1 - 4;
      const len = clamp((c.z1 - c.z0) * 0.3, 10, 40);
      out.push(barV(x, face, len, r === 0 ? c.z1 - len - 6 : c.z0 + 6));
    }),
  );
  return out;
}

/**
 * Módulo de rincón en L (bajo con encimera o alto colgado): un brazo a lo largo de la trasera y otro
 * por el costado izquierdo, de t cm de fondo, con los frentes en las dos caras de dentro.
 */
export function cornerKitchen(w: number, d: number, h: number, t: number, low: boolean): Part[] {
  const top = low ? Math.min(COUNTER, h * 0.08) : 0;
  const pl = low ? Math.min(PLINTH, h * 0.12) : 0;
  const z1 = h - top;
  const e = t - (low ? OVERHANG : HANDLE);
  const b = e - FRONT;
  const fh = z1 - pl - 2 * GAP;
  const len = Math.min(16, (w - e) * 0.4, (d - e) * 0.4);
  const zBar = low ? z1 - 5 : 4;
  const out: Part[] = [
    fbox(0, 0, w, b, pl, z1 - pl, KITCHEN.front),
    fbox(0, b, b, d - b, pl, z1 - pl, KITCHEN.front),
    // Frentes: el del brazo de atrás mira hacia delante, el del costado hacia la derecha.
    fbox(b, b, w - b, FRONT, pl + GAP, fh, KITCHEN.front),
    fbox(b, e + GAP, FRONT, d - e - GAP, pl + GAP, fh, KITCHEN.front),
    barH(w - 6 - len / 2, e, len, zBar),
    fbox(e, d - 6 - len, 1.2, len, zBar - 0.6, 1.2, KITCHEN.handle),
  ];
  if (low) {
    out.push(fbox(0, 0, w, e - 5, 0, pl, KITCHEN.plinth), fbox(0, e - 5, e - 5, d - e + 5, 0, pl, KITCHEN.plinth));
    out.push(fbox(0, 0, w, t, z1, top, KITCHEN.top, 0.4), fbox(0, t, t, d - t, z1, top, KITCHEN.top, 0.4));
  }
  return out;
}

/** Isla: módulos con frentes hacia delante y, detrás, la encimera que vuela para comer en taburetes. */
export function islandParts(w: number, d: number, h: number): Part[] {
  const bar = d >= 80 ? 25 : 0;
  const core = d - bar;
  const n = Math.max(1, Math.round(w / 60));
  const mw = w / n;
  const kinds: BaseKind[] = ['drawers', 'door', 'drawers', 'door'];
  const out: Part[] = [];
  for (let i = 0; i < n; i++) out.push(...shift(baseUnit(mw, core, h, kinds[i % kinds.length], false), i * mw, bar));
  out.push(fbox(0, 0, w, d, h - Math.min(COUNTER, h * 0.08), Math.min(COUNTER, h * 0.08), KITCHEN.top, 0.4));
  return out;
}

// ---------------------------------------------------------------------------
// Muebles de caja: aparador, cómoda, mesilla, archivador, mueble de TV, armario

export interface CaseOpts {
  fin: Fin;
  /** Filas de frentes (en partes, de abajo arriba) y columnas en cada una. */
  rows: number[];
  cols: number;
  /** Alto de las patas (0: en el suelo). */
  legs: number;
  handle: 'knob' | 'bar' | 'none';
  handleFin?: Fin;
}

/** Mueble de caja con frentes (puertas o cajones), sobre patas o en el suelo, con tapa. */
export function caseUnit(w: number, d: number, h: number, o: CaseOpts): Part[] {
  const fy = Math.max(1, d - FRONT - HANDLE);
  const legH = Math.min(o.legs, h * 0.3);
  const out: Part[] = [];
  if (legH > 0) out.push(...legsAt(w, d - HANDLE, legH, o.fin, 3.5, 3, true));
  out.push(fbox(0, 0, w, fy, legH, h - legH - 2, o.fin), fbox(0, 0, w, fy + FRONT, h - 2, 2, o.fin, 0.5));
  const g = frontGrid(1, w - 1, legH + 1, h - 2.4, fy, o.fin, o.cols, o.rows);
  out.push(...g.parts);
  const face = fy + FRONT;
  for (const c of g.cells.flat()) {
    const cx = (c.x0 + c.x1) / 2;
    const cz = (c.z0 + c.z1) / 2;
    if (o.handle === 'knob') out.push(knob(cx, face, cz, o.handleFin ?? 'brass'));
    else if (o.handle === 'bar') out.push(barH(cx, face, clamp((c.x1 - c.x0) * 0.4, 8, 24), cz, o.handleFin ?? 'blackMetal'));
  }
  return out;
}

/** Armario ropero: zócalo, cuerpo y puertas de unos 50 cm con tiradores largos de pie. */
export function wardrobe(w: number, d: number, h: number, fin: Fin = 'lacquer'): Part[] {
  const n = Math.max(1, Math.round(w / 50));
  const fy = Math.max(1, d - FRONT - HANDLE);
  const pl = Math.min(8, h * 0.04);
  const out: Part[] = [fbox(0, 0, w, Math.max(1, d - 5), 0, pl, KITCHEN.plinth), fbox(0, 0, w, fy, pl, h - pl, fin)];
  const g = frontGrid(0, w, pl, h, fy, fin, n);
  out.push(...g.parts);
  // Las puertas abren por parejas: el tirador, en el borde de dentro de cada pareja.
  g.cells[0].forEach((c, i) => {
    const left = i % 2 === 1;
    out.push(barV(left ? c.x0 + 5 : c.x1 - 5, fy + FRONT, Math.min(60, h * 0.28), Math.min(95, h * 0.42), 'steel'));
  });
  return out;
}

// ---------------------------------------------------------------------------
// Asientos

/** Medidas de un sofá de `w` × `d`: brazos y respaldo (las mismas que su símbolo en el plano). */
export const sofaDims = (w: number, d: number) => ({ arm: Math.min(18, w * 0.15), back: Math.min(20, d * 0.22) });

/**
 * Asiento tapizado: patas, base, brazos redondeados, respaldo, y un cojín de asiento y otro de respaldo
 * por plaza, con el asiento a 42 cm. `pillow` pone un cojín de color.
 */
export function upholstered(w: number, d: number, h: number, seats: number, opts: { armL?: boolean; armR?: boolean; pillow?: boolean; fin?: Fin } = {}): Part[] {
  const { arm, back } = sofaDims(w, d);
  const fin = opts.fin ?? 'fabric';
  const armL = opts.armL ?? true;
  const armR = opts.armR ?? true;
  const seat = Math.min(42, h);
  const legH = Math.min(8, seat * 0.2);
  const cushion = Math.min(14, seat * 0.35);
  const armTop = Math.min(60, h);
  const frame = back * 0.55;
  const xs = armL ? arm : 0;
  const xe = armR ? w - arm : w;
  const out: Part[] = [
    ...legsAt(w, d, legH, 'walnut', 4, 5, true),
    fbox(0, 0, w, d, legH, seat - cushion - legH, fin, 2),
    fbox(0, 0, w, frame, legH, h - legH, fin, 4),
  ];
  if (armL) out.push(fbox(0, 0, arm, d, legH, armTop - legH, fin, Math.min(6, arm / 2)));
  if (armR) out.push(fbox(w - arm, 0, arm, d, legH, armTop - legH, fin, Math.min(6, arm / 2)));
  out.push(...cushions(xs, xe, frame, d, seat, h, seats, fin));
  if (opts.pillow && seats > 1) out.push(pillowAt(xs + 3, frame + Math.min(18, d * 0.2), seat, h, (xe - xs) / seats));
  return out;
}

/** Cojines de asiento y de respaldo de `seats` plazas entre xs y xe, del respaldo (y0) al frente (y1). */
function cushions(xs: number, xe: number, y0: number, y1: number, seat: number, h: number, seats: number, fin: Fin): Part[] {
  const out: Part[] = [];
  const cushion = Math.min(14, seat * 0.35);
  const sw = (xe - xs) / seats;
  const bc = Math.min(18, (y1 - y0) * 0.25);
  for (let i = 0; i < seats; i++) {
    const x = xs + i * sw;
    out.push(fbox(x + 0.4, y0, sw - 0.8, y1 - y0 - 0.5, seat - cushion, cushion, fin, 5));
    out.push(fbox(x + 0.4, y0, sw - 0.8, bc, seat, Math.max(4, h - seat - 3), fin, 6));
  }
  return out;
}

/** Cojín de color apoyado en el respaldo. */
const pillowAt = (x: number, y: number, seat: number, h: number, sw: number): Part => fbox(x, y, Math.min(42, sw * 0.6), 12, seat, Math.min(38, (h - seat) * 0.9), 'cushion', 5);

/**
 * Sofá con chaise longue a la derecha: la parte de sentarse (md de fondo) con brazo a la izquierda y la
 * chaise (cw de ancho) hasta el fondo entero.
 */
export function chaiseSofa(w: number, d: number, h: number, md: number, cw: number): Part[] {
  const arm = 18;
  const frame = 20 * 0.55;
  const seat = Math.min(42, h);
  const legH = Math.min(8, seat * 0.2);
  const cushion = Math.min(14, seat * 0.35);
  const base = seat - cushion - legH;
  const left = legsAt(w - cw, md, legH, 'walnut', 4, 5, true);
  return [
    left[0],
    left[2],
    ...shift(legsAt(cw, d, legH, 'walnut', 4, 5, true), w - cw, 0),
    fbox(0, 0, w, md, legH, base, 'fabric', 2),
    fbox(w - cw, 0, cw, d, legH, base, 'fabric', 2),
    fbox(0, 0, w, frame, legH, h - legH, 'fabric', 4),
    fbox(0, 0, arm, md, legH, Math.min(60, h) - legH, 'fabric', 6),
    ...cushions(arm, w - cw, frame, md, seat, h, 2, 'fabric'),
    ...cushions(w - cw, w, frame, d, seat, h, 1, 'fabric'),
    pillowAt(arm + 3, frame + Math.min(18, (md - frame) * 0.25), seat, h, (w - cw - arm) / 2),
  ];
}

/**
 * Silla de madera con asiento tapizado y respaldo de tabla, en x0…x0 + w e y0…y0 + d, con la trasera
 * en y0 (o en y0 + d con `flip`, para las del otro lado de la mesa).
 */
export function chairParts(x0: number, y0: number, w: number, d: number, h: number, flip = false): Part[] {
  const seat = Math.min(45, h);
  const lg = 3.5;
  const P = (lx: number, ly: number, pw: number, pd: number, z0: number, ph: number, fin: Fin, r?: number) => fbox(x0 + lx, flip ? y0 + d - ly - pd : y0 + ly, pw, pd, z0, ph, fin, r);
  const bh = Math.min(22, (h - seat) * 0.6);
  return [
    P(1.5, d - lg - 1.5, lg, lg, 0, seat - 4, 'oak'),
    P(w - lg - 1.5, d - lg - 1.5, lg, lg, 0, seat - 4, 'oak'),
    P(1.5, 1, lg, lg, 0, h, 'oak'),
    P(w - lg - 1.5, 1, lg, lg, 0, h, 'oak'),
    P(0.5, 2, w - 1, d - 2.5, seat - 4, 4, 'fabricWarm', 1.5),
    P(1.5 + lg, 1.5, w - 3 - 2 * lg, 2.5, h - bh - 3, bh, 'oak', 1),
  ];
}

/** Mesa de patas con faldones bajo el tablero de aristas suaves. */
export function tableParts(w: number, d: number, h: number, fin: Fin = 'oak', legFin: Fin = fin): Part[] {
  const t = 4;
  const s = 6;
  const apron = Math.min(8, h * 0.12);
  const za = h - t - apron;
  return [
    fbox(0, 0, w, d, h - t, t, fin, 0.8),
    ...legsAt(w, d, h - t, legFin, s, 4),
    fbox(4 + s, 5, w - 8 - 2 * s, 2, za, apron, fin),
    fbox(4 + s, d - 7, w - 8 - 2 * s, 2, za, apron, fin),
    fbox(5, 4 + s, 2, d - 8 - 2 * s, za, apron, fin),
    fbox(w - 7, 4 + s, 2, d - 8 - 2 * s, za, apron, fin),
  ];
}

// ---------------------------------------------------------------------------
// Cama

/**
 * Cama: base de madera sobre patas, cabecero tapizado de hb cm, colchón, nórdico que cae por los lados
 * con el embozo doblado y una almohada por plaza (donde las pinta el símbolo del plano).
 */
export function bedParts(w: number, d: number, h: number, pillows: number, hb = 7): Part[] {
  const top = Math.min(50, h);
  const legH = Math.min(8, top * 0.16);
  const baseTop = top - 20;
  const out: Part[] = [
    ...legsAt(w, d, legH, 'walnut', 5, 4),
    fbox(0, hb, w, d - hb, legH, baseTop - legH, 'oak', 1),
    fbox(0, 0, w, hb, legH, h - legH, 'fabricWarm', 3),
    fbox(2, hb + 1, w - 4, d - hb - 3, baseTop, top - baseTop, 'mattress', 4),
  ];
  // Nórdico: de debajo de las almohadas a los pies, un poco más ancho que el colchón.
  const from = hb + 35;
  out.push(fbox(0.5, from, w - 1, d - from - 0.5, baseTop + 4, top - baseTop - 2.5, 'duvet', 3));
  out.push(fbox(0.5, from, w - 1, 14, top - 1, 2.5, 'linen', 1.2));
  const pw = (w - 12 - (pillows - 1) * 6) / pillows;
  for (let i = 0; i < pillows; i++) out.push(fbox(6 + i * (pw + 6), hb + 6, pw, 22, top - 3, 13, 'linen', 6));
  return out;
}

// ---------------------------------------------------------------------------
// Lo que hay en las baldas

const BOOKS: Fin[] = ['bookNavy', 'bookRed', 'bookCream', 'bookGreen', 'bookOchre', 'bookGrey'];
/** Reparto que parece al azar pero sale siempre igual (0…1). */
const rnd = (i: number) => {
  const v = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * Libros de pie en una balda de x0 a x1, apoyados en z, en un hueco de `space` cm de alto y d de
 * fondo: grupos de lomos de colores y gruesos distintos, con huecos entre ellos.
 */
export function books(x0: number, x1: number, z: number, space: number, d: number, seed: number): Part[] {
  const out: Part[] = [];
  const maxH = Math.min(30, space - 2);
  if (maxH < 8 || x1 - x0 < 10) return out;
  let x = x0 + rnd(seed) * (x1 - x0) * 0.15;
  let i = 0;
  while (x < x1 - 3) {
    const run = 4 + Math.floor(rnd(seed * 7 + i) * 7);
    for (let k = 0; k < run && x < x1 - 3; k++, i++) {
      const t = Math.min(2.2 + rnd(seed * 31 + i) * 2.6, x1 - x);
      const bh = maxH * (0.68 + rnd(seed * 17 + i) * 0.32);
      out.push(fbox(x, d * 0.12, t, d * 0.78, z, bh, BOOKS[Math.floor(rnd(seed * 13 + i) * BOOKS.length)]));
      x += t + 0.15;
    }
    x += 6 + rnd(seed * 5 + i) * (x1 - x0) * 0.25;
  }
  return out;
}

/** Botes de cerámica con tapa de madera y cajas de colores en una balda de despensa. */
export function jars(x0: number, x1: number, z: number, space: number, d: number, seed: number): Part[] {
  const out: Part[] = [];
  const maxH = Math.min(28, space - 3);
  if (maxH < 8) return out;
  let x = x0 + 2;
  let i = 0;
  while (x < x1 - 8) {
    if (rnd(seed * 11 + i) < 0.55) {
      const r = Math.min(6, d * 0.3, (x1 - x) / 2 - 0.5);
      if (r < 3) break;
      const jh = maxH * (0.55 + rnd(seed * 3 + i) * 0.35);
      out.push(fcyl(x + r, d * 0.45, r, z, jh, 'ceramic'), fcyl(x + r, d * 0.45, r * 0.95, z + jh, 1.5, 'oak'));
      x += 2 * r + 2;
    } else {
      const bw = Math.min(8 + rnd(seed * 19 + i) * 6, x1 - x);
      out.push(fbox(x, d * 0.2, bw, d * 0.55, z, maxH * (0.7 + rnd(seed * 23 + i) * 0.3), BOOKS[Math.floor(rnd(seed * 29 + i) * BOOKS.length)]));
      x += bw + 2;
    }
    i++;
  }
  return out;
}

/**
 * Una pieza de menaje puesta en una balda desde x, con `room` cm libres a lo ancho, apoyada en z, en
 * un hueco de `space` cm de alto y d de fondo: su ancho y sus piezas, o null si no cabe.
 */
type Ware = (x: number, room: number, z: number, space: number, d: number, seed: number) => { w: number; parts: Part[] } | null;
/** `lean`: va apoyada en la pared (platos de pie, la tabla de cortar), así que no sale en la fila de delante. */
type WareKind = { put: Ware; lean?: true };

const MUGS: Fin[] = ['ceramic', 'glazeBlue', 'glazeSage', 'terracotta'];
const PANTRY: Fin[] = ['pasta', 'rice', 'lentils'];

const WARE: WareKind[] = [
  // Platos de pie contra la pared: dos llanos y uno de postre delante, más pequeño y de otro color.
  {
    lean: true,
    put(x, room, z, space, d) {
      const D = Math.min(26, space - 1, room);
      if (D < 16 || d < 8) return null;
      const plate = (i: number, k: number, fin: Fin) => fdisc(x + D / 2, 0.5 + i * 1.4, 1, (D * k) / 2, z, D * k, fin);
      return { w: D, parts: [plate(0, 1, 'ceramic'), plate(1, 1, 'ceramic'), plate(2, 0.78, 'glazeSage')] };
    },
  },
  // Pila de platos, un poco abiertos hacia arriba.
  {
    put(x, room, z, space, d, seed) {
      const R = Math.min(13, d * 0.45, room / 2);
      const n = Math.min(6, Math.floor((space - 1) / 1.6));
      if (R < 7.5 || n < 3) return null;
      const fin: Fin = rnd(seed) < 0.5 ? 'ceramic' : 'glazeSage';
      return { w: 2 * R, parts: Array.from({ length: n }, (_, i) => fcyl(x + R, d / 2, R / 1.08, z + i * 1.6, 1.2, fin, 1.08)) };
    },
  },
  // Tres cuencos encajados unos en otros.
  {
    put(x, room, z, space, d, seed) {
      const R = Math.min(8, d * 0.42, room / 2);
      const bh = R * 0.7;
      if (R < 5 || space < bh + 5.5) return null;
      const fin: Fin = rnd(seed) < 0.5 ? 'glazeBlue' : 'ceramic';
      return { w: 2 * R, parts: [0, 1, 2].map((i) => fcyl(x + R, d / 2, R / 1.6, z + i * 2.4, bh, fin, 1.6)) };
    },
  },
  // Tazas de colores, con el asa a la derecha.
  {
    put(x, room, z, space, d, seed) {
      const r = 4;
      const step = 11.5;
      const n = Math.min(3, Math.floor((room + 1.3) / step));
      if (n < 2 || space < 10.5 || d < 2 * r + 2) return null;
      const out: Part[] = [];
      for (let i = 0; i < n; i++) {
        const cx = x + r + i * step;
        const fin = MUGS[Math.floor(rnd(seed * 7 + i) * MUGS.length)];
        out.push(fcyl(cx, d / 2, r, z, 9, fin), fbox(cx + r - 0.4, d / 2 - 0.6, 2.6, 1.2, z + 2, 5, fin, 0.5));
      }
      return { w: n * step - 1.3, parts: out };
    },
  },
  // Tarros de cristal con pasta, arroz o lentejas y tapa de madera.
  {
    put(x, room, z, space, d, seed) {
      const r = Math.min(5, d * 0.3);
      const step = 2 * r + 1.5;
      const n = Math.min(3, Math.floor((room + 1.5) / step));
      const top = Math.min(22, space - 2);
      if (r < 3.5 || n < 2 || top < 12) return null;
      const out: Part[] = [];
      for (let i = 0; i < n; i++) {
        const cx = x + r + i * step;
        const jh = top * (0.65 + 0.35 * rnd(seed * 5 + i)) - 1.8;
        out.push(
          cyl(cx, d / 2, r, r, z, jh, 'glass'),
          fcyl(cx, d / 2, r - 0.5, z + 0.3, jh * (0.45 + 0.4 * rnd(seed * 9 + i)), PANTRY[Math.floor(rnd(seed * 11 + i) * PANTRY.length)]),
          fcyl(cx, d / 2, r, z + jh, 1.8, 'oak'),
        );
      }
      return { w: n * step - 1.5, parts: out };
    },
  },
  // Olla de acero o de cobre, con tapa, pomo y asas.
  {
    put(x, room, z, space, d, seed) {
      const r = Math.min(11, d * 0.42, (room - 5) / 2);
      const ph = Math.min(14, space - 4.5);
      if (r < 7 || ph < 8) return null;
      const fin: Fin = rnd(seed) < 0.5 ? 'steel' : 'copper';
      const cx = x + r + 2.5;
      const cy = d / 2;
      return {
        w: 2 * r + 5,
        parts: [
          fcyl(cx, cy, r, z, ph, fin),
          fcyl(cx, cy, r * 0.97, z + ph, 1, fin, 0.92),
          fcyl(cx, cy, 1.4, z + ph + 1, 1.8, 'blackMetal'),
          fbox(x, cy - 1.5, 2.7, 3, z + ph - 3.5, 1.4, 'blackMetal', 0.5),
          fbox(cx + r - 0.2, cy - 1.5, 2.7, 3, z + ph - 3.5, 1.4, 'blackMetal', 0.5),
        ],
      };
    },
  },
  // Tabla de cortar de pie contra la pared, con su asa arriba.
  {
    lean: true,
    put(x, room, z, space, d) {
      const bw = Math.min(26, room);
      const bh = Math.min(42, space - 1);
      if (bw < 16 || bh < 24 || d < 6) return null;
      const body = bh - 7;
      return { w: bw, parts: [fbox(x, 0.3, bw, 2, z, body, 'walnut', 1), fbox(x + bw / 2 - 4, 0.3, 8, 2, z + body - 0.5, 7.5, 'walnut', 1)] };
    },
  },
  // Hierbas aromáticas en una maceta de barro.
  {
    put(x, room, z, space, d) {
      const r = Math.min(6, d * 0.35, room / 2);
      if (r < 4.5 || space < 2.7 * r + 1) return null;
      const ph = r * 1.4;
      const cx = x + r;
      return {
        w: 2 * r,
        parts: [
          fcyl(cx, d / 2, r / 1.15, z, ph, 'terracotta', 1.15),
          fball(cx - r * 0.25, d / 2, r * 0.75, r * 0.75, z + ph - 1, r * 1.3, 'herb'),
          fball(cx + r * 0.3, d / 2, r * 0.65, r * 0.65, z + ph - 1, r * 1.1, 'herb'),
        ],
      };
    },
  },
  // Vasos de cristal.
  {
    put(x, room, z, space, d) {
      const r = 3.4;
      const step = 2 * r + 1;
      const n = Math.min(3, Math.floor((room + 1) / step));
      if (n < 2 || space < 12 || d < 8) return null;
      return { w: n * step - 1, parts: Array.from({ length: n }, (_, i) => cyl(x + r + i * step, d / 2, r, r, z, 11, 'glass')) };
    },
  },
];

/** Una fila de menaje a lo largo de la balda, de y = 0 a d; `lean`, con lo que va apoyado en la pared. */
function wareRow(x0: number, x1: number, z: number, space: number, d: number, seed: number, lean: boolean): Part[] {
  const out: Part[] = [];
  const kinds = lean ? WARE : WARE.filter((k) => !k.lean);
  let x = x0 + 1 + rnd(seed) * 5;
  let last = -1;
  for (let i = 0; i < 30; i++) {
    const start = Math.floor(rnd(seed * 13 + i * 7) * kinds.length);
    let put: { w: number; parts: Part[] } | null = null;
    for (let t = 0; t < kinds.length && !put; t++) {
      const j = (start + t) % kinds.length;
      if (j === last) continue;
      put = kinds[j].put(x, x1 - x, z, space, d, seed * 31 + i);
      if (put) last = j;
    }
    if (!put) break;
    out.push(...put.parts);
    x += put.w + 2 + rnd(seed * 3 + i) * 5;
  }
  return out;
}

/**
 * Menaje de cocina en una balda de x0 a x1, apoyado en z, en un hueco de `space` cm de alto y d de
 * fondo: platos de pie y apilados, cuencos, tazas, tarros de cristal, ollas, una tabla de cortar,
 * hierbas aromáticas y vasos, sin repetir dos seguidos y con huecos entre ellos. En una balda honda (30
 * cm o más), en dos filas: detrás, también lo que va apoyado en la pared; delante, lo demás.
 */
export function kitchenware(x0: number, x1: number, z: number, space: number, d: number, seed: number): Part[] {
  if (d < 30) return wareRow(x0, x1, z, space, d, seed, true);
  const half = d / 2;
  return [...wareRow(x0, x1, z, space, half, seed, true), ...shift(wareRow(x0, x1, z, space, half, seed + 50, false), 0, half)];
}

// ---------------------------------------------------------------------------
// Fuego

/**
 * Lecho de brasas de x0 a x1 y de y0 a y1, sobre z, con llamas finas encima: más altas en el centro y
 * una delante y otra detrás, si hay fondo. `flame`: alto de las más altas; `round`, brasas en óvalo.
 */
export function fire(x0: number, x1: number, y0: number, y1: number, z: number, flame: number, round = false): Part[] {
  const bed = round ? fcylE((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, z, 2.5, 'ember', 1, 'dark') : fbox(x0, y0, x1 - x0, y1 - y0, z, 2.5, 'ember', 1, 'dark');
  const out: Part[] = [bed];
  const n = clamp(Math.round((x1 - x0) / 8), 2, 12);
  const depth = y1 - y0;
  const cy = (y0 + y1) / 2;
  const rx = Math.min(3, (x1 - x0) / n / 1.6);
  const ry = Math.max(0.1, Math.min(depth / 4, 2.5));
  for (let i = 0; i < n; i++) {
    const cx = x0 + ((x1 - x0) * (i + 0.5)) / n;
    const mid = 1 - Math.abs((i + 0.5) / n - 0.5) * 1.2;
    const y = depth > 4 ? cy + (i % 2 ? 0.15 : -0.15) * depth * (round ? mid : 1) : cy;
    out.push(fball(cx, y, rx, ry, z + 1.5, flame * mid * (0.65 + 0.35 * rnd(i * 3 + 1)), 'flame', 'light'));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Baño

/** Grifo: caño de pie y salida hacia delante, en (cx, cy) sobre z. */
export const tap = (cx: number, cy: number, z: number, h = 22, reach = 12): Part[] => [fcyl(cx, cy, 1.6, z, h, 'chrome'), fbox(cx - 1, cy, 2, reach, z + h - 2.5, 2.5, 'chrome', 0.9)];

/**
 * Lavabo con mueble suspendido de madera y encimera de cerámica con un seno (y su grifo) en cada
 * centro de `basins` (en partes del ancho).
 */
export function vanity(w: number, d: number, h: number, basins: number[]): Part[] {
  const topH = Math.min(12, h * 0.15);
  const z0 = Math.min(25, h * 0.3);
  const fy = Math.max(1, d - 3 - FRONT);
  const g = frontGrid(0.5, w - 0.5, z0, h - topH, fy, 'oak', basins.length);
  const out: Part[] = [
    fbox(0, 0, w, fy, z0, h - topH - z0, 'oak'),
    ...g.parts,
    ...g.cells[0].map((c) => barH((c.x0 + c.x1) / 2, fy + FRONT, clamp((c.x1 - c.x0) * 0.4, 10, 26), c.z1 - 5, 'chrome')),
    fbox(0, 0, w, d, h - topH, topH, 'ceramic', 1.5),
  ];
  for (const k of basins) {
    const bw = Math.min(w / basins.length - 10, 50);
    out.push(fbox(w * k - bw / 2, d * 0.32, bw, d * 0.55, h - 0.6, 0.8, 'ceramicShade', 6, 'dark'), ...tap(w * k, d * 0.15, h));
  }
  return out;
}

/** Inodoro de cerámica: cisterna con pulsador, pie que se abre hacia la taza, taza y tapa. */
export function toiletParts(w: number, d: number, h: number): Part[] {
  const tank = 16;
  const cy = tank + (d - tank) / 2;
  const rx = w / 2 - 1;
  const ry = (d - tank) / 2;
  const tankH = Math.min(80, h * 2);
  return [
    fbox(0, 0, w, tank, 0, tankH, 'ceramic', 3),
    fbox(w / 2 - 4, tank / 2 - 3, 8, 6, tankH, 0.6, 'chrome', 0.3),
    fcylE(w / 2, cy, rx * 0.55, ry * 0.6, 0, h - 14, 'ceramic', 1.5),
    fcylE(w / 2, cy, rx, ry, h - 14, 11, 'ceramic'),
    fcylE(w / 2, cy, rx, ry, h - 3, 3, 'lacquer'),
  ];
}

/** Bidé: pie, taza, el hueco de dentro y su grifo. */
export function bidetParts(w: number, d: number, h: number): Part[] {
  return [
    fcylE(w / 2, d / 2, (w / 2) * 0.55, (d / 2) * 0.6, 0, h - 14, 'ceramic', 1.5),
    fcylE(w / 2, d / 2, w / 2, d / 2, h - 14, 14, 'ceramic'),
    fcylE(w / 2, d / 2 + 3, w / 2 - 6, d / 2 - 9, h, 0.3, 'ceramicShade', 1, 'dark'),
    ...tap(w / 2, 8, h, 7, 6),
  ];
}

/** Lavadora: caja blanca, franja de mandos y puerta redonda de cristal con aro cromado. */
export function washerParts(w: number, d: number, h: number): Part[] {
  const r = Math.min(w, h) * 0.3;
  const zc = h * 0.45;
  return [
    fbox(0, 0, w, d - 1, 0, h, 'lacquer', 1.5),
    fbox(1, d - 1, w - 2, 0.6, h - 12, 10, 'lacquerGrey'),
    fdisc(w / 2, d - 1, 0.6, r, zc - r, 2 * r, 'chrome'),
    fdisc(w / 2, d - 0.4, 0.4, r * 0.8, zc - r * 0.8, 1.6 * r, 'blackGlass', 'dark'),
  ];
}

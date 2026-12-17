// Catálogo de muebles precargados. Cada mueble se dibuja con unas pocas primitivas en 2D (símbolo de
// plano) y en 3D (cajas y cilindros, como en el artefacto), calculadas a partir de sus medidas, así
// que se pueden cambiar ancho, fondo y alto sin deformar los detalles.
//
// Coordenadas propias de cada mueble: origen en la esquina trasera izquierda, x a lo ancho (0…w) e
// y a lo hondo (0…d), de la trasera (contra la pared) al frente. Alturas desde la base del mueble.

export type Fill = 'paper' | 'none' | 'dark' | 'glass';

export type Prim =
  | { k: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill?: Fill; dash?: boolean }
  | { k: 'line'; x1: number; y1: number; x2: number; y2: number; dash?: boolean }
  | { k: 'ellipse'; cx: number; cy: number; rx: number; ry: number; fill?: Fill; dash?: boolean };

export type Mat = 'furn' | 'dark' | 'glass';

export type Part =
  | { k: 'box'; x: number; y: number; w: number; d: number; z0: number; h: number; m: Mat }
  | { k: 'cyl'; cx: number; cy: number; rx: number; ry: number; z0: number; h: number; m: Mat };

export type Category = 'salon' | 'comedor' | 'dormitorio' | 'cocina' | 'bano' | 'trabajo' | 'otros';

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'salon', label: 'Salón' },
  { id: 'comedor', label: 'Comedor' },
  { id: 'dormitorio', label: 'Dormitorio' },
  { id: 'cocina', label: 'Cocina' },
  { id: 'bano', label: 'Baño' },
  { id: 'trabajo', label: 'Trabajo' },
  { id: 'otros', label: 'Otros' },
];

export interface CatalogItem {
  id: string;
  name: string;
  cat: Category;
  /** Medidas por defecto en cm. */
  w: number;
  d: number;
  h: number;
  /** Altura a la que se cuelga (muebles altos, campana). */
  z0?: number;
  plan(w: number, d: number): Prim[];
  body(w: number, d: number, h: number): Part[];
}

// ---------------------------------------------------------------------------
// Ayudas

type RectOpts = { r?: number; fill?: Fill; dash?: boolean };
const rect = (x: number, y: number, w: number, h: number, o: RectOpts = {}): Prim => ({ k: 'rect', x, y, w, h, ...o });
const line = (x1: number, y1: number, x2: number, y2: number, dash = false): Prim => ({ k: 'line', x1, y1, x2, y2, dash });
const ellipse = (cx: number, cy: number, rx: number, ry: number, o: { fill?: Fill; dash?: boolean } = {}): Prim => ({ k: 'ellipse', cx, cy, rx, ry, ...o });
const circle = (cx: number, cy: number, r: number, o: { fill?: Fill; dash?: boolean } = {}) => ellipse(cx, cy, r, r, o);
const box = (x: number, y: number, w: number, d: number, z0: number, h: number, m: Mat = 'furn'): Part => ({ k: 'box', x, y, w, d, z0, h, m });
const cyl = (cx: number, cy: number, rx: number, ry: number, z0: number, h: number, m: Mat = 'furn'): Part => ({ k: 'cyl', cx, cy, rx, ry, z0, h, m });
const lim = (v: number, max: number) => Math.min(v, max);

/** Cuatro patas cuadradas en las esquinas. */
const legs = (w: number, d: number, h: number, s = 5, inset = 3): Part[] => [
  box(inset, inset, s, s, 0, h),
  box(w - inset - s, inset, s, s, 0, h),
  box(inset, d - inset - s, s, s, 0, h),
  box(w - inset - s, d - inset - s, s, s, 0, h),
];

/** Mesa de patas: tablero de 4 cm. */
const tableBody = (w: number, d: number, h: number): Part[] => [box(0, 0, w, d, h - 4, 4), ...legs(w, d, h - 4, 6, 4)];

/** Mueble de caja sencillo con una línea en el frente (cajones, puertas). */
const cabinet = (front = true) => ({
  plan: (w: number, d: number): Prim[] => [rect(0, 0, w, d), ...(front ? [line(0, d - 3, w, d - 3)] : [])],
  body: (w: number, d: number, h: number): Part[] => [box(0, 0, w, d, 0, h)],
});

function sofa(seats: number) {
  const dims = (w: number, d: number) => ({ arm: lim(18, w * 0.15), back: lim(20, d * 0.22) });
  return {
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
    plan: (w, d) => [rect(0, 0, w, d), rect(2, 2, w - 4, d - 4, { fill: 'none' })],
    body: (w, d, h) => {
      const out: Part[] = [box(0, 0, 2, d, 0, h), box(w - 2, 0, 2, d, 0, h), box(0, 0, w, 1.5, 0, h)];
      const n = Math.max(2, Math.round(h / 38));
      for (let i = 0; i <= n; i++) out.push(box(2, 0, w - 4, d, Math.min(h - 2, (h / n) * i), 2));
      return out;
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
];

const BY_ID = new Map(CATALOG.map((i) => [i.id, i]));

/** Mueble del catálogo; si el tipo no existe (un fichero de otra versión), el mueble a medida. */
export const catalogItem = (type: string): CatalogItem => BY_ID.get(type) ?? BY_ID.get('caja')!;

export const hasCatalogItem = (type: string): boolean => BY_ID.has(type);

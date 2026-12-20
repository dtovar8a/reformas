// Del plano a piezas 3D, sin Three.js: tramos de muro, antepechos y dinteles, vidrios, hojas de puerta
// y suelos. La escena (scene.ts) solo convierte estas piezas en mallas, así que esto se puede probar
// sin WebGL.
//
// Coordenadas: las del plano en cm (x a la derecha, y hacia abajo) y z hacia arriba, desde el suelo.

import { add, mul } from '../model/geometry';
import { diffWalls } from '../model/diff';
import { openingRange, openingsOfWall, planBounds, wallFrame, wallPieces, type Bounds } from '../model/plan';
import { detectRooms } from '../model/rooms';
import { furnitureAxes } from '../model/furniture';
import { catalogItem, type Fin, type Mat } from '../furniture/catalog';
import type { Id, Plan, RoomUse, Vec } from '../model/types';
import { isSeparator, isWindowKind } from '../model/types';
import { finishPanels, floorColor } from '../model/finishes';
import { FIXTURES } from '../model/fixtures';

/** Altura de corte, como en el artefacto: por encima de ella los muros no se dibujan. */
export const CUT_HEIGHT = 120;

/** Prisma recto apoyado en el plano: un rectángulo de largo × grueso, girado, de z0 a z1. */
export interface Box {
  /** Centro en planta. */
  c: Vec;
  /** Dirección del largo (unitaria). */
  u: Vec;
  length: number;
  thickness: number;
  z0: number;
  z1: number;
}

export type WallPart = Box & { wallId: Id; kind: 'wall' | 'sill' | 'lintel'; carga: boolean };

export interface Pane extends Box {
  openingId: Id;
}

export interface Leaf extends Box {
  openingId: Id;
  entry: boolean;
  /** Vidrio de una hoja acristalada (el marco va en hojas aparte). */
  glass?: boolean;
}

/**
 * Pieza de un mueble: un prisma, un cilindro (elíptico, que puede abrirse o cerrarse hacia arriba), un
 * elipsoide o un disco de cara al frente, ya en coordenadas del plano. `color` la pinta (complementos);
 * `fin` le da el acabado de mueble (solo con los acabados encendidos); sin ninguno, va su material.
 * `r` redondea las aristas de una caja.
 */
export type FurniturePart = { furnitureId: Id; m: Mat; color?: string; fin?: Fin } & (
  | { shape: 'box'; box: Box; r?: number }
  | { shape: 'cyl'; c: Vec; rx: number; ry: number; /** Giro del eje rx, en radianes. */ angle: number; z0: number; z1: number; /** Radio de arriba en partes del de abajo. */ taper?: number }
  | { shape: 'ball'; c: Vec; rx: number; ry: number; angle: number; z0: number; z1: number }
  /** Disco de cara al frente: c es su centro en planta, rx su radio a lo ancho y thickness su grueso. */
  | { shape: 'disc'; c: Vec; rx: number; thickness: number; angle: number; z0: number; z1: number }
);

export interface Floor {
  key: string;
  polygon: Vec[];
  use: RoomUse | null;
  name: string;
  area: number;
  labelAt: Vec;
  /** Color del suelo puesto en los acabados; sin él, el de la zona. */
  color?: string;
}

export interface Model3D {
  walls: WallPart[];
  panes: Pane[];
  leaves: Leaf[];
  floors: Floor[];
  /** Paños de pintura y alicatado por dentro de las estancias. */
  finishes: FinishPart[];
  /** Instalaciones: placas en la pared, puntos de luz en el techo, desagües en el suelo. */
  fixtures: (Box & { fixtureId: Id })[];
  furniture: FurniturePart[];
  /** Obras respecto al plano de referencia, si se ha dado. */
  demolished: Box[];
  added: Box[];
  bounds: Bounds | null;
  /** Altura máxima de lo dibujado. */
  top: number;
}

export interface Options {
  /** Altura de corte en cm, o null para ver los muros enteros. */
  cut: number | null;
  /** Plano con el que comparar para mostrar las obras. */
  ref?: Plan | null;
  /** Incluir los muebles (por defecto, sí). */
  furniture?: boolean;
  /** Acabados: suelos con su color y paredes pintadas o alicatadas (por defecto, sí). */
  finishes?: boolean;
}

export interface FinishPart extends Box {
  kind: 'paint' | 'tile';
  color: string;
}

/** Grosor de los paños de acabado y separación de la cara del muro. */
const FINISH = 0.6;

const LEAF = 4;
const PANE = 2;
/** Marco de las hojas acristaladas. */
const FRAME = 6;

function box(a: Vec, u: Vec, s: number, e: number, thickness: number, z0: number, z1: number): Box {
  return { c: add(a, mul(u, (s + e) / 2)), u, length: e - s, thickness, z0, z1 };
}

/** Trozo de muro: de `s` a `e` a lo largo y de `z0` a `z1` de alto. */
type Piece = [number, number, number, number];

/** Quita un hueco de los trozos de un muro. */
function cutPieces(pieces: Piece[], [hs, he, hz0, hz1]: Piece): Piece[] {
  const out: Piece[] = [];
  for (const p of pieces) {
    const [s, e, z0, z1] = p;
    if (he <= s || hs >= e || hz1 <= z0 || hz0 >= z1) {
      out.push(p);
      continue;
    }
    if (hs > s) out.push([s, hs, z0, z1]);
    if (he < e) out.push([he, e, z0, z1]);
    const ms = Math.max(s, hs);
    const me = Math.min(e, he);
    if (hz0 > z0) out.push([ms, me, z0, hz0]);
    if (hz1 < z1) out.push([ms, me, hz1, z1]);
  }
  return out;
}

/**
 * Huecos que abren en un muro los muebles que lo atraviesan centrados en él (chimeneas de doble cara):
 * todo su ancho y su alto, que ocupa su cuerpo. Así el hogar se ve de lado a lado y las caras del mueble
 * no coinciden con las del muro.
 */
function throughHoles(plan: Plan, f: ReturnType<typeof wallFrame>): Piece[] {
  const out: Piece[] = [];
  for (const m of Object.values(plan.furniture)) {
    if (!catalogItem(m.type).through) continue;
    const rel = { x: m.x - f.a.x, y: m.y - f.a.y };
    const along = rel.x * f.u.x + rel.y * f.u.y;
    const off = rel.x * f.n.x + rel.y * f.n.y;
    const { ux } = furnitureAxes(m.rotation);
    const dir = ux.x * f.u.x + ux.y * f.u.y;
    if (Math.abs(off) > 1 || along < 0 || along > f.length || Math.abs(dir) < 0.99) continue;
    out.push([along - m.width / 2, along + m.width / 2, m.elevation, m.elevation + m.height]);
  }
  return out;
}

export function buildModel(plan: Plan, opts: Options): Model3D {
  const walls: WallPart[] = [];
  const panes: Pane[] = [];
  const leaves: Leaf[] = [];
  let top = 0;
  const clip = (h: number) => (opts.cut === null ? h : Math.min(h, opts.cut));

  for (const w of Object.values(plan.walls)) {
    if (isSeparator(w)) continue;
    const f = wallFrame(plan, w);
    const h = clip(w.height);
    top = Math.max(top, h);
    const carga = w.kind === 'carga';
    let pieces: Piece[] = wallPieces(plan, w).map(([s, e]) => [s, e, 0, h]);
    for (const hole of throughHoles(plan, f)) pieces = cutPieces(pieces, hole);
    for (const [s, e, z0, z1] of pieces) if (e - s > 0.1 && z1 - z0 > 0.1) walls.push({ ...box(f.a, f.u, s, e, w.thickness, z0, z1), wallId: w.id, kind: 'wall', carga });

    for (const o of openingsOfWall(plan, w.id)) {
      const [s0, e0] = openingRange(o);
      const s = Math.max(0, s0);
      const e = Math.min(f.length, e0);
      if (e - s < 0.1) continue;
      const sill = Math.min(o.sill, h);
      if (sill > 0.1) walls.push({ ...box(f.a, f.u, s, e, w.thickness, 0, sill), wallId: w.id, kind: 'sill', carga });
      if (o.head < h - 0.1) walls.push({ ...box(f.a, f.u, s, e, w.thickness, o.head, h), wallId: w.id, kind: 'lintel', carga });
      const glassTop = Math.min(o.head, h);

      if (isWindowKind(o.kind)) {
        if (glassTop - o.sill > 0.1) panes.push({ ...box(f.a, f.u, s, e, PANE, o.sill, glassTop), openingId: o.id });
        continue;
      }
      const leafTop = Math.min(o.head, h);
      if (leafTop < 0.1) continue;
      const entry = !!o.entry;
      const width = e - s;
      const hingeAt = o.hinge === 'a' ? s : e;
      const hingeP = add(f.a, mul(f.u, hingeAt));
      const nSide = mul(f.n, o.side);
      if (o.kind === 'doble') {
        // Dos hojas de medio ancho, cada una en su jamba, abiertas a 90° hacia el mismo lado. La
        // exterior: marco y vidrio.
        const half = width / 2;
        for (const at of [s, e]) {
          const inner = add(add(f.a, mul(f.u, at)), mul(nSide, w.thickness / 2));
          const piece = (from: number, len: number, z0: number, z1: number, glass = false) =>
            leaves.push({ c: add(inner, mul(nSide, from + len / 2)), u: nSide, length: len, thickness: glass ? PANE : LEAF, z0, z1, openingId: o.id, entry, ...(glass ? { glass } : {}) });
          if (!o.exterior) piece(0, half, 0, leafTop);
          else {
            const fr = Math.min(FRAME, half / 4);
            piece(0, fr, 0, leafTop);
            piece(half - fr, fr, 0, leafTop);
            piece(fr, half - 2 * fr, 0, Math.min(fr * 1.6, leafTop));
            piece(fr, half - 2 * fr, Math.max(0, leafTop - fr), leafTop);
            if (leafTop - fr - fr * 1.6 > 1) piece(fr, half - 2 * fr, fr * 1.6, leafTop - fr, true);
          }
        }
      } else if (o.kind === 'abatible') {
        // Abierta a 90°, como en el plano: la hoja sale del muro por el lado de apertura.
        const inner = add(hingeP, mul(nSide, w.thickness / 2));
        leaves.push({ c: add(inner, mul(nSide, width / 2)), u: nSide, length: width, thickness: LEAF, z0: 0, z1: leafTop, openingId: o.id, entry });
      } else if (o.kind === 'corredera') {
        // Hoja por fuera del muro, recogida junto al hueco.
        const off = w.thickness / 2 + 3 + LEAF / 2;
        const dir = o.hinge === 'a' ? -1 : 1;
        const c = add(add(hingeP, mul(f.u, (dir * width) / 2)), mul(nSide, off));
        leaves.push({ c, u: f.u, length: width, thickness: LEAF, z0: 0, z1: leafTop, openingId: o.id, entry });
      }
      // Empotrada: la hoja queda dentro del muro. Paso: no tiene hoja.
    }
  }

  const rooms = detectRooms(plan).rooms;
  const withFinishes = opts.finishes !== false;
  const floors: Floor[] = rooms.map((r) => {
    const color = withFinishes ? floorColor(r) : null;
    return { key: r.key, polygon: r.polygon, use: r.use, name: r.name, area: r.area, labelAt: r.labelAt, ...(color ? { color } : {}) };
  });
  const finishes: FinishPart[] = [];
  if (withFinishes) {
    for (const r of rooms) {
      for (const p of finishPanels(plan, r, opts.cut)) {
        const c = add(add(p.a, mul(p.u, (p.t0 + p.t1) / 2)), mul(p.n, FINISH / 2 + 0.05));
        finishes.push({ c, u: p.u, length: p.t1 - p.t0, thickness: FINISH, z0: p.z0, z1: p.z1, kind: p.kind, color: p.color });
      }
    }
  }

  const furniture: FurniturePart[] = [];
  if (opts.furniture !== false) {
    for (const f of Object.values(plan.furniture)) {
      const { ux, uy } = furnitureAxes(f.rotation);
      const at = (lx: number, ly: number): Vec => {
        const x = (f.mirror ? -1 : 1) * (lx - f.width / 2);
        const y = ly - f.depth / 2;
        return { x: f.x + ux.x * x + uy.x * y, y: f.y + ux.y * x + uy.y * y };
      };
      for (const p of catalogItem(f.type).body(f.width, f.depth, f.height)) {
        const z0 = f.elevation + p.z0;
        let z1 = z0 + p.h;
        if (opts.cut !== null) {
          if (z0 >= opts.cut) continue;
          z1 = Math.min(z1, opts.cut);
        }
        top = Math.max(top, z1);
        const look = { furnitureId: f.id, m: p.m, ...(p.color ? { color: p.color } : {}), ...(p.fin && withFinishes ? { fin: p.fin } : {}) };
        if (p.k === 'box') {
          furniture.push({ ...look, shape: 'box', box: { c: at(p.x + p.w / 2, p.y + p.d / 2), u: ux, length: p.w, thickness: p.d, z0, z1 }, ...(p.r ? { r: p.r } : {}) });
        } else if (p.k === 'cyl') {
          furniture.push({ ...look, shape: 'cyl', c: at(p.cx, p.cy), rx: p.rx, ry: p.ry, angle: Math.atan2(ux.y, ux.x), z0, z1, ...(p.taper ? { taper: p.taper } : {}) });
        } else if (p.k === 'disc') {
          furniture.push({ ...look, shape: 'disc', c: at(p.cx, p.y + p.d / 2), rx: p.rx, thickness: p.d, angle: Math.atan2(ux.y, ux.x), z0, z1 });
        } else {
          furniture.push({ ...look, shape: 'ball', c: at(p.cx, p.cy), rx: p.rx, ry: p.ry, angle: Math.atan2(ux.y, ux.x), z0, z1 });
        }
      }
    }
  }

  let demolished: Box[] = [];
  let added: Box[] = [];
  if (opts.ref) {
    const d = diffWalls(opts.ref, plan);
    const toBox = (h: (t: number) => number) => (g: { a: Vec; b: Vec; thickness: number }) => {
      const dx = g.b.x - g.a.x;
      const dy = g.b.y - g.a.y;
      const l = Math.hypot(dx, dy);
      const u = { x: dx / l, y: dy / l };
      return box(g.a, u, 0, l, g.thickness, 0, h(g.thickness));
    };
    const maxHeight = (p: Plan) => Math.max(0, ...Object.values(p.walls).map((w) => w.height));
    const refTop = clip(maxHeight(opts.ref));
    const curTop = clip(maxHeight(plan));
    demolished = d.demolished.map(toBox(() => refTop));
    added = d.added.map(toBox(() => curTop));
  }

  const fixtures: Model3D['fixtures'] = [];
  for (const f of Object.values(plan.fixtures)) {
    const mount = FIXTURES[f.kind].mount;
    const a = (f.rotation * Math.PI) / 180;
    const u = { x: Math.cos(a), y: Math.sin(a) };
    if (mount === 'pared') {
      const z = Math.min(f.height, opts.cut ?? Infinity);
      if (opts.cut !== null && f.height > opts.cut) continue;
      // Placa de 8 × 8 que sobresale 1,5 cm de la pared.
      fixtures.push({ c: add(f, mul(u, 0.75)), u: { x: -u.y, y: u.x }, length: 8, thickness: 1.5, z0: z - 4, z1: z + 4, fixtureId: f.id });
    } else if (mount === 'techo') {
      if (opts.cut !== null) continue;
      fixtures.push({ c: { x: f.x, y: f.y }, u: { x: 1, y: 0 }, length: 14, thickness: 14, z0: f.height - 3, z1: f.height, fixtureId: f.id });
    } else {
      fixtures.push({ c: { x: f.x, y: f.y }, u: { x: 1, y: 0 }, length: 10, thickness: 10, z0: 0, z1: 0.6, fixtureId: f.id });
    }
  }
  return { walls, panes, leaves, floors, finishes, fixtures, furniture, demolished, added, bounds: planBounds(plan), top };
}

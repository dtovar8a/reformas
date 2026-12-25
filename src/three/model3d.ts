// Del plano a piezas 3D, sin Three.js: tramos de muro, antepechos y dinteles, vidrios, hojas de puerta
// y suelos. La escena (scene.ts) solo convierte estas piezas en mallas, así que esto se puede probar
// sin WebGL.
//
// Coordenadas: las del plano en cm (x a la derecha, y hacia abajo) y z hacia arriba, desde el suelo.

import { add, mul } from '../model/geometry';
import { doorAngle, doorClosed, doorLook, hasLeaf, takesGeneral } from '../model/doors';
import { doorLeaf, doorTrim, LEAF, type DoorOut, type LeafFrame } from './doors3d';
import { diffWalls } from '../model/diff';
import { openingRange, openingsOfWall, planBounds, wallFrame, wallPieces, type Bounds } from '../model/plan';
import { ceilingAt, detectRooms, windowInside } from '../model/rooms';
import { windowParts } from './windows3d';
import { furnitureAxes } from '../model/furniture';
import { catalogItem, type Fin, type Mat } from '../furniture/catalog';
import { ceilingHeight, footprintSize, isRound } from '../model/structure';
import type { Id, Plan, RoomUse, StructureKind, Vec } from '../model/types';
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
  /** Giro en el plano vertical del largo, en radianes (las cruces de una puerta de granero). */
  roll?: number;
}

export type WallPart = Box & { wallId: Id; kind: 'wall' | 'sill' | 'lintel'; carga: boolean };

export interface Pane extends Box {
  openingId: Id;
}

/** Pieza de una puerta: la hoja (o un trozo), una ranura o moldura, un vidrio o el tapajuntas. */
export interface Leaf extends Box {
  openingId: Id;
  entry: boolean;
  /** Vidrio de una hoja acristalada (el marco va en hojas aparte). */
  glass?: boolean;
  /** Ranura o moldura: un tono distinto de la hoja, para que se vea. */
  detail?: boolean;
  /** Color de la puerta, con los acabados; sin él, el del tema. */
  color?: string;
  /** Tapajuntas alrededor del hueco (no es de la hoja). */
  trim?: boolean;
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
  /** Altura del falso techo, si lo tiene. */
  ceiling?: number;
  /** Color del techo puesto en los acabados; sin él, el de las paredes. */
  ceilingColor?: string;
}

/** Pilar, viga, bajante o patinillo: un prisma o, los redondos, un cilindro (de diámetro length). */
export type StructurePart = Box & { structureId: Id; kind: StructureKind; round: boolean };

export interface Model3D {
  walls: WallPart[];
  panes: Pane[];
  leaves: Leaf[];
  /** Manillas y tiradores de las puertas. */
  hardware: FurniturePart[];
  floors: Floor[];
  /** Paños de pintura y alicatado por dentro de las estancias. */
  finishes: FinishPart[];
  /** Instalaciones: placas en la pared, puntos de luz en el techo, desagües en el suelo. */
  fixtures: (Box & { fixtureId: Id })[];
  furniture: FurniturePart[];
  structure: StructurePart[];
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
  const hardware: FurniturePart[] = [];
  const doors: DoorOut = { leaves, hardware };
  const withFinishes = opts.finishes !== false;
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
      if (isWindowKind(o.kind)) {
        // Marco, hojas, vidrios y persiana; la persiana, hacia fuera (al contrario que el interior).
        windowParts({ leaves, panes, hardware }, { o, a: f.a, u: f.u, out: mul(f.n, -windowInside(plan, o)), s, e, thickness: w.thickness, zMax: h, withFinishes });
        continue;
      }
      const leafTop = Math.min(o.head, h);
      if (leafTop < 0.1 || !hasLeaf(o.kind)) continue;
      const entry = !!o.entry;
      const width = e - s;
      const hingeP = add(f.a, mul(f.u, o.hinge === 'a' ? s : e));
      const nSide = mul(f.n, o.side);
      // De la jamba de las bisagras hacia la otra.
      const toOther = o.hinge === 'a' ? f.u : mul(f.u, -1);
      const look = doorLook(plan, o);
      const color = withFinishes ? look.color : undefined;
      const common = { openingId: o.id, entry, color, withFinishes, zMax: h };
      const style = o.kind === 'doble' && o.exterior ? 'exterior' : look.style;
      // Las abatibles giran desde la arista de las bisagras, por la cara del lado de apertura: cerradas
      // quedan en el hueco, a ras de esa cara; abiertas, a 90° como en el plano.
      const swing = (hinge: Vec, along: Vec, length: number) => {
        const t = (doorAngle(o) * Math.PI) / 180;
        const frame: LeafFrame = {
          o: add(hinge, mul(nSide, w.thickness / 2)),
          ax: add(mul(along, Math.cos(t)), mul(nSide, Math.sin(t))),
          an: add(mul(nSide, Math.cos(t)), mul(along, -Math.sin(t))),
          length,
          height: leafTop,
        };
        doorLeaf(doors, frame, style, look, common);
      };
      if (o.kind === 'abatible') swing(hingeP, toOther, width);
      else if (o.kind === 'doble') {
        // Dos hojas de medio ancho, cada una en su jamba, hacia el mismo lado.
        swing(add(f.a, mul(f.u, s)), f.u, width / 2);
        swing(add(f.a, mul(f.u, e)), mul(f.u, -1), width / 2);
      } else {
        // Correderas: abierta, recogida junto al hueco (la corredera, por fuera del muro; la
        // empotrada, dentro); cerrada, tapándolo; entreabierta, a medias.
        const back = mul(toOther, -(1 - doorClosed(o)) * width);
        const pocket = o.kind === 'empotrada';
        const frame: LeafFrame = { o: add(add(hingeP, back), mul(nSide, pocket ? LEAF / 2 : w.thickness / 2 + 3 + LEAF)), ax: toOther, an: nSide, length: width, height: leafTop };
        doorLeaf(doors, frame, style, look, {
          ...common,
          ...(pocket ? { sMin: (1 - doorClosed(o)) * width } : {}),
          handleFaces: { front: look.handle, back: 'unero' },
        });
      }
      if (takesGeneral(o)) doorTrim(doors, { a: f.a, u: f.u, n: f.n, length: f.length, thickness: w.thickness }, s, e, o.head, { openingId: o.id, entry, color, zMax: h });
    }
  }

  const rooms = detectRooms(plan).rooms;
  const floors: Floor[] = rooms.map((r) => {
    const color = withFinishes ? floorColor(r) : null;
    const ceiling = r.finish?.ceiling;
    const ceilingColor = withFinishes ? r.finish?.ceilingColor : undefined;
    return {
      key: r.key,
      polygon: r.polygon,
      use: r.use,
      name: r.name,
      area: r.area,
      labelAt: r.labelAt,
      ...(color ? { color } : {}),
      ...(ceiling ? { ceiling } : {}),
      ...(ceilingColor ? { ceilingColor } : {}),
    };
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
      const item = catalogItem(f.type);
      // Lo del techo, siempre pegado al techo de su estancia (también si cambia el falso techo).
      const base = item.ceiling ? Math.max(0, ceilingAt(plan, f) - f.height) : f.elevation;
      for (const p of item.body(f.width, f.depth, f.height, f)) {
        const z0 = base + p.z0;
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
        } else if (p.k === 'rod') {
          furniture.push({ ...look, shape: 'disc', c: at(p.x + p.w / 2, p.cy), rx: p.ry, thickness: p.w, angle: Math.atan2(ux.y, ux.x) - Math.PI / 2, z0, z1 });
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
    // Los pilares, bajantes y patinillos que se quitan, como lo derribado.
    for (const e of Object.values(opts.ref.structure)) {
      if (plan.structure[e.id] || e.kind === 'viga') continue;
      const sz = footprintSize(e);
      const a = (e.rotation * Math.PI) / 180;
      demolished.push({ c: { x: e.x, y: e.y }, u: { x: Math.cos(a), y: Math.sin(a) }, length: sz.width, thickness: sz.depth, z0: 0, z1: refTop });
    }
  }

  // Estructura: de suelo a techo, salvo las vigas, que cuelgan del techo su canto.
  const structure: StructurePart[] = [];
  const H = ceilingHeight(plan);
  for (const e of Object.values(plan.structure)) {
    const z0 = e.kind === 'viga' ? Math.max(0, H - (e.drop ?? 30)) : 0;
    const z1 = clip(H);
    if (z1 - z0 < 0.1) continue;
    top = Math.max(top, z1);
    const sz = footprintSize(e);
    const a = (e.rotation * Math.PI) / 180;
    structure.push({ c: { x: e.x, y: e.y }, u: { x: Math.cos(a), y: Math.sin(a) }, length: sz.width, thickness: sz.depth, z0, z1, structureId: e.id, kind: e.kind, round: isRound(e) });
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
  return { walls, panes, leaves, hardware, floors, finishes, fixtures, furniture, structure, demolished, added, bounds: planBounds(plan), top };
}

// Acabados de las estancias: suelo, pintura y alicatado. Las paredes de cada estancia se reparten en
// paños por la cara de dentro de sus muros, sin los huecos de puertas y ventanas. De ahí salen las
// superficies de pintura y alicatado y el rodapié (mediciones) y las piezas de color de la vista 3D.

import { add, dot, lineIntersection, mul, norm, perp, sub } from './geometry';
import { openingRange, openingsOfWall } from './plan';
import type { Room } from './rooms';
import { isSeparator, TILE_FULL, type FloorKind, type Id, type Plan, type Vec, type Wall } from './types';

export const FLOORS: Record<FloorKind, { label: string; color: string }> = {
  tarima: { label: 'Tarima o parquet', color: '#c49a6c' },
  laminado: { label: 'Laminado', color: '#b9926c' },
  vinilico: { label: 'Vinílico', color: '#c8b598' },
  porcelanico: { label: 'Porcelánico', color: '#d6d0c6' },
  ceramico: { label: 'Gres cerámico', color: '#cbbdab' },
  microcemento: { label: 'Microcemento', color: '#b7b2aa' },
  terrazo: { label: 'Terrazo', color: '#e1dbd0' },
  moqueta: { label: 'Moqueta', color: '#9aa2a8' },
};
export const FLOOR_ORDER: FloorKind[] = ['tarima', 'laminado', 'vinilico', 'porcelanico', 'ceramico', 'microcemento', 'terrazo', 'moqueta'];

export const PAINT_COLORS: { label: string; color: string }[] = [
  { label: 'Blanco', color: '#f7f6f2' },
  { label: 'Blanco roto', color: '#efe9dd' },
  { label: 'Gris perla', color: '#d9d8d3' },
  { label: 'Beige', color: '#e6d9c3' },
  { label: 'Verde salvia', color: '#c8d2bd' },
  { label: 'Azul niebla', color: '#cbd6df' },
  { label: 'Terracota', color: '#d6a58b' },
];

/** Colores del techo: los de la pintura de las paredes, un gris oscuro y el de un techo de madera. */
export const CEILING_COLORS: { label: string; color: string }[] = [
  ...PAINT_COLORS,
  { label: 'Gris antracita', color: '#4a4f54' },
  { label: 'Madera', color: '#c49a6c' },
];

export const TILE_COLORS: { label: string; color: string }[] = [
  { label: 'Blanco', color: '#f2f3f1' },
  { label: 'Gris', color: '#c4c7c8' },
  { label: 'Crema', color: '#e8dfcc' },
  { label: 'Verde', color: '#9db5a6' },
  { label: 'Azul', color: '#8ea8bf' },
];

export const TILE_HEIGHTS: { label: string; value: number }[] = [
  { label: 'Sin alicatar', value: 0 },
  { label: 'Hasta 120 cm', value: 120 },
  { label: 'Hasta 210 cm', value: 210 },
  { label: 'Hasta el techo', value: TILE_FULL },
];

export const floorColor = (room: Pick<Room, 'finish'>): string | null =>
  room.finish?.floor ? (room.finish.floorColor ?? FLOORS[room.finish.floor].color) : null;

/** Un lado de la estancia con muro: cara de dentro de inicio a fin, normal hacia la estancia. */
export interface RoomSide {
  wall: Wall;
  /** Esquina de inicio de la cara de dentro. */
  a: Vec;
  /** Dirección a lo largo del lado. */
  u: Vec;
  /** Normal hacia dentro de la estancia. */
  n: Vec;
  length: number;
  /** Huecos del muro en este lado: de t0 a t1 desde a, con su antepecho y dintel. */
  holes: { t0: number; t1: number; sill: number; head: number; door: boolean }[];
}

/** Lados de una estancia con muro (no las separaciones), por la cara de dentro. */
export function roomSides(plan: Plan, room: Pick<Room, 'nodes'>): RoomSide[] {
  const ids = room.nodes;
  const k = ids.length;
  if (k < 3) return [];
  const byPair = new Map<string, Wall>();
  for (const w of Object.values(plan.walls)) {
    byPair.set(`${w.a}|${w.b}`, w);
    byPair.set(`${w.b}|${w.a}`, w);
  }
  const pos = (i: number): Vec => {
    const n = plan.nodes[ids[((i % k) + k) % k]];
    return { x: n.x, y: n.y };
  };
  const wallAt = (i: number) => byPair.get(`${ids[((i % k) + k) % k]}|${ids[(((i + 1) % k) + k) % k]}`);
  // Recta de la cara de dentro de cada lado: punto y dirección.
  const line = (i: number) => {
    const p = pos(i);
    const d = norm(sub(pos(i + 1), p));
    const h = (wallAt(i)?.thickness ?? 0) / 2;
    return { p: add(p, mul(perp(d), h)), d };
  };
  const corner = (i: number, j: number, fallback: Vec): Vec => {
    const L1 = line(i);
    const L2 = line(j);
    const hit = lineIntersection(L1.p, add(L1.p, L1.d), L2.p, add(L2.p, L2.d));
    return hit && Math.abs(dot(L1.d, L2.d)) < 0.9999 ? hit.point : fallback;
  };
  const out: RoomSide[] = [];
  for (let i = 0; i < k; i++) {
    const wall = wallAt(i);
    if (!wall || isSeparator(wall)) continue;
    const L = line(i);
    const a = corner(i - 1, i, L.p);
    const b = corner(i, i + 1, add(L.p, mul(L.d, Math.hypot(pos(i + 1).x - pos(i).x, pos(i + 1).y - pos(i).y))));
    const length = dot(sub(b, a), L.d);
    if (length < 0.5) continue;
    // Distancia en el eje desde el nudo de inicio del lado hasta la esquina de la cara de dentro.
    const k0 = dot(sub(a, pos(i)), L.d);
    const wallLen = Math.hypot(pos(i + 1).x - pos(i).x, pos(i + 1).y - pos(i).y);
    const forward = wall.a === ids[i];
    const holes = openingsOfWall(plan, wall.id)
      .map((o) => {
        const [s0, s1] = openingRange(o);
        const [r0, r1] = forward ? [s0, s1] : [wallLen - s1, wallLen - s0];
        return { t0: Math.max(0, r0 - k0), t1: Math.min(length, r1 - k0), sill: o.sill, head: o.head, door: o.sill < 1 };
      })
      .filter((h) => h.t1 - h.t0 > 0.5)
      .sort((p, q) => p.t0 - q.t0);
    out.push({ wall, a, u: L.d, n: perp(L.d), length, holes });
  }
  return out;
}

export interface FinishPanel {
  wallId: Id;
  kind: 'paint' | 'tile';
  color: string;
  a: Vec;
  u: Vec;
  n: Vec;
  t0: number;
  t1: number;
  z0: number;
  z1: number;
}

/** Paños de pintura y alicatado de una estancia, sin los huecos. cut: altura de corte (muros bajos). */
export function finishPanels(plan: Plan, room: Pick<Room, 'nodes' | 'finish'>, cut: number | null = null): FinishPanel[] {
  const f = room.finish;
  const tile = f?.tile ?? 0;
  if (!f || (!f.paint && tile <= 0)) return [];
  const out: FinishPanel[] = [];
  for (const side of roomSides(plan, room)) {
    // Con falso techo, las paredes se acaban hasta él.
    const H = Math.min(side.wall.height, cut ?? Infinity, f.ceiling ?? Infinity);
    const tileTop = Math.min(tile, H);
    // Tramos del lado entre huecos: macizo de arriba abajo, o solo bajo el antepecho y sobre el dintel.
    const spans: { t0: number; t1: number; z0: number; z1: number }[] = [];
    let t = 0;
    for (const h of side.holes) {
      if (h.t0 > t) spans.push({ t0: t, t1: h.t0, z0: 0, z1: H });
      if (h.sill > 0.5) spans.push({ t0: h.t0, t1: h.t1, z0: 0, z1: Math.min(h.sill, H) });
      if (h.head < H - 0.5) spans.push({ t0: h.t0, t1: h.t1, z0: h.head, z1: H });
      t = Math.max(t, h.t1);
    }
    if (t < side.length) spans.push({ t0: t, t1: side.length, z0: 0, z1: H });
    for (const s of spans) {
      const base = { wallId: side.wall.id, a: side.a, u: side.u, n: side.n, t0: s.t0, t1: s.t1 };
      if (tile > 0 && s.z0 < tileTop) out.push({ ...base, kind: 'tile', color: f.tileColor ?? TILE_COLORS[0].color, z0: s.z0, z1: Math.min(s.z1, tileTop) });
      const p0 = tile > 0 ? Math.max(s.z0, tileTop) : s.z0;
      if (f.paint && s.z1 - p0 > 0.5) out.push({ ...base, kind: 'paint', color: f.paint, z0: p0, z1: s.z1 });
    }
  }
  return out.filter((p) => p.z1 - p.z0 > 0.5 && p.t1 - p.t0 > 0.5);
}

export interface FinishAreas {
  /** m² de pintura en paredes. */
  paint: number;
  /** m² de alicatado. */
  tile: number;
  /** Metros de rodapié: el perímetro de dentro sin las puertas (solo con suelo puesto y sin alicatar el arranque). */
  skirting: number;
}

export function finishAreas(plan: Plan, room: Pick<Room, 'nodes' | 'finish'>): FinishAreas {
  let paint = 0;
  let tile = 0;
  for (const p of finishPanels(plan, room)) {
    const a = ((p.t1 - p.t0) * (p.z1 - p.z0)) / 10000;
    if (p.kind === 'paint') paint += a;
    else tile += a;
  }
  let skirting = 0;
  if (room.finish?.floor && !((room.finish.tile ?? 0) > 0)) {
    for (const s of roomSides(plan, room)) skirting += s.length - s.holes.filter((h) => h.door).reduce((sum, h) => sum + (h.t1 - h.t0), 0);
  }
  return { paint, tile, skirting: skirting / 100 };
}

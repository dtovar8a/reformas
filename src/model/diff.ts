// Obras: qué muro se derriba y qué muro es nuevo entre un plano de referencia (por ejemplo, el estado
// actual) y otro. Se comparan los tramos macizos de los muros (sin los huecos de puertas y ventanas):
// abrir una puerta en un muro que sigue es derribar ese trozo, y cerrar un hueco es muro nuevo.
// Dos tramos son el mismo muro si van por la misma línea (con una tolerancia de unos centímetros).

import { add, cross, dot, mul, norm, sub } from './geometry';
import { openingRange, openingsOfWall, wallFrame } from './plan';
import type { Plan, Vec, WallKind } from './types';
import { isSeparator } from './types';

export interface Segment {
  a: Vec;
  b: Vec;
  thickness: number;
  /** Alto y tipo del muro del que sale (para medir derribos y tabiques en m²). */
  height: number;
  kind: WallKind;
}

export interface WallDiff {
  demolished: Segment[];
  added: Segment[];
  /** Metros lineales, en cm. */
  demolishedLength: number;
  addedLength: number;
}

/** Tramos que se ignoran por cortos (cm). */
const MIN_PIECE = 2;

/** Tramos macizos de cada muro por su eje, de nudo a nudo y sin los huecos (sin alargar las esquinas). */
export function solidSegments(plan: Plan): Segment[] {
  const out: Segment[] = [];
  for (const w of Object.values(plan.walls)) {
    if (isSeparator(w)) continue;
    const f = wallFrame(plan, w);
    let cur = 0;
    const push = (s: number, e: number) => {
      if (e - s > 1e-6) out.push({ a: add(f.a, mul(f.u, s)), b: add(f.a, mul(f.u, e)), thickness: w.thickness, height: w.height, kind: w.kind });
    };
    for (const o of openingsOfWall(plan, w.id)) {
      const [s, e] = openingRange(o);
      push(cur, Math.max(cur, Math.min(f.length, s)));
      cur = Math.max(cur, Math.min(f.length, e));
    }
    push(cur, f.length);
  }
  return out;
}

/** Trozos de cada segmento de "from" que no tapa ningún segmento de "by". */
function subtract(from: Segment[], by: Segment[], tol: number): Segment[] {
  const out: Segment[] = [];
  for (const s of from) {
    const d = sub(s.b, s.a);
    const L = Math.hypot(d.x, d.y);
    if (L < 1e-6) continue;
    const u = norm(d);
    const covered: [number, number][] = [];
    for (const c of by) {
      const cd = norm(sub(c.b, c.a));
      if (Math.abs(cross(u, cd)) > 0.02) continue; // no son paralelos
      const off = Math.abs(cross(u, sub(c.a, s.a)));
      if (off > tol) continue; // paralelos pero en otra línea
      const t0 = dot(sub(c.a, s.a), u);
      const t1 = dot(sub(c.b, s.a), u);
      const lo = Math.max(0, Math.min(t0, t1));
      const hi = Math.min(L, Math.max(t0, t1));
      if (hi > lo) covered.push([lo, hi]);
    }
    covered.sort((p, q) => p[0] - q[0]);
    let cur = 0;
    const keep = (lo: number, hi: number) => {
      if (hi - lo >= MIN_PIECE) out.push({ ...s, a: add(s.a, mul(u, lo)), b: add(s.a, mul(u, hi)) });
    };
    for (const [lo, hi] of covered) {
      if (lo > cur) keep(cur, lo);
      cur = Math.max(cur, hi);
    }
    if (cur < L) keep(cur, L);
  }
  return out;
}

const total = (segs: Segment[]) => segs.reduce((s, g) => s + Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y), 0);

export function diffWalls(ref: Plan, cur: Plan, tol = 3): WallDiff {
  const r = solidSegments(ref);
  const c = solidSegments(cur);
  const demolished = subtract(r, c, tol);
  const added = subtract(c, r, tol);
  return { demolished, added, demolishedLength: total(demolished), addedLength: total(added) };
}

interface Cached {
  nodes: Plan['nodes'];
  openings: Plan['openings'];
  diff: WallDiff;
}
const cache = new WeakMap<Plan, WeakMap<Plan['walls'], Cached>>();

/**
 * Igual que diffWalls, pero guarda el resultado. Del plano actual solo cuentan nudos, muros y huecos,
 * así que mover un mueble no lo recalcula.
 */
export function diffWallsCached(ref: Plan, cur: Plan): WallDiff {
  let inner = cache.get(ref);
  if (!inner) cache.set(ref, (inner = new WeakMap()));
  const hit = inner.get(cur.walls);
  if (hit && hit.nodes === cur.nodes && hit.openings === cur.openings) return hit.diff;
  const diff = diffWalls(ref, cur);
  inner.set(cur.walls, { nodes: cur.nodes, openings: cur.openings, diff });
  return diff;
}

// De trozos de muro sueltos a muros con sus puertas y ventanas:
//  1. Los trozos alineados (mismo eje y grosor parecido) se juntan en tramos.
//  2. Los huecos entre tramos alineados se miran: con el arco de una puerta, líneas de ventana o nada
//     (paso). Si se reconocen, el muro sigue de largo con el hueco dentro.
//  3. Los extremos se llevan hasta el eje del muro con el que se encuentran (esquinas y uniones en T);
//     si se quedan cortos por una puerta pegada a otro muro, también.

import { cross, dot, norm, perp, sub } from '../../model/geometry';
import type { OpeningKind, Vec } from '../../model/types';
import { EXTERIOR_FROM, GAP_MAX, GAP_MIN, MIN_WALL, type DetectParams, type Detection, type Ink, type Piece } from './types';

interface Axis {
  u: Vec;
  n: Vec;
  rho: number;
}

interface RunOpening {
  s0: number;
  s1: number;
  kind: OpeningKind;
  /** 0: bisagras en s0; 1: en s1. */
  hinge: 0 | 1;
  side: 1 | -1;
}

interface Run extends Axis {
  s0: number;
  s1: number;
  t: number;
  ops: RunOpening[];
}

const SIN_PARALLEL = Math.sin((2 * Math.PI) / 180);
const SIN_CROSS = Math.sin((25 * Math.PI) / 180);

export const axisPoint = (r: Axis, s: number, o = 0): Vec => ({ x: r.u.x * s + r.n.x * (r.rho + o), y: r.u.y * s + r.n.y * (r.rho + o) });

/** Dirección con el sentido normalizado (x positiva, o y positiva si es vertical). */
function canon(u: Vec): Vec {
  return u.x < -1e-9 || (Math.abs(u.x) <= 1e-9 && u.y < 0) ? { x: -u.x, y: -u.y } : u;
}

// ---------------------------------------------------------------------------
// Qué hay en un hueco

export interface GapGuess {
  kind: OpeningKind;
  hinge: 0 | 1;
  side: 1 | -1;
}

/**
 * Mira el hueco [sA, sB] del eje: una puerta abatible si hay un arco de radio parecido al ancho del
 * hueco con centro en uno de sus extremos; una ventana si hay dos o más líneas a lo largo dentro del
 * grueso del muro; un paso si no hay nada (y no es muy ancho). null si no parece un hueco.
 */
export function classifyGap(ink: Ink, axis: Axis, sA: number, sB: number, t: number, step: number): GapGuess | null {
  const w = sB - sA;
  if (w < GAP_MIN || w > GAP_MAX) return null;

  // Puerta: arco de 8° a 82° desde la hoja cerrada (a lo largo del hueco) a la abierta.
  let best: GapGuess | null = null;
  let bestScore = 0;
  const N = 12;
  for (const hinge of [0, 1] as const) {
    const hs = hinge === 0 ? sA : sB;
    const dir = hinge === 0 ? 1 : -1;
    for (const side of [1, -1] as const) {
      for (const o0 of [side * (t / 2), 0]) {
        for (let k = 0.75; k <= 1.0001; k += 0.05) {
          const r = w * k;
          let hits = 0;
          for (let i = 0; i < N; i++) {
            const phi = ((8 + (74 * i) / (N - 1)) * Math.PI) / 180;
            if (ink(axisPoint(axis, hs + dir * r * Math.cos(phi), o0 + side * r * Math.sin(phi)))) hits++;
          }
          const score = hits / N;
          if (score > bestScore) {
            bestScore = score;
            best = { kind: 'abatible', hinge, side };
          }
        }
      }
    }
  }
  if (best && bestScore >= 0.7) return best;

  // Puerta de dos hojas: dos arcos de medio ancho, uno en cada extremo, hacia el mismo lado.
  for (const side of [1, -1] as const) {
    let both = 0;
    for (const hinge of [0, 1] as const) {
      const hs = hinge === 0 ? sA : sB;
      const dir = hinge === 0 ? 1 : -1;
      let bestHalf = 0;
      for (const o0 of [side * (t / 2), 0]) {
        for (let k = 0.4; k <= 0.5001; k += 0.05) {
          const r = w * k;
          let hits = 0;
          for (let i = 0; i < N; i++) {
            const phi = ((10 + (70 * i) / (N - 1)) * Math.PI) / 180;
            if (ink(axisPoint(axis, hs + dir * r * Math.cos(phi), o0 + side * r * Math.sin(phi)))) hits++;
          }
          bestHalf = Math.max(bestHalf, hits / N);
        }
      }
      if (bestHalf >= 0.7) both++;
    }
    if (both === 2) return { kind: 'doble', hinge: 0, side };
  }

  // Ventana: líneas a lo largo del hueco, dentro del grueso del muro.
  const ds = Math.max(2, step);
  const dO = Math.max(0.75, step / 2);
  let lines = 0;
  let inLine = false;
  for (let o = -t / 2 + dO / 2; o <= t / 2 - dO / 2 + 1e-6; o += dO) {
    let hits = 0;
    let total = 0;
    for (let s = sA + w * 0.12; s <= sB - w * 0.12; s += ds) {
      total++;
      if (ink(axisPoint(axis, s, o))) hits++;
    }
    const on = total > 0 && hits / total >= 0.8;
    if (on && !inLine) lines++;
    inLine = on;
  }
  if (lines >= 2) return { kind: 'ventana', hinge: 0, side: 1 };
  if (w <= 200) return { kind: 'paso', hinge: 0, side: 1 };
  return null;
}

// ---------------------------------------------------------------------------

interface P {
  a: Vec;
  b: Vec;
  u: Vec;
  t: number;
  len: number;
  mid: Vec;
  window: boolean;
}

function find(parent: number[], i: number): number {
  while (parent[i] !== i) {
    parent[i] = parent[parent[i]];
    i = parent[i];
  }
  return i;
}

/** Junta los trozos alineados en tramos, mirando los huecos entre ellos. */
function buildRuns(pieces: P[], ink: Ink | null, step: number, openings: boolean): Run[] {
  const parent = pieces.map((_, i) => i);
  for (let i = 0; i < pieces.length; i++) {
    const pi = pieces[i];
    const n = perp(pi.u);
    for (let j = i + 1; j < pieces.length; j++) {
      const pj = pieces[j];
      if (Math.abs(cross(pi.u, pj.u)) > SIN_PARALLEL) continue;
      const tmin = Math.min(pi.t, pj.t);
      const tmax = Math.max(pi.t, pj.t);
      if (Math.abs(dot(sub(pj.mid, pi.mid), n)) > Math.max(2, 0.5 * tmin)) continue;
      if (!pi.window && !pj.window && tmax > 1.6 * tmin + 2) continue;
      const ri = find(parent, i);
      const rj = find(parent, j);
      if (ri !== rj) parent[ri] = rj;
    }
  }
  const groups = new Map<number, P[]>();
  pieces.forEach((p, i) => {
    const r = find(parent, i);
    const g = groups.get(r);
    if (g) g.push(p);
    else groups.set(r, [p]);
  });

  const runs: Run[] = [];
  for (const g of groups.values()) {
    const walls = g.filter((p) => !p.window);
    if (!walls.length) continue; // una ventana suelta, sin muro a los lados, no es nada
    const ref = walls.reduce((m, p) => (p.len > m.len ? p : m));
    const u = ref.u;
    const n = perp(u);
    let wsum = 0;
    let rho = 0;
    let t = 0;
    for (const p of walls) {
      wsum += p.len;
      rho += dot(p.mid, n) * p.len;
      t += p.t * p.len;
    }
    rho /= wsum;
    t /= wsum;
    const axis: Axis = { u, n, rho };
    const span = (p: P): [number, number] => {
      const s0 = dot(p.a, u);
      const s1 = dot(p.b, u);
      return s0 < s1 ? [s0, s1] : [s1, s0];
    };
    const wIv = walls.map(span).sort((p, q) => p[0] - q[0]);
    const winIv = g.filter((p) => p.window).map(span);

    // Tramos macizos, juntando los cortes pequeños (cruces con líneas finas, uniones en T).
    const solid: [number, number][] = [];
    for (const iv of wIv) {
      const last = solid[solid.length - 1];
      if (last && iv[0] <= last[1] + Math.max(2, 0.25 * t)) last[1] = Math.max(last[1], iv[1]);
      else solid.push([iv[0], iv[1]]);
    }

    const first = runs.length;
    let cur: Run = { ...axis, s0: solid[0][0], s1: solid[0][1], t, ops: [] };
    const flush = () => runs.push(cur);
    for (let k = 1; k < solid.length; k++) {
      const [ns0, ns1] = solid[k];
      const g0 = cur.s1;
      const gap = ns0 - g0;
      let joined = false;
      if (gap < GAP_MIN) joined = true;
      else {
        let cover = 0;
        for (const [ws0, ws1] of winIv) cover += Math.max(0, Math.min(ws1, ns0) - Math.max(ws0, g0));
        if (openings && cover >= 0.6 * gap) {
          cur.ops.push({ s0: g0, s1: ns0, kind: 'ventana', hinge: 0, side: 1 });
          joined = true;
        } else if (ink) {
          const guess = classifyGap(ink, axis, g0, ns0, t, step);
          if (guess) {
            cur.ops.push({ s0: g0, s1: ns0, ...guess });
            joined = true;
          }
        }
      }
      if (joined) cur.s1 = ns1;
      else {
        flush();
        cur = { ...axis, s0: ns0, s1: ns1, t, ops: [] };
      }
    }
    flush();

    // Ventanas que salen de un extremo (ventana en esquina): el muro sigue hasta donde acaban.
    if (openings && winIv.length) {
      for (const r of runs.slice(first)) {
        for (const [ws0, ws1] of winIv) {
          if (ws0 <= r.s1 + Math.max(2, 0.25 * t) && ws0 >= r.s1 - t && ws1 - r.s1 >= GAP_MIN * 0.6) {
            r.ops.push({ s0: r.s1, s1: ws1, kind: 'ventana', hinge: 0, side: 1 });
            r.s1 = ws1;
          } else if (ws1 >= r.s0 - Math.max(2, 0.25 * t) && ws1 <= r.s0 + t && r.s0 - ws0 >= GAP_MIN * 0.6) {
            r.ops.unshift({ s0: ws0, s1: r.s0, kind: 'ventana', hinge: 0, side: 1 });
            r.s0 = ws0;
          }
        }
      }
    }
  }
  return runs;
}

/** s en el eje de r donde corta el eje de q. */
function crossAt(r: Axis, q: Axis): number {
  return (q.rho - r.rho * dot(r.n, q.n)) / dot(r.u, q.n);
}

/** Lleva los extremos hasta los muros con los que se encuentran. */
function joinRuns(runs: Run[], ink: Ink | null, step: number): boolean[][] {
  const done = runs.map(() => [false, false]);
  for (let pass = 0; pass < 2; pass++) {
    const endTo: (number | null)[][] = runs.map(() => [null, null]);
    const extend: { q: number; s: number }[] = [];
    const gapOps: { r: number; op: RunOpening }[] = [];
    for (let ri = 0; ri < runs.length; ri++) {
      const r = runs[ri];
      for (const e of [0, 1] as const) {
        if (done[ri][e]) continue;
        const se = e === 0 ? r.s0 : r.s1;
        const sigma = e === 0 ? -1 : 1;
        let join = -1;
        let joinS = 0;
        let joinU = 0;
        let joinScore = Infinity;
        let gapQ = -1;
        let gapS = 0;
        let gapFace = 0;
        let gapDist = Infinity;
        for (let qi = 0; qi < runs.length; qi++) {
          const q = runs[qi];
          if (qi === ri || Math.abs(cross(r.u, q.u)) < SIN_CROSS) continue;
          const sX = crossAt(r, q);
          const sx = sigma * (sX - se);
          const uq = dot(axisPoint(r, sX), q.u);
          const tol = Math.max(6, 0.5 * Math.max(r.t, q.t));
          const reachQ = q.t / 2 + tol;
          const along = r.t / 2 + tol;
          if (sx >= -reachQ && sx <= reachQ && uq >= q.s0 - along && uq <= q.s1 + along) {
            const score = Math.abs(sx) + Math.max(0, q.s0 - uq, uq - q.s1);
            if (score < joinScore) {
              join = qi;
              joinS = sX;
              joinU = uq;
              joinScore = score;
            }
          } else if (sx > reachQ && sx <= q.t / 2 + GAP_MAX && uq >= q.s0 - r.t / 2 && uq <= q.s1 + r.t / 2 && sx < gapDist) {
            gapQ = qi;
            gapS = sX;
            gapFace = sX - (sigma * q.t) / 2;
            gapDist = sx;
          }
        }
        if (join >= 0) {
          endTo[ri][e] = joinS;
          done[ri][e] = true;
          const q = runs[join];
          if (joinU < q.s0 || joinU > q.s1) extend.push({ q: join, s: joinU });
        } else if (gapQ >= 0 && ink && pass === 0) {
          const sA = Math.min(se, gapFace);
          const sB = Math.max(se, gapFace);
          // Aquí solo una puerta o una ventana: un muro que se queda corto sin nada puede ser un muro
          // suelto o una línea que no es muro.
          const guess = classifyGap(ink, r, sA, sB, r.t, step);
          if (guess && guess.kind !== 'paso') {
            endTo[ri][e] = gapS;
            done[ri][e] = true;
            gapOps.push({ r: ri, op: { s0: sA, s1: sB, ...guess } });
          }
        }
      }
    }
    runs.forEach((r, ri) => {
      if (endTo[ri][0] !== null) r.s0 = Math.min(endTo[ri][0]!, r.s1 - 1);
      if (endTo[ri][1] !== null) r.s1 = Math.max(endTo[ri][1]!, r.s0 + 1);
    });
    for (const { q, s } of extend) {
      runs[q].s0 = Math.min(runs[q].s0, s);
      runs[q].s1 = Math.max(runs[q].s1, s);
    }
    for (const { r, op } of gapOps) runs[r].ops.push(op);
  }
  return done;
}

/** Monta los muros y los huecos a partir de los trozos. ink: lo dibujado, para mirar los huecos. */
export function assemble(input: Piece[], ink: Ink | null, params: Pick<DetectParams, 'openings'>, step = 1): Detection {
  const pieces: P[] = [];
  for (const p of input) {
    const d = sub(p.b, p.a);
    const len = Math.hypot(d.x, d.y);
    if (len < 1 || !(p.t > 0)) continue;
    const u = canon(norm(d));
    const swap = dot(d, u) < 0;
    const a = swap ? p.b : p.a;
    const b = swap ? p.a : p.b;
    pieces.push({ a, b, u, t: p.t, len, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, window: !!p.window });
  }
  const look = params.openings ? ink : null;
  const runs = buildRuns(pieces, look, step, params.openings);
  const joined = joinRuns(runs, look, step);

  const walls: Detection['walls'] = [];
  const openings: Detection['openings'] = [];
  runs.forEach((r, ri) => {
    const length = r.s1 - r.s0;
    if (length < Math.max(MIN_WALL, 1.5 * r.t)) return;
    // Un trozo corto que no toca ningún muro suele ser un mueble o una cota junto a una pared.
    if (!joined[ri][0] && !joined[ri][1] && length < Math.max(80, 3 * r.t)) return;
    const id = `dw${walls.length + 1}`;
    const thickness = Math.max(1, Math.round(r.t));
    walls.push({ id, a: axisPoint(r, r.s0), b: axisPoint(r, r.s1), thickness, kind: thickness >= EXTERIOR_FROM ? 'exterior' : 'tabique' });
    for (const op of r.ops.sort((p, q) => p.s0 - q.s0)) {
      const from = Math.max(0, op.s0 - r.s0);
      const to = Math.min(length, op.s1 - r.s0);
      if (to - from < GAP_MIN * 0.6) continue;
      const prev = openings[openings.length - 1];
      if (prev && prev.wallId === id && from < prev.to - 0.5) continue; // no se pisan
      openings.push({
        id: `do${openings.length + 1}`,
        wallId: id,
        kind: op.kind,
        from,
        to,
        hinge: op.hinge === 0 ? 'a' : 'b',
        side: op.side,
      });
    }
  });
  return { walls, openings };
}

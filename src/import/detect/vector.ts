// Detección en un dibujo de líneas (PDF vectorial o DXF). En CAD, un muro son dos líneas paralelas
// a la distancia de su grosor (o el contorno de un relleno, que da lo mismo). Las líneas se agrupan
// por dirección y cada grupo se recorre a lo largo: en cada tramo se ordenan las líneas activas a lo
// ancho y se buscan parejas con separación de muro.
//  - 2 líneas juntas: muro.
//  - 3 o 4 líneas dentro de un grosor de muro: ventana, si a un lado sigue el muro con el mismo grosor.
//  - 5 o más líneas a la misma distancia unas de otras: rayado, baldosas o escalera; no cuentan
//    (las caras de los muros de al lado, sí).
// Si los muros del dibujo son rellenos (PDF), solo se emparejan los bordes de los rellenos: así las
// cotas y los muebles, que son trazos, no forman muros falsos.
// Las líneas gruesas (trazo de al menos el grosor mínimo) son muros por sí solas.

import { dot, perp } from '../../model/geometry';
import type { Vec } from '../../model/types';
import type { DetectParams, Ink, Piece } from './types';

/** Línea del dibujo, en cm. w: grosor del trazo (0 si es fino o el borde de un relleno). */
export interface Seg {
  a: Vec;
  b: Vec;
  w: number;
  /** Trozo de una curva (arco de puerta…): no forma muros, pero cuenta como dibujo. */
  curve: boolean;
  /** Borde de un relleno oscuro. */
  fill?: boolean;
  /** De una capa de pilares (DXF): no forma muros; sus contornos cerrados son pilares. */
  pillar?: boolean;
  /** Trozo de un arco o un círculo. */
  arc?: boolean;
}

/** Quita las líneas que forman parte de una serie de 5 o más a la misma distancia (±15 %). */
function withoutPatterns<T extends { rho: number }>(on: T[], maxGap: number): T[] {
  if (on.length < 5) return on;
  const drop = new Array(on.length).fill(false);
  let i = 0;
  while (i < on.length - 1) {
    const g0 = on[i + 1].rho - on[i].rho;
    let j = i + 1;
    while (j + 1 < on.length) {
      const g = on[j + 1].rho - on[j].rho;
      if (g > maxGap || Math.abs(g - g0) > 0.15 * g0 + 0.3) break;
      j++;
    }
    if (j - i >= 4 && g0 <= maxGap) for (let k = i; k <= j; k++) drop[k] = true;
    i = j > i + 1 ? j : i + 1;
  }
  return on.filter((_, k) => !drop[k]);
}

interface Line {
  id: number;
  rho: number;
  s0: number;
  s1: number;
}

interface Band {
  s0: number;
  s1: number;
  rhoA: number;
  rhoB: number;
  window: boolean;
}

const deg = (rad: number) => (rad * 180) / Math.PI;

/** Junta las líneas que están sobre la misma recta y se tocan o se solapan. */
function mergeCollinear(lines: Omit<Line, 'id'>[]): Line[] {
  const byRho = [...lines].sort((a, b) => a.rho - b.rho);
  const out: Line[] = [];
  let i = 0;
  while (i < byRho.length) {
    let j = i;
    while (j + 1 < byRho.length && byRho[j + 1].rho - byRho[i].rho <= 0.3) j++;
    const grp = byRho.slice(i, j + 1).sort((a, b) => a.s0 - b.s0);
    const rho = grp.reduce((s, l) => s + l.rho, 0) / grp.length;
    let cur = { s0: grp[0].s0, s1: grp[0].s1 };
    for (let k = 1; k < grp.length; k++) {
      if (grp[k].s0 <= cur.s1 + 0.5) cur.s1 = Math.max(cur.s1, grp[k].s1);
      else {
        out.push({ id: out.length, rho, ...cur });
        cur = { s0: grp[k].s0, s1: grp[k].s1 };
      }
    }
    out.push({ id: out.length, rho, ...cur });
    i = j + 1;
  }
  return out;
}

function groupBands(lines: Line[], tMin: number, tMax: number): Band[] {
  const cuts = [...new Set(lines.flatMap((l) => [l.s0, l.s1]))].sort((a, b) => a - b);
  const bySt = [...lines].sort((a, b) => a.s0 - b.s0);
  let next = 0;
  let active: Line[] = [];
  const bands: Band[] = [];
  const latest = new Map<string, number>();
  const put = (key: string, s0: number, s1: number, rhoA: number, rhoB: number, window: boolean) => {
    const k = latest.get(key);
    if (k !== undefined && bands[k].s1 >= s0 - 0.5) bands[k].s1 = s1;
    else {
      latest.set(key, bands.length);
      bands.push({ s0, s1, rhoA, rhoB, window });
    }
  };
  for (let c = 0; c + 1 < cuts.length; c++) {
    const s0 = cuts[c];
    const s1 = cuts[c + 1];
    while (next < bySt.length && bySt[next].s0 <= s0 + 1e-6) active.push(bySt[next++]);
    active = active.filter((l) => l.s1 > s0 + 1e-6);
    if (s1 - s0 < 0.5 || active.length < 2) continue;
    const on = withoutPatterns(
      active.filter((l) => l.s1 >= s1 - 1e-6).sort((a, b) => a.rho - b.rho),
      tMax * 1.5,
    );
    let i = 0;
    while (i < on.length) {
      let j = i;
      while (j + 1 < on.length && on[j + 1].rho - on[j].rho <= tMax) j++;
      const m = j - i + 1;
      if (m >= 2) {
        for (let k = i; k < j; k++) {
          const gap = on[k + 1].rho - on[k].rho;
          if (gap >= tMin && gap <= tMax) put(`p${on[k].id}:${on[k + 1].id}`, s0, s1, on[k].rho, on[k + 1].rho, false);
        }
        if (m >= 3 && m <= 4) {
          const D = on[j].rho - on[i].rho;
          if (D >= tMin && D <= tMax) put(`m${on[i].id}:${on[j].id}`, s0, s1, on[i].rho, on[j].rho, true);
        }
      }
      i = j + 1;
    }
  }
  // Ventanas: solo si el muro sigue a un lado con el mismo grosor. Entonces sus líneas interiores
  // no son muros finos.
  const keep = bands.map((b) => !b.window);
  bands.forEach((w, wi) => {
    if (!w.window) return;
    const near = (b: Band) => Math.abs(b.rhoA - w.rhoA) <= 1.5 && Math.abs(b.rhoB - w.rhoB) <= 1.5;
    const ok = bands.some((b) => !b.window && near(b) && (Math.abs(b.s1 - w.s0) <= 2 || Math.abs(b.s0 - w.s1) <= 2));
    if (!ok) return;
    keep[wi] = true;
    bands.forEach((b, bi) => {
      if (b.window || near(b)) return;
      const inside = b.rhoA >= w.rhoA - 0.5 && b.rhoB <= w.rhoB + 0.5;
      const overlap = Math.min(b.s1, w.s1) - Math.max(b.s0, w.s0);
      if (inside && overlap > 0.5 * (b.s1 - b.s0)) keep[bi] = false;
    });
  });
  return bands.filter((_, i) => keep[i]);
}

/** ¿Los muros del dibujo son rellenos? Si una buena parte de las líneas son bordes de relleno. */
export function filledWalls(segs: Seg[]): boolean {
  let fill = 0;
  let all = 0;
  let n = 0;
  for (const s of segs) {
    if (s.curve) continue;
    const l = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
    all += l;
    if (s.fill) {
      fill += l;
      n++;
    }
  }
  return n >= 12 && fill >= 0.2 * all;
}

export function vectorPieces(segs: Seg[], params: Pick<DetectParams, 'minThickness' | 'maxThickness'>, onlyFill = false): Piece[] {
  const tMin = params.minThickness;
  const tMax = params.maxThickness;
  const pieces: Piece[] = [];
  const fine: { seg: Seg; theta: number; len: number }[] = [];
  for (const s of segs) {
    if (s.curve) continue;
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const len = Math.hypot(dx, dy);
    if (len < 2) continue;
    if (s.w >= tMin && !s.fill) {
      if (s.w <= tMax * 1.2) pieces.push({ a: s.a, b: s.b, t: s.w });
      continue;
    }
    if (onlyFill && !s.fill) continue;
    let theta = deg(Math.atan2(dy, dx));
    if (theta < 0) theta += 180;
    if (theta >= 179.5) theta -= 180;
    fine.push({ seg: s, theta, len });
  }
  fine.sort((a, b) => a.theta - b.theta);
  let i = 0;
  while (i < fine.length) {
    let j = i;
    while (j + 1 < fine.length && fine[j + 1].theta - fine[i].theta <= 1) j++;
    const grp = fine.slice(i, j + 1);
    i = j + 1;
    if (grp.length < 2) continue;
    let tw = 0;
    let th = 0;
    for (const g of grp) {
      th += g.theta * g.len;
      tw += g.len;
    }
    const rad = ((th / tw) * Math.PI) / 180;
    const u = { x: Math.cos(rad), y: Math.sin(rad) };
    const n = perp(u);
    const lines = mergeCollinear(
      grp.map(({ seg }) => {
        const p = dot(seg.a, u);
        const q = dot(seg.b, u);
        return { rho: (dot(seg.a, n) + dot(seg.b, n)) / 2, s0: Math.min(p, q), s1: Math.max(p, q) };
      }),
    );
    for (const b of groupBands(lines, tMin, tMax)) {
      const t = b.rhoB - b.rhoA;
      if (b.s1 - b.s0 < Math.max(5, 0.5 * t)) continue;
      const c = (b.rhoA + b.rhoB) / 2;
      pieces.push({
        a: { x: u.x * b.s0 + n.x * c, y: u.y * b.s0 + n.y * c },
        b: { x: u.x * b.s1 + n.x * c, y: u.y * b.s1 + n.y * c },
        t,
        window: b.window || undefined,
      });
    }
  }
  return pieces;
}

function segDist(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** ¿Hay alguna línea a menos de tol cm del punto? Con una rejilla para no mirarlas todas. */
export function vectorInk(segs: Seg[], tol: number): Ink {
  const cell = 25;
  const grid = new Map<string, Seg[]>();
  for (const s of segs) {
    const x0 = Math.floor((Math.min(s.a.x, s.b.x) - tol) / cell);
    const x1 = Math.floor((Math.max(s.a.x, s.b.x) + tol) / cell);
    const y0 = Math.floor((Math.min(s.a.y, s.b.y) - tol) / cell);
    const y1 = Math.floor((Math.max(s.a.y, s.b.y) + tol) / cell);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 4000) continue; // líneas enormes (marcos de hoja)
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const k = `${x},${y}`;
        const list = grid.get(k);
        if (list) list.push(s);
        else grid.set(k, [s]);
      }
    }
  }
  return (p) => {
    const list = grid.get(`${Math.floor(p.x / cell)},${Math.floor(p.y / cell)}`);
    if (!list) return false;
    for (const s of list) if (segDist(p, s.a, s.b) <= tol + s.w / 2) return true;
    return false;
  };
}

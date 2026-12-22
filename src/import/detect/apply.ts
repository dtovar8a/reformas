// Paso de lo detectado al plano, con las mismas operaciones que el dibujo a mano (los muros que se
// cruzan o se tocan se parten en nudos), y búsqueda de lo detectado bajo el ratón para revisarlo.

import { cross, dot, mul, norm, projectOnSegment, sub } from '../../model/geometry';
import { addOpening, addWall, fitsOpening, wallFrame, wallPinned } from '../../model/plan';
import type { Id, Plan, Vec } from '../../model/types';
import { WALL_HEIGHT } from '../../model/types';
import { opensToOutside } from '../../model/rooms';
import { addStructure, distanceToFootprint, onFloor } from '../../model/structure';
import type { Detection } from './types';

/**
 * Añade al plano los muros, huecos y pilares detectados que no están excluidos. replace: quita antes
 * los muros, nudos y huecos que hubiera, y los pilares si se han detectado pilares (los muebles, el
 * resto de la estructura, los nombres de las estancias y lo bloqueado se quedan: los pilares, y los
 * muros bloqueados o con una ventana bloqueada, con sus huecos). Lo detectado encima de lo bloqueado
 * no se pone: ya está.
 */
export function applyDetection(plan: Plan, det: Detection, excluded: ReadonlySet<string>, replace: boolean): Plan {
  let p: Plan = replace ? keepPinned(plan) : plan;
  const pinned = replace ? Object.values(p.walls).map((w) => ({ f: wallFrame(p, w), thickness: w.thickness })) : [];
  if (replace && det.pillars?.length) {
    p = { ...p, structure: Object.fromEntries(Object.entries(p.structure).filter(([, e]) => e.locked || (e.kind !== 'pilar' && e.kind !== 'pilar-redondo'))) };
  }
  const kept = Object.values(p.structure).filter((e) => e.locked && onFloor(e));
  for (const c of det.pillars ?? []) {
    if (excluded.has(c.id) || kept.some((e) => distanceToFootprint(e, c) < 1)) continue;
    [p] = addStructure(p, { kind: c.round ? 'pilar-redondo' : 'pilar', x: c.x, y: c.y, rotation: c.round ? 0 : c.rotation, width: c.width, depth: c.round ? c.width : c.depth });
  }
  const walls = det.walls.filter((w) => !excluded.has(w.id));
  // Primero los largos: así los cortos se apoyan en ellos.
  const order = [...walls].sort((a, b) => Math.hypot(b.b.x - b.a.x, b.b.y - b.a.y) - Math.hypot(a.b.x - a.a.x, a.b.y - a.a.y));
  for (const w of order) {
    // Lo que queda fuera de los muros bloqueados que se han quedado.
    for (const [a, b] of uncovered(w.a, w.b, w.thickness, pinned)) {
      p = addWall(p, { kind: 'free', point: a }, { kind: 'free', point: b }, { thickness: w.thickness, height: WALL_HEIGHT, kind: w.kind }).plan;
    }
  }
  const byId = new Map(walls.map((w) => [w.id, w]));
  for (const o of det.openings) {
    const w = byId.get(o.wallId);
    if (!w || excluded.has(o.id)) continue;
    const u = norm(sub(w.b, w.a));
    const mid = (o.from + o.to) / 2;
    const center = { x: w.a.x + u.x * mid, y: w.a.y + u.y * mid };
    const width = o.to - o.from;
    let target: Id | null = null;
    let offset = 0;
    let flip = false;
    for (const pw of Object.values(p.walls)) {
      const f = wallFrame(p, pw);
      if (Math.abs(cross(f.u, u)) > 0.02) continue;
      const pr = projectOnSegment(center, f.a, f.b);
      if (pr.dist > 1 || pr.t <= 0 || pr.t >= 1) continue;
      target = pw.id;
      offset = pr.tc * f.length;
      flip = dot(f.u, u) < 0;
      break;
    }
    if (!target || !fitsOpening(p, target, offset, width)) continue;
    const hinge = flip ? (o.hinge === 'a' ? 'b' : 'a') : o.hinge;
    const side = flip ? (o.side === 1 ? -1 : 1) : o.side;
    [p] = addOpening(p, { wallId: target, kind: o.kind, offset, width: Math.round(width), side, hinge, exterior: o.kind === 'doble' && opensToOutside(p, target, offset) });
  }
  return p;
}

/** El plano con solo los muros que no se pueden quitar (bloqueados o con una ventana bloqueada), sus nudos y sus huecos. */
function keepPinned(plan: Plan): Plan {
  const walls = Object.fromEntries(Object.entries(plan.walls).filter(([, w]) => wallPinned(plan, w)));
  const used = new Set(Object.values(walls).flatMap((w) => [w.a, w.b]));
  return {
    ...plan,
    walls,
    nodes: Object.fromEntries(Object.entries(plan.nodes).filter(([id]) => used.has(id))),
    openings: Object.fromEntries(Object.entries(plan.openings).filter(([, o]) => walls[o.wallId])),
  };
}

/**
 * Trozos del muro de a a b que no van por encima de ninguno de estos (en línea con él y a menos de
 * su medio grueso más 2 cm), sin los de menos de 5 cm. Donde se corta, el trozo acaba en el extremo
 * del muro que se queda, para unirse a él.
 */
function uncovered(a: Vec, b: Vec, thickness: number, walls: { f: ReturnType<typeof wallFrame>; thickness: number }[]): [Vec, Vec][] {
  const d = sub(b, a);
  const length = Math.hypot(d.x, d.y);
  if (!walls.length || length < 1e-6) return [[a, b]];
  const u = mul(d, 1 / length);
  type Span = { s: number; e: number; from: Vec; to: Vec };
  let free: Span[] = [{ s: 0, e: length, from: a, to: b }];
  for (const { f, thickness: t } of walls) {
    if (Math.abs(cross(f.u, u)) > 0.02) continue;
    const tol = Math.max(t, thickness) / 2 + 2;
    if (Math.abs(cross(sub(a, f.a), f.u)) > tol || Math.abs(cross(sub(b, f.a), f.u)) > tol) continue;
    const sa = dot(sub(f.a, a), u);
    const sb = dot(sub(f.b, a), u);
    const [c0, p0, c1, p1] = sa < sb ? [sa, f.a, sb, f.b] : [sb, f.b, sa, f.a];
    free = free.flatMap((sp): Span[] => {
      if (c1 <= sp.s || c0 >= sp.e) return [sp];
      const out: Span[] = [];
      if (c0 > sp.s) out.push({ s: sp.s, e: c0, from: sp.from, to: p0 });
      if (c1 < sp.e) out.push({ s: c1, e: sp.e, from: p1, to: sp.to });
      return out;
    });
  }
  return free.filter((sp) => sp.e - sp.s >= 5).map((sp) => [sp.from, sp.to]);
}

/** Pilar, muro o hueco detectado bajo el punto (los pilares y los huecos primero), o null. */
export function detectedAt(det: Detection, p: Vec, tol: number): string | null {
  for (const c of det.pillars ?? []) {
    const t = (c.rotation * Math.PI) / 180;
    const d = { x: p.x - c.x, y: p.y - c.y };
    const du = Math.abs(d.x * Math.cos(t) + d.y * Math.sin(t));
    const dv = Math.abs(-d.x * Math.sin(t) + d.y * Math.cos(t));
    if (c.round ? Math.hypot(d.x, d.y) <= c.width / 2 + tol : du <= c.width / 2 + tol && dv <= c.depth / 2 + tol) return c.id;
  }
  const byId = new Map(det.walls.map((w) => [w.id, w]));
  for (const o of det.openings) {
    const w = byId.get(o.wallId);
    if (!w) continue;
    const u = norm(sub(w.b, w.a));
    const rel = sub(p, w.a);
    const s = dot(rel, u);
    const off = Math.abs(cross(u, rel));
    if (s >= o.from - tol && s <= o.to + tol && off <= w.thickness / 2 + tol) return o.id;
  }
  let best: string | null = null;
  let bestD = Infinity;
  for (const w of det.walls) {
    const pr = projectOnSegment(p, w.a, w.b);
    const d = pr.dist - w.thickness / 2;
    if (d <= tol && d < bestD) {
      best = w.id;
      bestD = d;
    }
  }
  return best;
}

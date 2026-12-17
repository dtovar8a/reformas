// Paso de lo detectado al plano, con las mismas operaciones que el dibujo a mano (los muros que se
// cruzan o se tocan se parten en nudos), y búsqueda de lo detectado bajo el ratón para revisarlo.

import { cross, dot, norm, projectOnSegment, sub } from '../../model/geometry';
import { addOpening, addWall, fitsOpening, wallFrame } from '../../model/plan';
import type { Id, Plan, Vec } from '../../model/types';
import { WALL_HEIGHT } from '../../model/types';
import { opensToOutside } from '../../model/rooms';
import type { Detection } from './types';

/**
 * Añade al plano los muros y huecos detectados que no están excluidos. replace: quita antes los
 * muros, nudos y huecos que hubiera (los muebles y los nombres de las estancias se quedan).
 */
export function applyDetection(plan: Plan, det: Detection, excluded: ReadonlySet<string>, replace: boolean): Plan {
  let p: Plan = replace ? { ...plan, nodes: {}, walls: {}, openings: {} } : plan;
  const walls = det.walls.filter((w) => !excluded.has(w.id));
  // Primero los largos: así los cortos se apoyan en ellos.
  const order = [...walls].sort((a, b) => Math.hypot(b.b.x - b.a.x, b.b.y - b.a.y) - Math.hypot(a.b.x - a.a.x, a.b.y - a.a.y));
  for (const w of order) {
    p = addWall(p, { kind: 'free', point: w.a }, { kind: 'free', point: w.b }, { thickness: w.thickness, height: WALL_HEIGHT, kind: w.kind }).plan;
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

/** Muro o hueco detectado bajo el punto (los huecos primero), o null. */
export function detectedAt(det: Detection, p: Vec, tol: number): string | null {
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

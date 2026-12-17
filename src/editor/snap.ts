// Imán del cursor: a nudos, a muros, a múltiplos de 45° desde el punto anterior y a la alineación
// horizontal o vertical con otros nudos.

import { add, angleDeg, len, lineIntersection, mul, round, sub } from '../model/geometry';
import { nearestNode, nearestWall, wallFrame, type Target } from '../model/plan';
import type { Id, Plan, Vec } from '../model/types';

export interface Guide {
  a: Vec;
  b: Vec;
}

export interface SnapResult {
  point: Vec;
  target: Target;
  kind: 'node' | 'wall' | 'angle' | 'align' | 'free';
  guides: Guide[];
}

export interface SnapOptions {
  /** Centímetros por píxel de pantalla (1 / zoom). */
  cmPerPx: number;
  /** Punto anterior, para el imán de ángulos. */
  anchor?: Vec | null;
  excludeNodes?: Set<Id>;
  excludeWalls?: Set<Id>;
  /** Sin imán (tecla Alt). */
  disabled?: boolean;
  walls?: boolean;
}

const SNAP_PX = 10;
const ANGLE_TOL = 6;

export function snapPoint(plan: Plan, p: Vec, o: SnapOptions): SnapResult {
  if (o.disabled) return { point: p, target: { kind: 'free', point: p }, kind: 'free', guides: [] };
  const R = SNAP_PX * o.cmPerPx;

  const node = nearestNode(plan, p, R, o.excludeNodes);
  if (node) return { point: { x: node.x, y: node.y }, target: { kind: 'node', id: node.id }, kind: 'node', guides: [] };

  let q = { ...p };
  let kind: SnapResult['kind'] = 'free';
  let snappedAngle: number | null = null;
  const guides: Guide[] = [];
  const anchor = o.anchor ?? null;

  // Ángulo desde el punto anterior, con la longitud redondeada al centímetro.
  if (anchor) {
    const v = sub(p, anchor);
    const l = len(v);
    if (l > 0) {
      const ang = angleDeg(v);
      const snapped = round(ang, 45) % 360;
      let diff = Math.abs(ang - snapped);
      if (diff > 180) diff = 360 - diff;
      if (diff < ANGLE_TOL) {
        const r = (snapped * Math.PI) / 180;
        const dir = { x: Math.round(Math.cos(r) * 1e9) / 1e9, y: Math.round(Math.sin(r) * 1e9) / 1e9 };
        q = add(anchor, mul(dir, Math.round(l)));
        kind = 'angle';
        snappedAngle = snapped;
      }
    }
  }

  // Alineación con otros nudos.
  const nodes = Object.values(plan.nodes).filter((n) => !o.excludeNodes?.has(n.id));
  const alignX = (): void => {
    let best: { n: Vec; d: number } | null = null;
    for (const n of nodes) {
      const d = Math.abs(n.x - q.x);
      if (d < R && (!best || d < best.d)) best = { n, d };
    }
    if (best) {
      q = { ...q, x: best.n.x };
      guides.push({ a: best.n, b: q });
      if (kind === 'free') kind = 'align';
    }
  };
  const alignY = (): void => {
    let best: { n: Vec; d: number } | null = null;
    for (const n of nodes) {
      const d = Math.abs(n.y - q.y);
      if (d < R && (!best || d < best.d)) best = { n, d };
    }
    if (best) {
      q = { ...q, y: best.n.y };
      guides.push({ a: best.n, b: q });
      if (kind === 'free') kind = 'align';
    }
  };
  if (snappedAngle === null) {
    alignX();
    alignY();
  } else if (snappedAngle % 180 === 0) {
    alignX();
  } else if (snappedAngle % 180 === 90) {
    alignY();
  }
  if (anchor && kind === 'angle') guides.unshift({ a: anchor, b: q });

  // Muros: el punto se pega al eje del muro; si venimos con ángulo fijado, al cruce con él.
  if (o.walls !== false) {
    const w = nearestWall(plan, q, R, o.excludeWalls);
    if (w) {
      let point = w.point;
      if (anchor && kind === 'angle') {
        const f = wallFrame(plan, w.wall);
        const hit = lineIntersection(anchor, q, f.a, f.b);
        if (hit && hit.u >= 0 && hit.u <= 1) point = hit.point;
      }
      return { point, target: { kind: 'wall', id: w.wall.id, point }, kind: 'wall', guides };
    }
  }

  if (kind === 'free') q = { x: Math.round(q.x), y: Math.round(q.y) };
  return { point: q, target: { kind: 'free', point: q }, kind, guides };
}

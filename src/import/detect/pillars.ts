// Pilares en las capas de pilares de un DXF: cada contorno cerrado y pequeño (un rectángulo o un
// círculo) es un pilar. Se juntan las líneas que se tocan por los extremos; las tramas de dentro no
// tocan el contorno por sus extremos y se quedan aparte.

import { dot } from '../../model/geometry';
import type { Vec } from '../../model/types';
import type { DetectedPillar } from './types';
import type { Seg } from './vector';

/** Distancia a la que dos extremos se dan por el mismo punto, en cm. */
const JOIN = 1.5;
/** Medidas de un pilar, en cm. */
const MIN_SIDE = 8;
const MAX_SIDE = 150;

export function findPillars(segs: Seg[]): DetectedPillar[] {
  const list = segs.filter((s) => s.pillar);
  if (!list.length) return [];
  // Extremos en una rejilla, para juntar los que coinciden.
  const parent = list.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const grid = new Map<string, { p: Vec; i: number }[]>();
  const key = (x: number, y: number) => `${Math.floor(x / JOIN)},${Math.floor(y / JOIN)}`;
  const degree = new Map<number, number>();
  list.forEach((s, i) => {
    for (const p of [s.a, s.b]) {
      const gx = Math.floor(p.x / JOIN);
      const gy = Math.floor(p.y / JOIN);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (const q of grid.get(`${gx + dx},${gy + dy}`) ?? []) {
            if (q.i === i || Math.hypot(q.p.x - p.x, q.p.y - p.y) > JOIN) continue;
            parent[find(q.i)] = find(i);
            degree.set(i, (degree.get(i) ?? 0) + 1);
            degree.set(q.i, (degree.get(q.i) ?? 0) + 1);
          }
        }
      }
      const k = key(p.x, p.y);
      (grid.get(k) ?? grid.set(k, []).get(k)!).push({ p, i });
    }
  });
  const groups = new Map<number, number[]>();
  list.forEach((_, i) => (groups.get(find(i)) ?? groups.set(find(i), []).get(find(i))!).push(i));

  const found: Omit<DetectedPillar, 'id'>[] = [];
  for (const ids of groups.values()) {
    if (ids.length < 3) continue;
    // Cerrado: cada línea toca a otras por sus dos extremos (o casi todas).
    const open = ids.filter((i) => (degree.get(i) ?? 0) < 2).length;
    if (open > ids.length * 0.2) continue;
    const segsOf = ids.map((i) => list[i]);
    const pts = segsOf.flatMap((s) => [s.a, s.b]);
    const curves = segsOf.filter((s) => s.arc).length;
    // ¿Redondo? Muchos tramos a la misma distancia del centro.
    const cx = pts.reduce((sum, p) => sum + p.x, 0) / pts.length;
    const cy = pts.reduce((sum, p) => sum + p.y, 0) / pts.length;
    const radii = pts.map((p) => Math.hypot(p.x - cx, p.y - cy));
    const mean = radii.reduce((a, b) => a + b, 0) / radii.length;
    const spread = Math.sqrt(radii.reduce((a, r) => a + (r - mean) ** 2, 0) / radii.length);
    if ((ids.length >= 8 || curves > 0) && mean > 0 && spread / mean < 0.06) {
      const d = mean * 2;
      if (d >= MIN_SIDE && d <= MAX_SIDE) found.push({ x: round1(cx), y: round1(cy), width: round1(d), depth: round1(d), rotation: 0, round: true });
      continue;
    }
    // Rectángulo: alineado con su lado más largo.
    let longest = segsOf[0];
    for (const s of segsOf) if (Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) > Math.hypot(longest.b.x - longest.a.x, longest.b.y - longest.a.y)) longest = s;
    const L = Math.hypot(longest.b.x - longest.a.x, longest.b.y - longest.a.y);
    if (L < 1e-6) continue;
    let u = { x: (longest.b.x - longest.a.x) / L, y: (longest.b.y - longest.a.y) / L };
    // Giro entre 0 y 90°: así un pilar cuadrado sale igual se recorra como se recorra.
    while (Math.atan2(u.y, u.x) < -1e-9 || Math.atan2(u.y, u.x) >= Math.PI / 2 - 1e-9) u = { x: -u.y, y: u.x };
    const v = { x: -u.y, y: u.x };
    const us = pts.map((p) => dot(p, u));
    const vs = pts.map((p) => dot(p, v));
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    const width = u1 - u0;
    const depth = v1 - v0;
    if (width < MIN_SIDE || depth < MIN_SIDE || width > MAX_SIDE || depth > MAX_SIDE) continue;
    const cu = (u0 + u1) / 2;
    const cv = (v0 + v1) / 2;
    const rot = (Math.atan2(u.y, u.x) * 180) / Math.PI;
    found.push({ x: round1(u.x * cu + v.x * cv), y: round1(u.y * cu + v.y * cv), width: round1(width), depth: round1(depth), rotation: Math.round(rot * 10) / 10, round: false });
  }
  // Un pilar dibujado con dos contornos (el de fuera y el de dentro) cuenta una vez: el de fuera.
  found.sort((a, b) => b.width * b.depth - a.width * a.depth);
  const kept: Omit<DetectedPillar, 'id'>[] = [];
  const inside = (p: Vec, k: Omit<DetectedPillar, 'id'>) => {
    const t = (k.rotation * Math.PI) / 180;
    const d = { x: p.x - k.x, y: p.y - k.y };
    return Math.abs(d.x * Math.cos(t) + d.y * Math.sin(t)) < k.width / 2 && Math.abs(-d.x * Math.sin(t) + d.y * Math.cos(t)) < k.depth / 2;
  };
  for (const p of found) if (!kept.some((k) => inside(p, k))) kept.push(p);
  return kept.map((p, i) => ({ id: `dp${i + 1}`, ...p }));
}

const round1 = (v: number) => Math.round(v * 10) / 10;

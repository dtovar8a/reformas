import type { Vec } from './types';

export const vec = (x: number, y: number): Vec => ({ x, y });
export const add = (p: Vec, q: Vec): Vec => ({ x: p.x + q.x, y: p.y + q.y });
export const sub = (p: Vec, q: Vec): Vec => ({ x: p.x - q.x, y: p.y - q.y });
export const mul = (p: Vec, k: number): Vec => ({ x: p.x * k, y: p.y * k });
export const dot = (p: Vec, q: Vec): number => p.x * q.x + p.y * q.y;
export const cross = (p: Vec, q: Vec): number => p.x * q.y - p.y * q.x;
export const len = (p: Vec): number => Math.hypot(p.x, p.y);
export const dist = (p: Vec, q: Vec): number => Math.hypot(p.x - q.x, p.y - q.y);
export const lerp = (p: Vec, q: Vec, t: number): Vec => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });

export function norm(p: Vec): Vec {
  const l = len(p);
  return l === 0 ? { x: 0, y: 0 } : { x: p.x / l, y: p.y / l };
}

/** Perpendicular a la izquierda (en pantalla, con y hacia abajo, queda a la derecha). */
export const perp = (p: Vec): Vec => ({ x: -p.y, y: p.x });

export function rotate(p: Vec, deg: number, center: Vec = { x: 0, y: 0 }): Vec {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  return { x: center.x + dx * c - dy * s, y: center.y + dx * s + dy * c };
}

export interface Projection {
  /** Parámetro sobre la recta a→b sin limitar (0 en a, 1 en b). */
  t: number;
  /** Parámetro limitado al segmento. */
  tc: number;
  /** Punto más cercano del segmento. */
  point: Vec;
  /** Distancia del punto al segmento. */
  dist: number;
}

export function projectOnSegment(p: Vec, a: Vec, b: Vec): Projection {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 === 0 ? 0 : dot(sub(p, a), ab) / l2;
  const tc = Math.max(0, Math.min(1, t));
  const point = lerp(a, b, tc);
  return { t, tc, point, dist: dist(p, point) };
}

/**
 * Cruce de dos segmentos. Devuelve los parámetros sobre cada uno, o null si son paralelos
 * o no se cruzan dentro de los dos segmentos.
 */
export function segmentIntersection(p1: Vec, p2: Vec, p3: Vec, p4: Vec): { t: number; u: number; point: Vec } | null {
  const r = sub(p2, p1);
  const s = sub(p4, p3);
  const den = cross(r, s);
  if (Math.abs(den) < 1e-9) return null;
  const qp = sub(p3, p1);
  const t = cross(qp, s) / den;
  const u = cross(qp, r) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u, point: lerp(p1, p2, t) };
}

/** Cruce de dos rectas (sin limitar a los segmentos). */
export function lineIntersection(p1: Vec, p2: Vec, p3: Vec, p4: Vec): { t: number; u: number; point: Vec } | null {
  const r = sub(p2, p1);
  const s = sub(p4, p3);
  const den = cross(r, s);
  if (Math.abs(den) < 1e-9) return null;
  const qp = sub(p3, p1);
  const t = cross(qp, s) / den;
  return { t, u: cross(qp, r) / den, point: lerp(p1, p2, t) };
}

/** Ángulo en grados de 0 a 360. */
export function angleDeg(v: Vec): number {
  const a = (Math.atan2(v.y, v.x) * 180) / Math.PI;
  return a < 0 ? a + 360 : a;
}

export const round = (v: number, step = 1): number => Math.round(v / step) * step;
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

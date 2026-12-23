import { rotate } from '../model/geometry';
import type { BgImage, BgPlacement, Vec } from '../model/types';

export interface View {
  /** Punto del plano en el centro de la pantalla, en cm. */
  x: number;
  y: number;
  /** Píxeles de pantalla por centímetro. */
  zoom: number;
  /** Giro de la vista en grados, en el sentido de las agujas del reloj (0 a 360). El plano no cambia. */
  rot: number;
}

export interface Viewport {
  w: number;
  h: number;
}

export const MIN_ZOOM = 0.03;
export const MAX_ZOOM = 20;

/** Ángulo entre 0 y 360 (sin el 360). */
export const normRot = (deg: number): number => {
  const r = ((deg % 360) + 360) % 360;
  return Math.abs(r - 360) < 1e-9 ? 0 : r;
};

/** Ángulo entre -180 y 180, para comparar giros. */
const signed = (deg: number): number => {
  const r = normRot(deg);
  return r > 180 ? r - 360 : r;
};

export const worldToScreen = (p: Vec, v: View, vp: Viewport): Vec => {
  const d = rotate({ x: p.x - v.x, y: p.y - v.y }, v.rot);
  return { x: d.x * v.zoom + vp.w / 2, y: d.y * v.zoom + vp.h / 2 };
};

export const screenToWorld = (s: Vec, v: View, vp: Viewport): Vec => {
  const d = rotate({ x: (s.x - vp.w / 2) / v.zoom, y: (s.y - vp.h / 2) / v.zoom }, -v.rot);
  return { x: d.x + v.x, y: d.y + v.y };
};

/** Un desplazamiento en pantalla (px), pasado al plano (cm). */
export const screenDeltaToWorld = (d: Vec, v: View): Vec => rotate({ x: d.x / v.zoom, y: d.y / v.zoom }, -v.rot);

/** Caja del plano que se ve en pantalla (con la vista girada, la que abarca sus cuatro esquinas). */
export function visibleBounds(v: View, vp: Viewport): { minX: number; minY: number; maxX: number; maxY: number } {
  const ps = [
    { x: 0, y: 0 },
    { x: vp.w, y: 0 },
    { x: vp.w, y: vp.h },
    { x: 0, y: vp.h },
  ].map((p) => screenToWorld(p, v, vp));
  const xs = ps.map((p) => p.x);
  const ys = ps.map((p) => p.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/** Esquinas de la imagen de fondo en el plano. */
export function bgCorners(img: Pick<BgImage, 'widthPx' | 'heightPx'>, p: BgPlacement): Vec[] {
  const hw = (img.widthPx * p.cmPerPx) / 2;
  const hh = (img.heightPx * p.cmPerPx) / 2;
  const c = { x: p.cx, y: p.cy };
  return [
    { x: p.cx - hw, y: p.cy - hh },
    { x: p.cx + hw, y: p.cy - hh },
    { x: p.cx + hw, y: p.cy + hh },
    { x: p.cx - hw, y: p.cy + hh },
  ].map((q) => rotate(q, p.rotation, c));
}

/**
 * Vista que encaja estos puntos del plano en la pantalla, con margen, girada rot grados. bottom: lo que
 * se reserva además abajo (los controles de la vista), sin descentrar lo de arriba.
 */
export function fitPoints(pts: Vec[], vp: Viewport, rot = 0, margin = 48, bottom = 0): View {
  // La caja se mide en la pantalla: con la vista girada, sobre los puntos girados.
  const q = pts.map((p) => rotate(p, rot));
  const minX = Math.min(...q.map((p) => p.x));
  const maxX = Math.max(...q.map((p) => p.x));
  const minY = Math.min(...q.map((p) => p.y));
  const maxY = Math.max(...q.map((p) => p.y));
  const w = Math.max(maxX - minX, 50);
  const h = Math.max(maxY - minY, 50);
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.min((vp.w - margin * 2) / w, (vp.h - margin * 2 - bottom) / h)));
  // Lo encajado queda centrado en lo que queda libre: el centro de la pantalla, bottom/2 más abajo.
  const c = rotate({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 + bottom / 2 / zoom }, -rot);
  return { x: c.x, y: c.y, zoom, rot: normRot(rot) };
}

/** Vista que encaja un rectángulo del plano en la pantalla, con margen. */
export const fitRect = (minX: number, minY: number, maxX: number, maxY: number, vp: Viewport, rot = 0, margin = 48): View =>
  fitPoints(
    [
      { x: minX, y: minY },
      { x: maxX, y: minY },
      { x: maxX, y: maxY },
      { x: minX, y: maxY },
    ],
    vp,
    rot,
    margin,
  );

/**
 * Ángulo (en el plano) que hay que dar a un texto que va en la dirección deg para que en pantalla, con
 * la vista girada rot, se lea de izquierda a derecha (los verticales, de arriba abajo).
 */
export function readableDeg(deg: number, rot = 0): number {
  let s = signed(deg + rot);
  if (s > 90.01 || s < -89.99) s += 180;
  return signed(s - rot);
}

/** Giro de la vista más cercano a rot con el que la dirección deg queda horizontal o vertical en pantalla. */
export function alignedRot(deg: number, rot: number): number {
  const base = -deg;
  const k = Math.round(signed(rot - base) / 90);
  return normRot(base + k * 90);
}

/** La dirección deg ya se ve horizontal o vertical con la vista girada rot. */
export const isAligned = (deg: number, rot: number): boolean => Math.abs(signed(alignedRot(deg, rot) - rot)) < 0.05;

/** Texto del giro, en grados enteros o con un decimal: «90°», «12,5°». */
export function rotLabel(rot: number): string {
  const r = Math.round(normRot(rot) * 10) / 10;
  return `${(r === 360 ? 0 : r).toLocaleString('es-ES', { maximumFractionDigits: 1 })}°`;
}

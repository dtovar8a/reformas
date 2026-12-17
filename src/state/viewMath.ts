import { rotate } from '../model/geometry';
import type { BgImage, BgPlacement, Vec } from '../model/types';

export interface View {
  /** Punto del plano en el centro de la pantalla, en cm. */
  x: number;
  y: number;
  /** Píxeles de pantalla por centímetro. */
  zoom: number;
}

export interface Viewport {
  w: number;
  h: number;
}

export const MIN_ZOOM = 0.03;
export const MAX_ZOOM = 20;

export const worldToScreen = (p: Vec, v: View, vp: Viewport): Vec => ({
  x: (p.x - v.x) * v.zoom + vp.w / 2,
  y: (p.y - v.y) * v.zoom + vp.h / 2,
});

export const screenToWorld = (s: Vec, v: View, vp: Viewport): Vec => ({
  x: (s.x - vp.w / 2) / v.zoom + v.x,
  y: (s.y - vp.h / 2) / v.zoom + v.y,
});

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

/** Vista que encaja un rectángulo del plano en la pantalla, con margen. */
export function fitRect(minX: number, minY: number, maxX: number, maxY: number, vp: Viewport, margin = 48): View {
  const w = Math.max(maxX - minX, 50);
  const h = Math.max(maxY - minY, 50);
  const zoom = Math.min((vp.w - margin * 2) / w, (vp.h - margin * 2) / h);
  return {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    zoom: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom)),
  };
}

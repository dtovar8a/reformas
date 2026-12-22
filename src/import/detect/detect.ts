// Detección completa sobre el plano de fondo: de píxeles (o líneas) de la imagen a muros y huecos en
// centímetros del plano, con la posición, la escala y el giro del fondo.

import { rotate } from '../../model/geometry';
import type { BgPlacement, Vec } from '../../model/types';
import { assemble } from './assemble';
import { darkMask, otsu, rasterInk, rasterPieces, type Raster } from './raster';
import type { DetectParams, Detection } from './types';
import { filledWalls, vectorInk, vectorPieces, type Seg } from './vector';
import { findPillars } from './pillars';

/** Líneas de un PDF o DXF en píxeles de la imagen de fondo: x1, y1, x2, y2, grosor, marcas. */
export interface VectorData {
  format: 1;
  kind: 'pdf' | 'dxf';
  width: number;
  height: number;
  segs: number[];
}

/** Marcas de cada línea. */
export const SEG_CURVE = 1;
export const SEG_FILL = 2;
/** De una capa que no es de muros (DXF): cuenta para ver puertas y ventanas, no para formar muros. */
export const SEG_NOWALL = 4;
/** De una capa de pilares (DXF): sus contornos cerrados son pilares. */
export const SEG_PILLAR = 8;

type Place = Pick<BgPlacement, 'cx' | 'cy' | 'cmPerPx' | 'rotation'>;

/** De un punto de la imagen (en píxeles, de 0 a ancho) al plano. */
export function imageToWorld(place: Place, W: number, H: number): (p: Vec) => Vec {
  const c = { x: place.cx, y: place.cy };
  return (p) => rotate({ x: place.cx + (p.x - W / 2) * place.cmPerPx, y: place.cy + (p.y - H / 2) * place.cmPerPx }, place.rotation, c);
}

export function worldToImage(place: Place, W: number, H: number): (p: Vec) => Vec {
  const c = { x: place.cx, y: place.cy };
  return (p) => {
    const q = rotate(p, -place.rotation, c);
    return { x: (q.x - place.cx) / place.cmPerPx + W / 2, y: (q.y - place.cy) / place.cmPerPx + H / 2 };
  };
}

export interface RasterResult {
  detection: Detection;
  /** Umbral usado (el automático si no se dio). */
  threshold: number;
}

/**
 * gray: la imagen de fondo en grises, reducida factor veces. W, H: tamaño original de la imagen.
 */
export function detectRaster(gray: Raster, factor: number, W: number, H: number, place: Place, params: DetectParams): RasterResult {
  const threshold = params.threshold ?? otsu(gray);
  const mask = darkMask(gray, threshold);
  const cmpp = place.cmPerPx * factor;
  const toWorld = imageToWorld(place, W, H);
  const toImage = worldToImage(place, W, H);
  const pieces = rasterPieces(mask, gray.w, gray.h, cmpp, params).map((p) => ({
    a: toWorld({ x: p.a.x * factor, y: p.a.y * factor }),
    b: toWorld({ x: p.b.x * factor, y: p.b.y * factor }),
    t: p.t * cmpp,
  }));
  // Las líneas finas (arcos de puerta, ventanas) salen más claras, sobre todo al reducir la imagen:
  // para verlas se usa un umbral más permisivo.
  const inkMask = darkMask(gray, Math.min(250, threshold + (255 - threshold) * 0.5));
  const inkPx = rasterInk(inkMask, gray.w, gray.h);
  const ink = (p: Vec) => {
    const q = toImage(p);
    return inkPx({ x: q.x / factor, y: q.y / factor });
  };
  return { detection: assemble(pieces, ink, params, cmpp), threshold };
}

/** Líneas del dibujo en centímetros del plano. */
export function vectorSegs(v: VectorData, place: Place): Seg[] {
  const toWorld = imageToWorld(place, v.width, v.height);
  const out: Seg[] = [];
  const s = v.segs;
  for (let i = 0; i + 5 < s.length; i += 6) {
    const flags = s[i + 5];
    out.push({
      a: toWorld({ x: s[i], y: s[i + 1] }),
      b: toWorld({ x: s[i + 2], y: s[i + 3] }),
      w: s[i + 4] * place.cmPerPx,
      curve: (flags & (SEG_CURVE | SEG_NOWALL | SEG_PILLAR)) !== 0,
      fill: (flags & SEG_FILL) !== 0,
      ...(flags & SEG_PILLAR ? { pillar: true } : {}),
      ...(flags & SEG_CURVE ? { arc: true } : {}),
    });
  }
  return out;
}

export function detectVector(v: VectorData, place: Place, params: DetectParams): Detection {
  const segs = vectorSegs(v, place);
  const pieces = vectorPieces(segs, params, filledWalls(segs));
  const ink = vectorInk(segs, Math.max(1.5, place.cmPerPx * 1.5));
  const det = assemble(pieces, ink, params, 1);
  const pillars = findPillars(segs);
  return pillars.length ? { ...det, pillars } : det;
}

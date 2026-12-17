// Detección en una imagen: los muros son bandas oscuras gruesas. Para cada píxel oscuro se mide la
// racha de oscuro en horizontal y en vertical: en un muro horizontal, la vertical es su grosor (entre
// el mínimo y el máximo) y la horizontal, mucho más larga. Las líneas finas (texto, cotas, muebles,
// hojas de puerta, ventanas) no llegan al grosor mínimo y se quedan fuera; sirven después para
// reconocer las puertas y las ventanas en los huecos.
// Solo se encuentran muros horizontales y verticales (en los ejes de la imagen).

import type { Vec } from '../../model/types';
import { MIN_WALL, type DetectParams, type Piece } from './types';

/** Imagen en escala de grises (0 negro – 255 blanco) o máscara (1 oscuro). */
export interface Raster {
  w: number;
  h: number;
  data: Uint8Array;
}

/** Grises desde RGBA, reduciendo factor × factor píxeles a uno (la transparencia cuenta como blanco). */
export function grayFromRGBA(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, factor = 1): Raster {
  const f = Math.max(1, Math.floor(factor));
  const W = Math.max(1, Math.floor(w / f));
  const H = Math.max(1, Math.floor(h / f));
  const out = new Uint8Array(W * H);
  const n = f * f;
  for (let Y = 0; Y < H; Y++) {
    for (let X = 0; X < W; X++) {
      let sum = 0;
      for (let dy = 0; dy < f; dy++) {
        let i = ((Y * f + dy) * w + X * f) * 4;
        for (let dx = 0; dx < f; dx++, i += 4) {
          const a = rgba[i + 3] / 255;
          const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
          sum += lum * a + 255 * (1 - a);
        }
      }
      out[Y * W + X] = Math.round(sum / n);
    }
  }
  return { w: W, h: H, data: out };
}

/** Umbral de Otsu: el que mejor separa lo oscuro (dibujo) de lo claro (papel). */
export function otsu(g: Raster): number {
  const hist = new Float64Array(256);
  for (let i = 0; i < g.data.length; i++) hist[g.data[i]]++;
  const total = g.data.length;
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];
  let wB = 0;
  let sumB = 0;
  let best = 0;
  let thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      thr = t;
    }
  }
  // Píxeles con valor <= thr son oscuros; se deja un poco de margen hacia el papel.
  return Math.min(250, thr + 1);
}

export function darkMask(g: Raster, thr: number): Uint8Array {
  const m = new Uint8Array(g.data.length);
  for (let i = 0; i < m.length; i++) m[i] = g.data[i] < thr ? 1 : 0;
  return m;
}

/** Rachas de 1 en horizontal y en vertical para cada píxel. */
function runs(mask: Uint8Array, w: number, h: number): { hr: Uint32Array; vr: Uint32Array } {
  const hr = new Uint32Array(w * h);
  const vr = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let x = 0;
    while (x < w) {
      if (!mask[row + x]) {
        x++;
        continue;
      }
      const s = x;
      while (x < w && mask[row + x]) x++;
      hr.fill(x - s, row + s, row + x);
    }
  }
  for (let x = 0; x < w; x++) {
    let y = 0;
    while (y < h) {
      if (!mask[y * w + x]) {
        y++;
        continue;
      }
      const s = y;
      while (y < h && mask[y * w + x]) y++;
      const len = y - s;
      for (let k = s; k < y; k++) vr[k * w + x] = len;
    }
  }
  return { hr, vr };
}

interface Band {
  /** Extremos a lo largo (en píxeles, bordes) y posición del eje y grosor a lo ancho. */
  s0: number;
  s1: number;
  c: number;
  t: number;
}

const median = (v: number[]): number => {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  return s[s.length >> 1];
};

/** Bandas horizontales: píxeles con racha vertical de grosor de muro y racha horizontal mucho más larga. */
function horizontalBands(mask: Uint8Array, w: number, h: number, tMin: number, tMax: number, minLen: number): Band[] {
  const { hr, vr } = runs(mask, w, h);
  const H = new Uint8Array(w * h);
  for (let i = 0; i < H.length; i++) {
    const v = vr[i];
    if (mask[i] && v >= tMin && v <= tMax && hr[i] >= 1.5 * v) H[i] = 1;
  }
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  const pix: number[] = [];
  const bands: Band[] = [];
  for (let start = 0; start < H.length; start++) {
    if (!H[start] || seen[start]) continue;
    // Componente conexa (4 vecinos).
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    pix.length = 0;
    let minX = w;
    let maxX = -1;
    while (top) {
      const i = stack[--top];
      pix.push(i);
      const x = i % w;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
      for (const j of nb) {
        if (j >= 0 && j < H.length && H[j] && !seen[j]) {
          seen[j] = 1;
          stack[top++] = j;
        }
      }
    }
    const width = maxX - minX + 1;
    if (width < minLen) continue;
    const count = new Float64Array(width);
    const sumY = new Float64Array(width);
    for (const i of pix) {
      const x = (i % w) - minX;
      count[x]++;
      sumY[x] += Math.floor(i / w) + 0.5;
    }
    const counts: number[] = [];
    const centers: number[] = [];
    for (let x = 0; x < width; x++) {
      if (!count[x]) continue;
      counts.push(count[x]);
      centers.push(sumY[x] / count[x]);
    }
    const t = median(counts);
    if (t < tMin * 0.8) continue;
    let x0 = -1;
    let x1 = -1;
    for (let x = 0; x < width; x++) {
      if (count[x] >= 0.5 * t) {
        if (x0 < 0) x0 = x;
        x1 = x;
      }
    }
    const len = x1 - x0 + 1;
    if (x0 < 0 || len < Math.max(minLen, 0.8 * t)) continue;
    if (pix.length < 0.6 * len * t) continue; // manchas o diagonales, no bandas
    bands.push({ s0: minX + x0, s1: minX + x1 + 1, c: median(centers), t });
  }
  return bands;
}

function transpose(mask: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x * h + y] = mask[y * w + x];
  return out;
}

/**
 * Trozos de muro de una máscara (1 = oscuro), en píxeles de la máscara (coordenadas continuas: el
 * píxel x ocupa de x a x+1). cmPerPx: centímetros por píxel de la máscara.
 */
export function rasterPieces(mask: Uint8Array, w: number, h: number, cmPerPx: number, params: Pick<DetectParams, 'minThickness' | 'maxThickness'>): Piece[] {
  const tMin = Math.max(2, params.minThickness / cmPerPx);
  const tMax = Math.max(tMin + 1, params.maxThickness / cmPerPx);
  // Trozos cortos también: entre una ventana y una esquina puede quedar muy poco muro. Los muros
  // finales se filtran al montarlos.
  const minLen = Math.max(3, Math.min(MIN_WALL / cmPerPx, tMin));
  const pieces: Piece[] = [];
  for (const b of horizontalBands(mask, w, h, tMin, tMax, minLen)) pieces.push({ a: { x: b.s0, y: b.c }, b: { x: b.s1, y: b.c }, t: b.t });
  for (const b of horizontalBands(transpose(mask, w, h), h, w, tMin, tMax, minLen)) pieces.push({ a: { x: b.c, y: b.s0 }, b: { x: b.c, y: b.s1 }, t: b.t });
  return pieces;
}

/** ¿Hay oscuro en el píxel del punto o en los de alrededor? (punto en píxeles de la máscara) */
export function rasterInk(mask: Uint8Array, w: number, h: number): (p: Vec) => boolean {
  return (p) => {
    const cx = Math.floor(p.x);
    const cy = Math.floor(p.y);
    for (let y = cy - 1; y <= cy + 1; y++) {
      if (y < 0 || y >= h) continue;
      for (let x = cx - 1; x <= cx + 1; x++) {
        if (x >= 0 && x < w && mask[y * w + x]) return true;
      }
    }
    return false;
  };
}

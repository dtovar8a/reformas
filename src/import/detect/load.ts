// Carga de los datos para detectar (en el navegador): la imagen de fondo en grises, reducida a
// 1 cm por píxel como mucho (no hace falta más y va más rápido), y las líneas guardadas de un PDF o DXF.

import { grayFromRGBA, type Raster } from './raster';
import type { VectorData } from './detect';

/** Píxeles como mucho de la imagen reducida. */
const MAX_PIXELS = 9_000_000;

export function reduceFactor(W: number, H: number, cmPerPx: number): number {
  let f = cmPerPx >= 1 ? 1 : Math.max(1, Math.floor(1 / cmPerPx));
  while ((W / f) * (H / f) > MAX_PIXELS) f++;
  return f;
}

export async function loadGray(blob: Blob, W: number, H: number, cmPerPx: number): Promise<{ gray: Raster; factor: number }> {
  const factor = reduceFactor(W, H, cmPerPx);
  const w = Math.max(1, Math.floor(W / factor));
  const h = Math.max(1, Math.floor(H / factor));
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('El navegador no deja leer la imagen.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    return { gray: grayFromRGBA(data, w, h, 1), factor };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function loadVector(blob: Blob): Promise<VectorData> {
  const v = JSON.parse(await blob.text()) as VectorData;
  if (!v || v.format !== 1 || !Array.isArray(v.segs)) throw new Error('Las líneas guardadas del plano no se pueden leer.');
  return v;
}

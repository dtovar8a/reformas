// Importación del plano de fondo: una imagen tal cual, o una página de un PDF convertida en imagen
// (y, si el PDF es vectorial, también sus líneas, para detectar los muros con precisión).

import type { VectorData } from './detect/detect';
import { straightCount, vectorsFromOps, type PdfOps } from './pdfVector';
import { dxfImage, type DxfDrawing, type DxfUnit } from './dxf';

/** Lo elegido al importar un DXF: capas que se ven, capas de muros y unidades. */
export interface DxfChoice {
  drawing: DxfDrawing;
  layers: Set<number>;
  walls: Set<number>;
  unit: DxfUnit;
}

export interface ImportedImage {
  blob: Blob;
  ext: string;
  width: number;
  height: number;
  source: string;
  /** Líneas del PDF o DXF, en píxeles de la imagen. */
  vector?: VectorData;
  /** Centímetros por píxel, si el fichero trae la escala (DXF). */
  cmPerPx?: number;
}

const IMAGE_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
};

export const isPdf = (file: File): boolean => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
export const isDxf = (file: File): boolean => /\.dxf$/i.test(file.name);
const isDwg = (file: File): boolean => /\.dwg$/i.test(file.name);

export const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/svg+xml,application/pdf,.pdf,.dxf,.dwg';

/** Medida de la mayor dimensión de la imagen que se genera desde un PDF. */
const PDF_TARGET_PX = 4000;

export function imageSize(blob: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth || 1000, height: img.naturalHeight || 1000 });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se ha podido leer la imagen.'));
    };
    img.src = url;
  });
}

async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

export async function pdfPageCount(file: File): Promise<number> {
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const n = doc.numPages;
  await task.destroy();
  return n;
}

async function renderPdfPage(file: File, pageNumber: number): Promise<ImportedImage> {
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  try {
    const page = await doc.getPage(Math.min(Math.max(1, pageNumber), doc.numPages));
    const base = page.getViewport({ scale: 1 });
    const scale = PDF_TARGET_PX / Math.max(base.width, base.height);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport, background: 'rgb(255,255,255)' }).promise;
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se ha podido convertir el PDF.'))), 'image/png'),
    );
    let vector: VectorData | undefined;
    try {
      const list = await page.getOperatorList();
      const v = vectorsFromOps(list.fnArray, list.argsArray as unknown[][], pdfjs.OPS as unknown as PdfOps, viewport.transform as [number, number, number, number, number, number], canvas.width, canvas.height);
      // Un PDF escaneado no tiene líneas: solo la imagen.
      if (straightCount(v) >= 40) vector = v;
    } catch {
      vector = undefined;
    }
    return { blob, ext: 'png', width: canvas.width, height: canvas.height, source: file.name, vector };
  } finally {
    await task.destroy();
  }
}

/** Imagen de fondo de un DXF: sus líneas dibujadas a 2 px/cm como mucho. */
async function renderDxf(file: File, choice: DxfChoice): Promise<ImportedImage> {
  const img = dxfImage(choice.drawing, choice.layers, choice.unit, choice.walls);
  if (!img) throw new Error('Las capas elegidas no tienen nada que dibujar.');
  const { width, height, segs } = img.vector;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('El navegador no deja dibujar el DXF.');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, width, height);
  g.fillStyle = '#4a4a4a';
  for (const f of img.fills) {
    g.beginPath();
    g.moveTo(f[0], f[1]);
    for (let k = 2; k < f.length; k += 2) g.lineTo(f[k], f[k + 1]);
    g.closePath();
    g.fill();
  }
  g.strokeStyle = '#1b1b1b';
  g.lineWidth = 1.3;
  g.lineCap = 'round';
  for (let start = 0; start < segs.length; start += 6 * 4000) {
    g.beginPath();
    for (let i = start; i < Math.min(segs.length, start + 6 * 4000); i += 6) {
      g.moveTo(segs[i], segs[i + 1]);
      g.lineTo(segs[i + 2], segs[i + 3]);
    }
    g.stroke();
  }
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se ha podido dibujar el DXF.'))), 'image/png'));
  return { blob, ext: 'png', width, height, source: file.name, vector: img.vector, cmPerPx: img.cmPerPx };
}

export async function importPlanFile(file: File, pdfPage = 1, dxf?: DxfChoice): Promise<ImportedImage> {
  if (isDwg(file)) {
    throw new Error('Los DWG no se pueden leer en el navegador. Guárdalo como DXF desde tu programa de CAD (Guardar como → DXF) o con un conversor gratuito como ODA File Converter.');
  }
  if (isDxf(file)) {
    if (!dxf) throw new Error('Falta elegir las capas del DXF.');
    return renderDxf(file, dxf);
  }
  if (isPdf(file)) return renderPdfPage(file, pdfPage);
  const ext = IMAGE_EXT[file.type] ?? file.name.split('.').pop()?.toLowerCase();
  if (!ext || !Object.values(IMAGE_EXT).includes(ext)) throw new Error('Formato no admitido. Usa PNG, JPG, WebP, GIF, BMP, SVG, PDF o DXF.');
  const { width, height } = await imageSize(file);
  return { blob: file, ext, width, height, source: file.name };
}

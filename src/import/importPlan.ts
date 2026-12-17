// Importación del plano de fondo: una imagen tal cual, o una página de un PDF convertida en imagen.

export interface ImportedImage {
  blob: Blob;
  ext: string;
  width: number;
  height: number;
  source: string;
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

export const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/svg+xml,application/pdf,.pdf';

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
    return { blob, ext: 'png', width: canvas.width, height: canvas.height, source: file.name };
  } finally {
    await task.destroy();
  }
}

export async function importPlanFile(file: File, pdfPage = 1): Promise<ImportedImage> {
  if (isPdf(file)) return renderPdfPage(file, pdfPage);
  const ext = IMAGE_EXT[file.type] ?? file.name.split('.').pop()?.toLowerCase();
  if (!ext || !Object.values(IMAGE_EXT).includes(ext)) throw new Error('Formato no admitido. Usa PNG, JPG, WebP, GIF, BMP, SVG o PDF.');
  const { width, height } = await imageSize(file);
  return { blob: file, ext, width, height, source: file.name };
}

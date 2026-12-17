// Líneas de una página de PDF (planos vectoriales): se recorren las órdenes de dibujo de pdf.js con
// su transformación y se guardan los tramos en píxeles de la imagen que se genera del PDF, con el
// grosor del trazo y si son el borde de un relleno oscuro (muros rellenos). Los textos y las imágenes
// no cuentan. Las curvas se guardan en trozos rectos, marcadas.

import type { VectorData } from './detect/detect';
import { SEG_CURVE, SEG_FILL } from './detect/detect';

type M = [number, number, number, number, number, number];

interface Gs {
  m: M;
  lw: number;
  stroke: string;
  fill: string;
}

/** Órdenes de pdf.js que se usan (pdfjs-dist exporta la tabla completa como OPS). */
export interface PdfOps {
  save: number;
  restore: number;
  transform: number;
  setLineWidth: number;
  setGState: number;
  setStrokeRGBColor: number;
  setFillRGBColor: number;
  constructPath: number;
  paintFormXObjectBegin: number;
  paintFormXObjectEnd: number;
  stroke: number;
  closeStroke: number;
  fill: number;
  eoFill: number;
  fillStroke: number;
  eoFillStroke: number;
  closeFillStroke: number;
  closeEOFillStroke: number;
}

const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

/** Luminosidad (0 negro – 1 blanco) de un color de pdf.js («#rrggbb» o [r, g, b]). */
export function luminance(c: unknown): number {
  let r = 0;
  let g = 0;
  let b = 0;
  if (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) {
    r = parseInt(c.slice(1, 3), 16);
    g = parseInt(c.slice(3, 5), 16);
    b = parseInt(c.slice(5, 7), 16);
  } else if (Array.isArray(c) && c.length >= 3) {
    [r, g, b] = c as number[];
  } else return 0.5; // trama u otro relleno: término medio
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** Recorre una lista de órdenes (fnArray, argsArray) y devuelve los tramos. */
export function vectorsFromOps(fnArray: number[], argsArray: unknown[][], OPS: PdfOps, base: M, width: number, height: number): VectorData {
  const segs: number[] = [];
  const stack: Gs[] = [];
  let gs: Gs = { m: base, lw: 1, stroke: '#000000', fill: '#000000' };
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const push = (x1: number, y1: number, x2: number, y2: number, w: number, flags: number) => {
    if (Math.abs(x1 - x2) < 0.05 && Math.abs(y1 - y2) < 0.05) return;
    segs.push(r1(x1), r1(y1), r1(x2), r1(y2), r1(w), flags);
  };
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i] ?? [];
    switch (fn) {
      case OPS.save:
        stack.push({ ...gs });
        break;
      case OPS.restore:
        gs = stack.pop() ?? gs;
        break;
      case OPS.transform:
        gs.m = mul(gs.m, args as unknown as M);
        break;
      case OPS.paintFormXObjectBegin:
        stack.push({ ...gs });
        if (Array.isArray(args[0]) || ArrayBuffer.isView(args[0])) gs.m = mul(gs.m, Array.from(args[0] as ArrayLike<number>) as M);
        break;
      case OPS.paintFormXObjectEnd:
        gs = stack.pop() ?? gs;
        break;
      case OPS.setLineWidth:
        gs.lw = Number(args[0]) || 0;
        break;
      case OPS.setGState:
        for (const entry of (args[0] as [string, unknown][]) ?? []) if (entry[0] === 'LW') gs.lw = Number(entry[1]) || 0;
        break;
      case OPS.setStrokeRGBColor:
        gs.stroke = args[0] as string;
        break;
      case OPS.setFillRGBColor:
        gs.fill = args[0] as string;
        break;
      case OPS.constructPath: {
        const op = args[0] as number;
        const isStroke = op === OPS.stroke || op === OPS.closeStroke || op === OPS.fillStroke || op === OPS.eoFillStroke || op === OPS.closeFillStroke || op === OPS.closeEOFillStroke;
        const isFill = op === OPS.fill || op === OPS.eoFill || op === OPS.fillStroke || op === OPS.eoFillStroke || op === OPS.closeFillStroke || op === OPS.closeEOFillStroke;
        if (!isStroke && !isFill) break; // trazado de recorte, sin pintar
        const strokeVisible = isStroke && luminance(gs.stroke) < 0.92;
        const fillLum = luminance(gs.fill);
        const fillVisible = isFill && fillLum < 0.92;
        if (!strokeVisible && !fillVisible) break; // blanco sobre blanco: tapa, no dibuja
        const darkFill = fillVisible && fillLum < 0.85;
        const m = gs.m;
        const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
        const w = strokeVisible ? gs.lw * scale : 0;
        const flags = darkFill ? SEG_FILL : 0;
        const data = (args[1] as ArrayLike<number>[] | undefined)?.[0];
        if (!data) break;
        const X = (x: number, y: number) => m[0] * x + m[2] * y + m[4];
        const Y = (x: number, y: number) => m[1] * x + m[3] * y + m[5];
        let cx = 0;
        let cy = 0;
        let sx = 0;
        let sy = 0;
        let k = 0;
        while (k < data.length) {
          const code = data[k++];
          if (code === 0) {
            cx = sx = data[k++];
            cy = sy = data[k++];
          } else if (code === 1) {
            const x = data[k++];
            const y = data[k++];
            push(X(cx, cy), Y(cx, cy), X(x, y), Y(x, y), w, flags);
            cx = x;
            cy = y;
          } else if (code === 2 || code === 3) {
            const pts = code === 2 ? [data[k], data[k + 1], data[k + 2], data[k + 3], data[k + 4], data[k + 5]] : [data[k], data[k + 1], data[k + 2], data[k + 3]];
            k += pts.length;
            const N = 8;
            let px = cx;
            let py = cy;
            for (let s = 1; s <= N; s++) {
              const t = s / N;
              let x: number;
              let y: number;
              if (code === 2) {
                const u = 1 - t;
                x = u * u * u * cx + 3 * u * u * t * pts[0] + 3 * u * t * t * pts[2] + t * t * t * pts[4];
                y = u * u * u * cy + 3 * u * u * t * pts[1] + 3 * u * t * t * pts[3] + t * t * t * pts[5];
              } else {
                const u = 1 - t;
                x = u * u * cx + 2 * u * t * pts[0] + t * t * pts[2];
                y = u * u * cy + 2 * u * t * pts[1] + t * t * pts[3];
              }
              push(X(px, py), Y(px, py), X(x, y), Y(x, y), w, flags | SEG_CURVE);
              px = x;
              py = y;
            }
            cx = px;
            cy = py;
          } else if (code === 4) {
            push(X(cx, cy), Y(cx, cy), X(sx, sy), Y(sx, sy), w, flags);
            cx = sx;
            cy = sy;
          } else break; // código desconocido: se deja el trazado
        }
        break;
      }
    }
  }
  return { format: 1, kind: 'pdf', width, height, segs };
}

/** Tramos rectos de verdad (sin curvas): si hay pocos, el PDF es una imagen escaneada. */
export function straightCount(v: VectorData): number {
  let n = 0;
  for (let i = 5; i < v.segs.length; i += 6) if (!(v.segs[i] & SEG_CURVE)) n++;
  return n;
}

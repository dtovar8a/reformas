// Plano de prueba para la detección, como imagen y como dibujo de líneas.
import type { Raster } from '../../src/import/detect/raster';
import type { VectorData } from '../../src/import/detect/detect';

// Plano de prueba (1 px = 1 cm): recinto exterior de 25 cm de 50 a 550 × 50 a 350, tabique de 10 cm
// en x = 300 con una puerta de 80 (de y = 150 a 230, bisagras arriba, abre hacia la derecha) y una
// ventana de 120 en la fachada de abajo (x de 150 a 270) dibujada con tres líneas.

export const W = 600;
export const H = 450;

export function rasterPlan(): Raster {
  const data = new Uint8Array(W * H).fill(255);
  const rect = (x0: number, y0: number, x1: number, y1: number, v = 0) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data[y * W + x] = v;
  };
  const dot = (x: number, y: number) => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi >= 0 && xi < W && yi >= 0 && yi < H) data[yi * W + xi] = 0;
  };
  // Muros exteriores.
  rect(50, 50, 550, 75);
  rect(50, 325, 150, 350);
  rect(270, 325, 550, 350);
  rect(50, 50, 75, 350);
  rect(525, 50, 550, 350);
  // Ventana: tres líneas finas.
  for (const y of [325, 337, 349]) rect(150, y, 270, y + 1);
  // Tabique con el hueco de la puerta.
  rect(295, 75, 305, 150);
  rect(295, 230, 305, 325);
  // Hoja abierta y arco.
  rect(305, 149, 385, 151);
  for (let a = 0; a <= 90; a += 0.25) dot(305 + 80 * Math.sin((a * Math.PI) / 180), 150 + 80 * Math.cos((a * Math.PI) / 180));
  // Ruido fino: una cota, un mueble y un texto.
  rect(50, 420, 550, 421);
  for (const [x0, y0, x1, y1] of [
    [100, 100, 220, 101],
    [100, 180, 220, 181],
    [100, 100, 101, 181],
    [219, 100, 220, 181],
  ])
    rect(x0, y0, x1, y1);
  for (let i = 0; i < 6; i++) rect(400 + i * 8, 250, 402 + i * 8, 262);
  return { w: W, h: H, data };
}

export function vectorPlan(): VectorData {
  const segs: number[] = [];
  const line = (x1: number, y1: number, x2: number, y2: number, flags = 0) => segs.push(x1, y1, x2, y2, 0, flags);
  // Caras exteriores e interiores (las interiores se cortan donde llega el tabique).
  line(50, 50, 550, 50);
  line(50, 50, 50, 350);
  line(550, 50, 550, 350);
  line(50, 350, 150, 350);
  line(270, 350, 550, 350);
  line(75, 75, 295, 75);
  line(305, 75, 525, 75);
  line(75, 75, 75, 325);
  line(525, 75, 525, 325);
  line(75, 325, 150, 325);
  line(270, 325, 295, 325);
  line(305, 325, 525, 325);
  // Ventana: jambas y tres líneas.
  line(150, 325, 150, 350);
  line(270, 325, 270, 350);
  for (const y of [325, 337.5, 350]) line(150, y, 270, y);
  // Tabique, jambas, hoja y arco.
  line(295, 75, 295, 150);
  line(305, 75, 305, 150);
  line(295, 230, 295, 325);
  line(305, 230, 305, 325);
  line(295, 150, 305, 150);
  line(295, 230, 305, 230);
  line(305, 150, 385, 150);
  const arc = (a: number) => [305 + 80 * Math.sin((a * Math.PI) / 180), 150 + 80 * Math.cos((a * Math.PI) / 180)];
  for (let a = 0; a < 90; a += 7.5) {
    const [x1, y1] = arc(a);
    const [x2, y2] = arc(a + 7.5);
    line(x1, y1, x2, y2, 1);
  }
  // Ruido: cota y un mueble.
  line(50, 420, 550, 420);
  for (const x of [50, 150, 270, 550]) line(x, 380, x, 425);
  line(110, 140, 230, 140);
  line(110, 200, 230, 200);
  line(110, 140, 110, 200);
  line(230, 140, 230, 200);
  // Baldosas en el baño: muchas líneas paralelas a 30 cm.
  for (let x = 320; x <= 500; x += 30) line(x, 240, x, 320);
  return { format: 1, kind: 'pdf', width: W, height: H, segs };
}


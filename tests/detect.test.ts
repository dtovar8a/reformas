import { describe, expect, it } from 'vitest';
import { assemble } from '../src/import/detect/assemble';
import { applyDetection, detectedAt } from '../src/import/detect/apply';
import { detectRaster, detectVector, imageToWorld, worldToImage, type VectorData } from '../src/import/detect/detect';
import { grayFromRGBA, otsu } from '../src/import/detect/raster';
import { H, rasterPlan, vectorPlan, W } from './fixtures/plans';
import { DEFAULT_DETECT, type Detection } from '../src/import/detect/types';
import { emptyPlan } from '../src/model/plan';
import { detectRooms } from '../src/model/rooms';

/** Fondo de 600 × 400 px a 1 cm/px con la esquina en el origen. */
const place = { cx: 300, cy: 225, cmPerPx: 1, rotation: 0 };

/** Comprueba lo detectado con un margen en cm (más con la imagen reducida). */
function checkPlan(det: Detection, tol = 1.6) {
  const near = (v: number, want: number, what: string) => expect(Math.abs(v - want), `${what}: ${v}`).toBeLessThanOrEqual(tol);
  const ext = det.walls.filter((w) => w.thickness >= 18);
  const tab = det.walls.filter((w) => w.thickness < 18);
  expect(ext).toHaveLength(4);
  expect(tab).toHaveLength(1);
  for (const w of ext) near(w.thickness, 25, 'grosor exterior');
  near(tab[0].thickness, 10, 'grosor del tabique');
  // Las esquinas quedan en los ejes: 62,5 y 537,5 × 62,5 y 337,5.
  const xs = ext.flatMap((w) => [w.a.x, w.b.x]);
  const ys = ext.flatMap((w) => [w.a.y, w.b.y]);
  near(Math.min(...xs), 62.5, 'x mínima');
  near(Math.max(...xs), 537.5, 'x máxima');
  near(Math.min(...ys), 62.5, 'y mínima');
  near(Math.max(...ys), 337.5, 'y máxima');
  const t = tab[0];
  near(t.a.x, 300, 'eje del tabique');
  near(Math.min(t.a.y, t.b.y), 62.5, 'tabique arriba');
  near(Math.max(t.a.y, t.b.y), 337.5, 'tabique abajo');

  expect(det.openings).toHaveLength(2);
  const door = det.openings.find((o) => o.wallId === t.id)!;
  expect(door.kind).toBe('abatible');
  // La puerta va de y = 150 a 230 y las bisagras están arriba.
  const startAtTop = t.a.y < t.b.y;
  const [y0, y1] = startAtTop ? [t.a.y + door.from, t.a.y + door.to] : [t.a.y - door.to, t.a.y - door.from];
  near(y0, 150, 'puerta arriba');
  near(y1, 230, 'puerta abajo');
  expect(door.hinge).toBe(startAtTop ? 'a' : 'b');
  const win = det.openings.find((o) => o.kind === 'ventana')!;
  expect(win).toBeTruthy();
  near(win.to - win.from, 120, 'ancho de la ventana');
}

describe('detección en una imagen', () => {
  it('encuentra los muros, la puerta y la ventana, sin el dibujo fino', () => {
    const g = rasterPlan();
    const { detection, threshold } = detectRaster(g, 1, W, H, place, DEFAULT_DETECT);
    expect(threshold).toBeGreaterThan(0);
    checkPlan(detection);
  });

  it('funciona con la imagen reducida y girada 90°', () => {
    const g = rasterPlan();
    // Reducción a la mitad desde RGBA.
    const rgba = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) rgba.set([g.data[i], g.data[i], g.data[i], 255], i * 4);
    const half = grayFromRGBA(rgba, W, H, 2);
    expect(half.w).toBe(300);
    const rot = { ...place, rotation: 90 };
    const { detection } = detectRaster(half, 2, W, H, rot, DEFAULT_DETECT);
    // Se deshace el giro para comprobarlo con las mismas medidas.
    const toImg = worldToImage(rot, W, H);
    const fix = (p: { x: number; y: number }) => imageToWorld(place, W, H)(toImg(p));
    checkPlan({ ...detection, walls: detection.walls.map((w) => ({ ...w, a: fix(w.a), b: fix(w.b) })) }, 2.6);
  });

  it('el umbral automático separa el dibujo del papel', () => {
    const data = new Uint8Array(1000);
    data.fill(250, 0, 800);
    data.fill(40, 800);
    const t = otsu({ w: 1000, h: 1, data });
    expect(t).toBeGreaterThan(40);
    expect(t).toBeLessThan(250);
  });
});

describe('detección en un dibujo de líneas', () => {
  it('empareja las caras de los muros y reconoce la puerta, la ventana y el rayado', () => {
    checkPlan(detectVector(vectorPlan(), place, DEFAULT_DETECT));
  });

  it('una línea gruesa es un muro por sí sola', () => {
    const v: VectorData = { format: 1, kind: 'pdf', width: W, height: H, segs: [100, 100, 400, 100, 12, 0] };
    const det = detectVector(v, place, DEFAULT_DETECT);
    expect(det.walls).toHaveLength(1);
    expect(det.walls[0].thickness).toBe(12);
  });

  it('sin buscar huecos, los muros se quedan cortados', () => {
    const det = detectVector(vectorPlan(), place, { ...DEFAULT_DETECT, openings: false });
    expect(det.openings).toHaveLength(0);
    expect(det.walls.filter((w) => w.thickness === 10)).toHaveLength(2);
  });
});

describe('paso al plano', () => {
  it('crea muros partidos en las uniones, los huecos y las estancias', () => {
    const det = detectVector(vectorPlan(), place, DEFAULT_DETECT);
    const plan = applyDetection(emptyPlan(), det, new Set(), false);
    expect(Object.keys(plan.walls)).toHaveLength(7);
    const ops = Object.values(plan.openings);
    expect(ops.map((o) => o.kind).sort()).toEqual(['abatible', 'ventana']);
    expect(detectRooms(plan).rooms).toHaveLength(2);
    // La puerta abre hacia la derecha (x > 300) con las bisagras arriba.
    const door = ops.find((o) => o.kind === 'abatible')!;
    const w = plan.walls[door.wallId];
    const a = plan.nodes[w.a];
    const b = plan.nodes[w.b];
    const u = { x: (b.x - a.x) / Math.hypot(b.x - a.x, b.y - a.y), y: (b.y - a.y) / Math.hypot(b.x - a.x, b.y - a.y) };
    const n = { x: -u.y, y: u.x };
    expect(n.x * door.side).toBeGreaterThan(0);
    const hingeY = (door.hinge === 'a' ? a.y + u.y * (door.offset - door.width / 2) : a.y + u.y * (door.offset + door.width / 2));
    expect(hingeY).toBeCloseTo(150, -0.5);
  });

  it('respeta lo excluido y sustituye o añade', () => {
    const det = detectVector(vectorPlan(), place, DEFAULT_DETECT);
    const tab = det.walls.find((w) => w.thickness === 10)!;
    const without = applyDetection(emptyPlan(), det, new Set([tab.id]), false);
    expect(Object.values(without.walls).some((w) => w.thickness === 10)).toBe(false);
    expect(Object.values(without.openings).map((o) => o.kind)).toEqual(['ventana']);
    const twice = applyDetection(without, det, new Set(), true);
    expect(Object.keys(twice.walls)).toHaveLength(7);
    // Clic sobre la puerta y sobre el tabique.
    const door = det.openings.find((o) => o.kind === 'abatible')!;
    expect(detectedAt(det, { x: 300, y: 190 }, 2)).toBe(door.id);
    expect(detectedAt(det, { x: 301, y: 100 }, 2)).toBe(tab.id);
    expect(detectedAt(det, { x: 200, y: 200 }, 2)).toBeNull();
  });

  it('los trozos alineados con un hueco sin nada se juntan como paso', () => {
    const det = assemble(
      [
        { a: { x: 0, y: 0 }, b: { x: 200, y: 0 }, t: 10 },
        { a: { x: 290, y: 0.5 }, b: { x: 500, y: 0.5 }, t: 10 },
      ],
      () => false,
      { openings: true },
    );
    expect(det.walls).toHaveLength(1);
    expect(det.openings[0].kind).toBe('paso');
  });
});

describe('puerta doble', () => {
  it('dos arcos de medio ancho, uno en cada jamba, son una puerta doble', async () => {
    const { classifyGap } = await import('../src/import/detect/assemble');
    const { vectorInk } = await import('../src/import/detect/vector');
    // Muro horizontal en y = 0 de 25 cm; hueco de 100 a 240 (140 cm); hojas de 70 abiertas hacia y +.
    const segs: { a: { x: number; y: number }; b: { x: number; y: number }; w: number; curve: boolean }[] = [];
    for (const [hx, dir] of [[100, 1], [240, -1]] as const) {
      segs.push({ a: { x: hx, y: 12.5 }, b: { x: hx, y: 82.5 }, w: 0, curve: false });
      let prev = { x: hx + dir * 70, y: 12.5 };
      for (let i = 1; i <= 16; i++) {
        const a = (Math.PI / 2) * (i / 16);
        const q = { x: hx + dir * 70 * Math.cos(a), y: 12.5 + 70 * Math.sin(a) };
        segs.push({ a: prev, b: q, w: 0, curve: true });
        prev = q;
      }
    }
    const ink = vectorInk(segs, 1.5);
    const g = classifyGap(ink, { u: { x: 1, y: 0 }, n: { x: 0, y: 1 }, rho: 0 }, 100, 240, 25, 1);
    expect(g).toMatchObject({ kind: 'doble', side: 1 });
  });
});

import { describe, expect, it } from 'vitest';
import { detectVector } from '../src/import/detect/detect';
import { DEFAULT_DETECT } from '../src/import/detect/types';
import { applyDetection } from '../src/import/detect/apply';
import { emptyPlan } from '../src/model/plan';
import { detectRooms } from '../src/model/rooms';
import { defaultLayers, dxfImage, guessUnits, NOISE_LAYER, parseDxf } from '../src/import/dxf';
import { H, vectorPlan } from './fixtures/plans';

/** DXF de texto a partir de entidades ya escritas como pares código / valor. */
function dxf(opts: { units?: number; layers?: string[]; blocks?: string[]; entities: string[] }): string {
  const out: (string | number)[] = [];
  if (opts.units !== undefined) out.push(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, opts.units, 0, 'ENDSEC');
  out.push(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER');
  for (const l of opts.layers ?? []) out.push(0, 'LAYER', 2, l, 70, 0, 62, 7);
  out.push(0, 'ENDTAB', 0, 'ENDSEC');
  out.push(0, 'SECTION', 2, 'BLOCKS', ...(opts.blocks ?? []), 0, 'ENDSEC');
  out.push(0, 'SECTION', 2, 'ENTITIES', ...opts.entities, 0, 'ENDSEC', 0, 'EOF');
  return out.join('\n');
}
const line = (layer: string, x1: number, y1: number, x2: number, y2: number) => ['0', 'LINE', '8', layer, '10', x1, '20', y1, '11', x2, '21', y2].join('\n');

/** El plano de prueba en milímetros, con y hacia arriba, repartido en capas. */
function planDxf(units = true, extra: string[] = []): string {
  const v = vectorPlan();
  const ents: string[] = [];
  const mm = (x: number, y: number) => [x * 10, (H - y) * 10];
  for (let i = 0; i < v.segs.length; i += 6) {
    const [x1, y1, x2, y2, , flags] = v.segs.slice(i, i + 6);
    if (flags & 1) continue; // el arco va en el bloque de la puerta
    const horizontalWindow = y1 === y2 && y1 > 330 && y1 < 345 && x1 === 150;
    const layer = (y1 === 337.5 && y2 === 337.5) || horizontalWindow ? 'VENTANAS' : y1 >= 380 ? 'COTAS' : x1 === 305 && y1 === 150 && x2 === 385 ? 'PUERTAS' : 'MUROS';
    if (layer === 'PUERTAS') continue; // la hoja también va en el bloque
    const [a, b] = mm(x1, y1);
    const [c, d] = mm(x2, y2);
    ents.push(line(x1 >= 320 && x1 <= 500 && y1 === 240 ? 'SOLADO' : layer, a, b, c, d));
  }
  // Puerta: bloque abierto hacia +y, insertado girado 270° con las bisagras en (305, 150).
  const [hx, hy] = mm(305, 150);
  ents.push(['0', 'INSERT', '8', 'PUERTAS', '2', 'P80', '10', hx, '20', hy, '50', 270].join('\n'));
  // Un objeto perdido muy lejos: no debe encoger el plano.
  ents.push(line('0', 500000, 500000, 500100, 500000));
  const block = ['0', 'BLOCK', '8', '0', '2', 'P80', '10', 0, '20', 0, '0', 'ARC', '8', '0', '10', 0, '20', 0, '40', 800, '50', 0, '51', 90, '0', 'LINE', '8', '0', '10', 0, '20', 0, '11', 0, '21', 800, '0', 'ENDBLK'].join('\n');
  return dxf({ units: units ? 4 : undefined, layers: ['MUROS', 'VENTANAS', 'PUERTAS', 'COTAS', 'SOLADO', 'PILARES'], blocks: [block], entities: [...ents, ...extra] });
}

describe('DXF', () => {
  it('lee capas, unidades, bloques girados y descarta lo perdido', () => {
    const d = parseDxf(planDxf());
    expect(d.units).toBe('mm');
    const names = d.layers.map((l) => l.name);
    expect(names).toEqual(expect.arrayContaining(['MUROS', 'VENTANAS', 'PUERTAS', 'COTAS', 'SOLADO']));
    expect(NOISE_LAYER.test('COTAS')).toBe(true);
    expect(NOISE_LAYER.test('MUROS')).toBe(false);
    // Se ven todas menos las cotas; muros, solo la capa que se llama así.
    const def = defaultLayers(d);
    const named = (set: Set<number>) => [...set].map((i) => d.layers[i].name).sort();
    expect(named(def.visible)).not.toContain('COTAS');
    expect(named(def.visible)).toEqual(expect.arrayContaining(['MUROS', 'VENTANAS', 'PUERTAS']));
    expect(named(def.walls)).toEqual(['MUROS']);
    // Sin cabecera, las unidades salen del tamaño (6 m en milímetros).
    expect(guessUnits(parseDxf(planDxf(false)))).toBe('mm');

    const all = new Set(d.layers.map((_, i) => i));
    const img = dxfImage(d, all, 'mm')!;
    expect(img.cmPerPx).toBeCloseTo(0.5, 6);
    // 500 cm de ancho a 2 px/cm, más el margen (la línea perdida no cuenta).
    expect(img.vector.width).toBe(1000 + 40);
    // La hoja de la puerta, girada con el bloque, va de las bisagras hacia la derecha (+x).
    const pu = d.layers.findIndex((l) => l.name === 'PUERTAS');
    const leaf: number[] = [];
    for (let k = 0; k < d.segLayer.length; k++) if (d.segLayer[k] === pu && d.segFlags[k] === 0) leaf.push(...d.segs.slice(k * 4, k * 4 + 4));
    expect(leaf[0]).toBeCloseTo(3050, 6);
    expect(leaf[2]).toBeCloseTo(3850, 6);
    expect(leaf[3]).toBeCloseTo(3000, 6);
  });

  it('del DXF se detectan los muros, la puerta del bloque y la ventana', () => {
    const d = parseDxf(planDxf());
    const layers = new Set(d.layers.map((l, i) => (NOISE_LAYER.test(l.name) ? -1 : i)).filter((i) => i >= 0));
    const img = dxfImage(d, layers, 'mm')!;
    const W = img.vector.width;
    const Hh = img.vector.height;
    // Fondo colocado para que la cara exterior izquierda y de arriba quede en 50 cm, como en el
    // plano de prueba (la imagen empieza 10 cm antes, por el margen).
    const det = detectVector(img.vector, { cx: (W * 0.5) / 2 + 40, cy: (Hh * 0.5) / 2 + 40, cmPerPx: 0.5, rotation: 0 }, DEFAULT_DETECT);
    expect(det.walls.filter((w) => w.thickness === 25)).toHaveLength(4);
    const tab = det.walls.filter((w) => w.thickness === 10);
    expect(tab).toHaveLength(1);
    expect(tab[0].a.x).toBeCloseTo(300, 0);
    expect(det.openings.map((o) => o.kind).sort()).toEqual(['abatible', 'ventana']);
  });

  it('la capa de pilares da pilares (cuadrados y redondos), no muros', () => {
    const mm = (x: number, y: number) => [x * 10, (H - y) * 10];
    // Pilar de 30 × 30 cm con su centro en (120, 120) y uno redondo de Ø30 en (400, 300), en cm del plano.
    const corners = [mm(105, 105), mm(135, 105), mm(135, 135), mm(105, 135)];
    const square = ['0', 'LWPOLYLINE', '8', 'PILARES', '90', 4, '70', 1, ...corners.flatMap(([x, y]) => ['10', x, '20', y])].join('\n');
    const [cx, cy] = mm(400, 300);
    const circle = ['0', 'CIRCLE', '8', 'PILARES', '10', cx, '20', cy, '40', 150].join('\n');
    const d = parseDxf(planDxf(true, [square, circle]));
    const layers = new Set(d.layers.map((l, i) => (NOISE_LAYER.test(l.name) ? -1 : i)).filter((i) => i >= 0));
    const img = dxfImage(d, layers, 'mm')!;
    const W = img.vector.width;
    const Hh = img.vector.height;
    const det = detectVector(img.vector, { cx: (W * 0.5) / 2 + 40, cy: (Hh * 0.5) / 2 + 40, cmPerPx: 0.5, rotation: 0 }, DEFAULT_DETECT);
    // Los muros, como sin pilares.
    expect(det.walls.filter((w) => w.thickness === 25)).toHaveLength(4);
    expect(det.walls.filter((w) => w.thickness === 10)).toHaveLength(1);
    const pillars = [...(det.pillars ?? [])].sort((a, b) => a.x - b.x);
    expect(pillars).toHaveLength(2);
    expect(pillars[0]).toMatchObject({ round: false });
    expect(pillars[0].x).toBeCloseTo(120, 0);
    expect(pillars[0].y).toBeCloseTo(120, 0);
    expect(pillars[0].width).toBeCloseTo(30, 0);
    expect(pillars[0].depth).toBeCloseTo(30, 0);
    expect(pillars[1]).toMatchObject({ round: true });
    expect(pillars[1].x).toBeCloseTo(400, 0);
    expect(pillars[1].width).toBeCloseTo(30, 0);
    // Al pasarlo al plano son pilares y restan su huella de la superficie útil.
    const plan = applyDetection(emptyPlan(), det, new Set(), true);
    expect(Object.values(plan.structure).map((e) => e.kind).sort()).toEqual(['pilar', 'pilar-redondo']);
    const without = applyDetection(emptyPlan(), det, new Set(pillars.map((p) => p.id)), true);
    expect(Object.keys(without.structure)).toHaveLength(0);
    const area = (p: typeof plan) => detectRooms(p).rooms.reduce((sum, r) => sum + r.area, 0);
    expect(area(without) - area(plan)).toBeCloseTo(0.09 + (Math.PI * 225) / 10000, 2);
  });

  it('polilíneas con arcos (abultamiento) y bloques en matriz', () => {
    const poly = ['0', 'LWPOLYLINE', '8', 'A', '90', 2, '70', 0, '10', 0, '20', 0, '42', 1, '10', 200, '20', 0].join('\n');
    const block = ['0', 'BLOCK', '2', 'B', '10', 0, '20', 0, '0', 'LINE', '8', '0', '10', 0, '20', 0, '11', 10, '21', 0, '0', 'ENDBLK'].join('\n');
    const grid = ['0', 'INSERT', '8', 'R', '2', 'B', '10', 0, '20', 0, '70', 3, '71', 2, '44', 100, '45', 50].join('\n');
    const d = parseDxf(dxf({ blocks: [block], entities: [poly, grid] }));
    // Semicírculo de (0,0) a (200,0) en sentido contrario a las agujas: pasa por (100,-100).
    const a = d.layers.findIndex((l) => l.name === 'A');
    let minY = Infinity;
    for (let k = 0; k < d.segLayer.length; k++) if (d.segLayer[k] === a) minY = Math.min(minY, d.segs[k * 4 + 1], d.segs[k * 4 + 3]);
    expect(minY).toBeCloseTo(-100, 0);
    // 3 × 2 copias del bloque, en la capa del INSERT.
    expect(d.layers.find((l) => l.name === 'R')!.count).toBe(6);
  });

  it('rechaza los DXF binarios con un aviso claro', async () => {
    const { decodeDxf } = await import('../src/import/dxf');
    const bin = new TextEncoder().encode('AutoCAD Binary DXF\r\n\x1a\x00...').buffer;
    expect(() => decodeDxf(bin as ArrayBuffer)).toThrow(/binario/);
  });
});

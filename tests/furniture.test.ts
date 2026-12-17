import { describe, expect, it } from 'vitest';
import { CATALOG, catalogItem } from '../src/furniture/catalog';
import { addFurniture, duplicateFurniture, furnitureAt, rotateFurniture, snapFurniture, updateFurniture } from '../src/model/furniture';
import { addWall, deleteItems, emptyPlan, sanitizePlan, scalePlan, type Target, type WallProps } from '../src/model/plan';

const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

/** Recinto de 400 × 300 a ejes; las caras interiores van de 5 a 395 y de 5 a 295. */
function room() {
  let p = emptyPlan();
  const pts = [free(0, 0), free(400, 0), free(400, 300), free(0, 300), free(0, 0)];
  for (let i = 0; i < 4; i++) p = addWall(p, pts[i], pts[i + 1], T).plan;
  return p;
}

const bed = { width: 150, depth: 200, rotation: 0 };

describe('snapFurniture', () => {
  it('pega la trasera a la pared y deja el frente mirando hacia dentro', () => {
    const s = snapFurniture(room(), { ...bed, x: 200, y: 110 }, { tol: 20 });
    expect(s).toMatchObject({ x: 200, y: 105, rotation: 0 });
    expect(s.wall).not.toBeNull();
  });

  it('en la pared de enfrente lo gira 180°', () => {
    const s = snapFurniture(room(), { ...bed, x: 200, y: 300 - 108 }, { tol: 20, backToWall: true });
    expect(s).toMatchObject({ x: 200, y: 195, rotation: 180 });
  });

  it('lo encaja en la esquina', () => {
    const s = snapFurniture(room(), { ...bed, x: 84, y: 108 }, { tol: 20 });
    expect(s).toMatchObject({ x: 80, y: 105, rotation: 0 });
  });

  it('respeta el costado contra la pared si ya estaba girado así', () => {
    const s = snapFurniture(room(), { ...bed, rotation: 92, x: 200, y: 82 }, { tol: 20 });
    expect(s).toMatchObject({ y: 80, rotation: 90 });
  });

  it('pone un mueble junto a otro contra la misma pared', () => {
    const [p] = addFurniture(room(), { type: 'mueble-bajo', x: 35, y: 35, width: 60, depth: 60, height: 90 });
    const s = snapFurniture(p, { x: 97, y: 38, width: 60, depth: 60, rotation: 0 }, { tol: 20 });
    expect(s).toMatchObject({ x: 95, y: 35 });
  });

  it('lejos de las paredes no hace nada', () => {
    const s = snapFurniture(room(), { ...bed, x: 200.4, y: 150 }, { tol: 20 });
    expect(s).toEqual({ x: 200, y: 150, rotation: 0, wall: null });
  });
});

describe('operaciones con muebles', () => {
  it('acierta con el ratón en un mueble girado', () => {
    const [p] = addFurniture(emptyPlan(), { type: 'caja', x: 200, y: 150, width: 100, depth: 50, height: 80, rotation: 90 });
    expect(furnitureAt(p, { x: 200, y: 190 })).not.toBeNull();
    expect(furnitureAt(p, { x: 240, y: 150 })).toBeNull();
  });

  it('elige el más pequeño si hay varios uno sobre otro', () => {
    let [p] = addFurniture(emptyPlan(), { type: 'alfombra', x: 0, y: 0, width: 200, depth: 140, height: 1 });
    let small: string;
    [p, small] = addFurniture(p, { type: 'mesa-centro', x: 0, y: 0, width: 110, depth: 60, height: 40 });
    expect(furnitureAt(p, { x: 0, y: 0 })?.id).toBe(small);
  });

  it('gira, cambia medidas, duplica y borra', () => {
    let [p, id] = addFurniture(emptyPlan(), { type: 'sofa-3', x: 0, y: 0, width: 210, depth: 90, height: 80 });
    p = rotateFurniture(p, [id], -90);
    expect(p.furniture[id].rotation).toBe(270);
    p = updateFurniture(p, [id], { width: 230 });
    expect(p.furniture[id].width).toBe(230);
    let copies: string[];
    [p, copies] = duplicateFurniture(p, [id], { x: 20, y: 20 });
    expect(p.furniture[copies[0]]).toMatchObject({ x: 20, y: 20, width: 230, rotation: 270 });
    p = deleteItems(p, { furniture: [id] });
    expect(Object.keys(p.furniture)).toEqual(copies);
  });

  it('al fijar la escala se mueven pero no cambian de tamaño', () => {
    const [p, id] = addFurniture(emptyPlan(), { type: 'cama-150', x: 100, y: 100, width: 150, depth: 200, height: 105 });
    const q = scalePlan(p, { x: 0, y: 0 }, 2);
    expect(q.furniture[id]).toMatchObject({ x: 200, y: 200, width: 150, depth: 200 });
  });

  it('se guardan y se leen con el plano; un plano antiguo sin muebles se abre bien', () => {
    const [p, id] = addFurniture(emptyPlan(), { type: 'silla', x: 1, y: 2, width: 45, depth: 50, height: 85, mirror: true });
    const back = sanitizePlan(JSON.parse(JSON.stringify(p)));
    expect(back.furniture[id]).toEqual(p.furniture[id]);
    const old = sanitizePlan({ nodes: {}, walls: {}, openings: {}, rooms: {} });
    expect(old.furniture).toEqual({});
  });
});

describe('catálogo', () => {
  it('cada mueble tiene símbolo y volumen con números válidos', () => {
    const ids = new Set<string>();
    for (const item of CATALOG) {
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      const prims = item.plan(item.w, item.d);
      const parts = item.body(item.w, item.d, item.h);
      expect(prims.length).toBeGreaterThan(0);
      expect(parts.length).toBeGreaterThan(0);
      const nums = [...prims, ...parts].flatMap((x) => Object.values(x).filter((v) => typeof v === 'number'));
      expect(nums.every(Number.isFinite)).toBe(true);
    }
  });

  it('un tipo desconocido se dibuja como mueble a medida', () => {
    expect(catalogItem('no-existe').id).toBe('caja');
  });
});

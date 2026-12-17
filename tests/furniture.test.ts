import { describe, expect, it } from 'vitest';
import { CATALOG, catalogItem, planOrder } from '../src/furniture/catalog';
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

  it('centra en el muro las chimeneas de doble cara, también en las separaciones', () => {
    // Tabique suelto en x = 200, de y = 50 a 250.
    let p = addWall(room(), free(200, 50), free(200, 250), T).plan;
    const fire = { width: 120, depth: 60, rotation: 0 };
    const right = snapFurniture(p, { ...fire, x: 215, y: 150 }, { tol: 20, backToWall: true, center: true });
    const left = snapFurniture(p, { ...fire, x: 185, y: 150 }, { tol: 20, backToWall: true, center: true });
    expect(right).toMatchObject({ x: 200, y: 150 });
    expect(left).toMatchObject({ x: 200, y: 150 });
    // A lo largo del muro, de cara al lado del cursor.
    expect(right.rotation % 180).toBe(90);
    expect(Math.abs(right.rotation - left.rotation)).toBe(180);
    // Arrastrándolo de costado, se queda a lo largo del muro.
    expect(snapFurniture(p, { ...fire, x: 215, y: 150, rotation: 0 }, { tol: 20, center: true }).rotation % 180).toBe(90);
    // En una separación (sin grosor) también se centra; un mueble normal no se pega a ella.
    const sep = Object.values(p.walls).find((w) => w.thickness === 10 && p.nodes[w.a].x === 200 && p.nodes[w.b].x === 200)!;
    p = { ...p, walls: { ...p.walls, [sep.id]: { ...sep, kind: 'separacion', thickness: 0 } } };
    expect(snapFurniture(p, { ...fire, x: 215, y: 150 }, { tol: 20, backToWall: true, center: true })).toMatchObject({ x: 200, y: 150, wall: sep.id });
    expect(snapFurniture(p, { ...fire, x: 215, y: 150 }, { tol: 20, backToWall: true }).wall).toBeNull();
  });

  it('dice a qué lado queda la esquina, para reflejar los muebles de rincón', () => {
    const corner = { width: 90, depth: 90, rotation: 0 };
    // Pared de arriba (y = 5): esquina izquierda en x = 5, derecha en x = 395.
    expect(snapFurniture(room(), { ...corner, x: 52, y: 52 }, { tol: 20, backToWall: true })).toMatchObject({ x: 50, y: 50, rotation: 0, corner: 'left' });
    expect(snapFurniture(room(), { ...corner, x: 348, y: 52 }, { tol: 20, backToWall: true })).toMatchObject({ x: 350, y: 50, rotation: 0, corner: 'right' });
    // Pared de abajo, girado 180°: su derecha mira hacia x pequeñas.
    expect(snapFurniture(room(), { ...corner, x: 52, y: 248 }, { tol: 20, backToWall: true })).toMatchObject({ x: 50, y: 250, rotation: 180, corner: 'right' });
    // En medio de la pared no hay esquina.
    expect(snapFurniture(room(), { ...corner, x: 200, y: 52 }, { tol: 20, backToWall: true }).corner).toBeUndefined();
    // Los muebles de esquina de cocina son de rincón y dibujan una L.
    for (const id of ['esquina-baja', 'esquina-alta']) {
      const item = catalogItem(id);
      expect(item.id).toBe(id);
      expect(item.corner).toBe(true);
      expect(item.plan(item.w, item.d)[0].k).toBe('poly');
      expect(item.body(item.w, item.d, item.h)).toHaveLength(2);
    }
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

  it('trae muebles de despensa en la cocina', () => {
    const pantry = CATALOG.filter((i) => /despensa/i.test(i.name));
    expect(pantry.map((i) => i.id)).toEqual(['columna-despensa', 'despensa-extraible', 'estanteria-despensa', 'esquina-despensa']);
    expect(pantry.every((i) => i.cat === 'cocina')).toBe(true);
    // La columna lleva un tirador, o dos desde 80 cm de ancho.
    const col = catalogItem('columna-despensa');
    expect(col.body(60, 60, 220).filter((p) => p.m === 'dark')).toHaveLength(1);
    expect(col.body(90, 60, 220).filter((p) => p.m === 'dark')).toHaveLength(2);
    // La estantería en esquina es de rincón: baldas en L que no se salen de los brazos de 40 cm.
    const ell = catalogItem('esquina-despensa');
    expect(ell.corner).toBe(true);
    const parts = ell.body(120, 120, 200);
    expect(parts.length).toBeGreaterThan(10);
    for (const p of parts) {
      if (p.k !== 'box') throw new Error('se esperaban cajas');
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x + p.w).toBeLessThanOrEqual(120);
      expect(p.y + p.d).toBeLessThanOrEqual(120);
      // Nada en el hueco de la L (x e y más allá de 40 a la vez).
      expect(p.x >= 40 && p.y >= 40).toBe(false);
      expect(p.z0 + p.h).toBeLessThanOrEqual(200);
    }
  });

  it('trae chimeneas en el salón, dos de ellas de doble cara', () => {
    const fires = CATALOG.filter((i) => /chimenea|estufa/i.test(i.name));
    expect(fires.map((i) => i.id)).toEqual(['chimenea-obra', 'chimenea-empotrada', 'chimenea-doble', 'bioetanol-doble', 'estufa-lena', 'chimenea-suspendida']);
    expect(fires.every((i) => i.cat === 'salon')).toBe(true);
    expect(fires.filter((i) => i.through).map((i) => i.id)).toEqual(['chimenea-doble', 'bioetanol-doble']);
    // Las de doble cara tienen el hogar de cristal de cara a cara, y ninguna pasa del alto.
    for (const i of fires) {
      const parts = i.body(i.w, i.d, i.h);
      for (const p of parts) expect(p.z0 + p.h).toBeLessThanOrEqual(i.h + 1e-9);
      if (i.through) expect(parts.some((p) => p.k === 'box' && p.m === 'glass' && p.y === 0 && p.d === i.d)).toBe(true);
    }
  });

  it('trae lavabo de doble seno en el baño', () => {
    const item = catalogItem('lavabo-doble');
    expect(item.id).toBe('lavabo-doble');
    expect(item.cat).toBe('bano');
    expect(item.plan(item.w, item.d).filter((p) => p.k === 'ellipse' && p.rx > 5)).toHaveLength(2);
    expect(item.body(item.w, item.d, item.h).filter((p) => p.k === 'cyl')).toHaveLength(2);
  });

  it('dibuja primero lo más bajo: el asiento de la silla queda bajo el tablero de la mesa', () => {
    const at = (type: string, elevation = 0) => {
      const i = catalogItem(type);
      return { type, width: i.w, depth: i.d, height: i.h, elevation };
    };
    const list = [at('mueble-alto', 150), at('silla'), at('isla'), at('mesa-comedor'), at('taburete'), at('alfombra'), at('silla-oficina'), at('escritorio'), at('archivador')];
    expect(planOrder(list).map((f) => f.type)).toEqual(['alfombra', 'silla', 'silla-oficina', 'taburete', 'archivador', 'mesa-comedor', 'escritorio', 'isla', 'mueble-alto']);
    // (La mesa y el escritorio miden lo mismo de alto: el más grande, debajo.)
    // La silla es más alta que la mesa por el respaldo, pero lo que se mete debajo es el asiento.
    expect(catalogItem('silla').h).toBeGreaterThan(catalogItem('mesa-comedor').h);
    // Una silla baja (40 cm) no pasa de su alto.
    expect(planOrder([{ ...at('mesa-centro'), height: 43 }, { ...at('silla'), height: 40 }]).map((f) => f.type)).toEqual(['silla', 'mesa-centro']);
  });

  it('un tipo desconocido se dibuja como mueble a medida', () => {
    expect(catalogItem('no-existe').id).toBe('caja');
  });
});

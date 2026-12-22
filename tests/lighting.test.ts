import { describe, expect, it } from 'vitest';
import { CATALOG, catalogItem, freeElevation, snapPlaced } from '../src/furniture/catalog';
import { addFurniture, updateFurniture } from '../src/model/furniture';
import { addWall, emptyPlan, sanitizePlan, upsertRoomTag, type Target, type WallProps } from '../src/model/plan';
import { ceilingAt, detectRooms } from '../src/model/rooms';
import { measurements } from '../src/model/budget';
import { buildModel } from '../src/three/model3d';
import type { Plan, RoomFinish } from '../src/model/types';

const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

/** Recinto de 400 × 300 a ejes; las caras interiores van de 5 a 395 y de 5 a 295. */
function room(finish?: RoomFinish): Plan {
  let p = emptyPlan();
  const pts = [free(0, 0), free(400, 0), free(400, 300), free(0, 300), free(0, 0)];
  for (let i = 0; i < 4; i++) p = addWall(p, pts[i], pts[i + 1], T).plan;
  if (finish) [p] = upsertRoomTag(p, { x: 200, y: 150, name: 'Salón', use: 'dia', finish });
  return p;
}

const place = (p: Plan, type: string, x: number, y: number) => {
  const i = catalogItem(type);
  const f = { type, x, y, rotation: 0, width: i.w, depth: i.d, height: i.h, elevation: i.z0 ?? 0 };
  const sn = snapPlaced(p, f, { tol: 20, backToWall: true });
  return addFurniture(p, { ...f, ...sn });
};

describe('techo', () => {
  it('cada estancia puede tener su color de techo: se guarda, se ve en 3D desde dentro y se mide como pintura', () => {
    const p = room({ ceilingColor: '#cbd6df' });
    expect(detectRooms(p).rooms[0].finish?.ceilingColor).toBe('#cbd6df');
    expect(buildModel(p, { cut: null }).floors[0].ceilingColor).toBe('#cbd6df');
    // Sin acabados, el techo de siempre.
    expect(buildModel(p, { cut: null, finishes: false }).floors[0].ceilingColor).toBeUndefined();
    // Se guarda y se lee con el plano; un color que no lo es, no.
    const back = sanitizePlan(JSON.parse(JSON.stringify(p)));
    expect(Object.values(back.rooms)[0].finish?.ceilingColor).toBe('#cbd6df');
    const bad = JSON.parse(JSON.stringify(p));
    Object.values(bad.rooms as Plan['rooms'])[0].finish!.ceilingColor = 'azul';
    expect(Object.values(sanitizePlan(bad).rooms)[0].finish).toBeUndefined();
    // Pintar el techo cuenta en «Pintura plástica en techos».
    const line = measurements(p, null).find((l) => l.key === 'pintura-techos');
    expect(line?.qty).toBeCloseTo(detectRooms(p).rooms[0].area, 2);
  });

  it('la altura del techo es la del falso techo de la estancia, si lo tiene', () => {
    expect(ceilingAt(room(), { x: 200, y: 150 })).toBe(260);
    expect(ceilingAt(room({ ceiling: 240 }), { x: 200, y: 150 })).toBe(240);
    // Fuera de las estancias, la de los muros.
    expect(ceilingAt(room({ ceiling: 240 }), { x: 900, y: 900 })).toBe(260);
  });
});

describe('iluminación', () => {
  const lights = CATALOG.filter((i) => i.cat === 'luz');

  it('trae ojos de buey de varios tamaños y lámparas de muchos tipos, todas encendidas', () => {
    const down = lights.filter((i) => i.id.startsWith('ojo-buey'));
    expect(down.map((i) => i.name)).toEqual(['Ojo de buey redondo', 'Ojo de buey cuadrado', 'Ojo de buey orientable', 'Ojo de buey cardán (doble o triple)']);
    for (const i of down) {
      expect(i.ceiling, i.id).toBe(true);
      expect(i.sizes!.length, i.id).toBeGreaterThanOrEqual(2);
      // Enrasados: apenas asoman del techo.
      expect(i.h, i.id).toBeLessThanOrEqual(2);
      expect(i.info!(i.w, i.d, i.h), i.id).toMatch(/Agujero/);
    }
    expect(catalogItem('ojo-buey').sizes!.map((s) => s.label)).toEqual(['Ø 7', 'Ø 9', 'Ø 12', 'Ø 15', 'Ø 20']);
    expect(catalogItem('ojo-buey').info!(9, 9, 1)).toContain('unos 8 cm');
    const lamps = lights.filter((i) => !i.id.startsWith('ojo-buey'));
    expect(lamps.length).toBeGreaterThanOrEqual(15);
    // De techo, de pared, de pie y de mesa.
    expect(lamps.filter((i) => i.ceiling).length).toBeGreaterThanOrEqual(8);
    expect(lamps.filter((i) => i.id.startsWith('aplique')).every((i) => !i.ceiling && (i.z0 ?? 0) >= 100)).toBe(true);
    expect(lamps.filter((i) => i.id.startsWith('lampara-pie')).every((i) => !i.z0)).toBe(true);
    // Todas llevan algo encendido.
    for (const i of lights) expect(i.body(i.w, i.d, i.h).some((p) => p.m === 'light'), i.id).toBe(true);
    // El cardán, con un foco por cada cuadro: dos o tres.
    const focos = (w: number) => catalogItem('ojo-buey-cardan').body(w, 9, 1.5).filter((p) => p.m === 'light').length;
    expect([focos(18), focos(27)]).toEqual([2, 3]);
  });

  it('lo del techo se pone donde se suelta, pegado al techo y alineado con las otras luces', () => {
    let p = room();
    let a: string;
    [p, a] = place(p, 'ojo-buey', 120, 100);
    // Lejos de la pared se queda donde se suelta, sin imán; a 260 − 1 cm.
    expect(p.furniture[a]).toMatchObject({ x: 120, y: 100, elevation: 259 });
    // Otro a 6 cm en y de la fila: se alinea con el primero.
    let b: string;
    [p, b] = place(p, 'ojo-buey', 220, 106);
    expect(p.furniture[b]).toMatchObject({ x: 220, y: 100, elevation: 259 });
    // Cerca de la pared no se pega a ella.
    let c: string;
    [p, c] = place(p, 'ojo-buey', 30, 200);
    expect(p.furniture[c]).toMatchObject({ x: 30, y: 200 });
    // Una lámpara colgante, con el alto que cuelga desde el techo.
    let d: string;
    [p, d] = place(p, 'lampara-techo-globo', 300, 220);
    expect(p.furniture[d].elevation).toBe(260 - 80);
    // Con Mayús, también pegado al techo.
    expect(freeElevation(p, { type: 'ojo-buey', height: 1, elevation: 0 }, { x: 50, y: 50 })).toBe(259);
  });

  it('con falso techo, las luces bajan con él en 3D aunque se pusieran antes', () => {
    let p = room();
    let id: string;
    [p, id] = place(p, 'ojo-buey', 200, 150);
    const z = (plan: Plan) => Math.max(...buildModel(plan, { cut: null }).furniture.filter((q) => q.furnitureId === id).map((q) => q.shape === 'box' ? q.box.z1 : q.z1));
    expect(z(p)).toBeCloseTo(260, 5);
    const [lowered] = upsertRoomTag(p, { x: 200, y: 150, name: 'Salón', use: 'dia', finish: { ceiling: 235 } });
    expect(z(lowered)).toBeCloseTo(235, 5);
    // Una lámpara que cuelga más: sigue colgando desde el techo.
    const longer = updateFurniture(lowered, [id], { height: 30 });
    expect(z(longer)).toBeCloseTo(235, 5);
  });

  it('el presupuesto cuenta los ojos de buey y las lámparas que se instalan (las de pie y de mesa, no)', () => {
    let p = room();
    for (const [type, x] of [['ojo-buey', 60], ['ojo-buey-cuadrado', 160], ['ojo-buey-cardan', 260], ['lampara-techo-arana', 200], ['aplique-pared', 100], ['foco-superficie', 330], ['lampara-pie', 300], ['lampara-mesa', 340]] as const) [p] = place(p, type, x, 150);
    const qty = (key: string) => measurements(p, null).find((l) => l.key === key)?.qty;
    expect(qty('ojos-de-buey')).toBe(3);
    expect(qty('montaje-lamparas')).toBe(3);
  });
});

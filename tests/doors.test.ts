import { describe, expect, it } from 'vitest';
import { measurements } from '../src/model/budget';
import { cleanDoorLook, DOOR_DEFAULT, doorAngle, doorClosed, doorLook, DOOR_STYLES } from '../src/model/doors';
import { addOpening, addWall, emptyPlan, sanitizePlan, setGeneral, updateOpening, upsertRoomTag, type Target, type WallProps } from '../src/model/plan';
import { detectRooms, withGeneral } from '../src/model/rooms';
import type { DoorHandle, DoorStyle, Plan } from '../src/model/types';
import { NO_INPUT, stepWalk, walkBlocks, type WalkState } from '../src/model/walk';
import { LEAF } from '../src/three/doors3d';
import { buildModel, type Leaf } from '../src/three/model3d';

const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

/** Recinto de 400 × 300; wallIds: arriba (y = 0, normal hacia y +), derecha, abajo, izquierda. */
function room() {
  let plan = emptyPlan();
  const wallIds: string[] = [];
  const pts = [free(0, 0), free(400, 0), free(400, 300), free(0, 300), free(0, 0)];
  for (let i = 0; i < 4; i++) {
    const r = addWall(plan, pts[i], pts[i + 1], T);
    plan = r.plan;
    wallIds.push(...r.wallIds);
  }
  return { plan, wallIds };
}

/** Puerta abatible de 80 en el muro de arriba, de x = 60 a 140, que abre hacia dentro (y +). */
function withDoor() {
  const r = room();
  const [plan, id] = addOpening(r.plan, { wallId: r.wallIds[0], kind: 'abatible', offset: 100, width: 80, side: 1 });
  return { plan, id, wallIds: r.wallIds };
}

const leafOf = (p: Plan, finishes = true) => buildModel(p, { cut: null, finishes }).leaves.filter((l) => !l.trim);
const slab = (ls: Leaf[]) => ls.find((l) => l.thickness === LEAF && !l.detail && !l.glass)!;

describe('aspecto de las puertas', () => {
  it('cada puerta toma lo suyo, luego lo de General y luego lo de serie', () => {
    let { plan: p, id } = withDoor();
    expect(doorLook(p, p.openings[id])).toEqual(DOOR_DEFAULT);
    p = setGeneral(p, { door: { style: 'rayas-v', color: '#2a2c2f', handleFinish: 'negro' } });
    expect(doorLook(p, p.openings[id])).toEqual({ style: 'rayas-v', color: '#2a2c2f', handle: 'manilla', handleFinish: 'negro' });
    p = updateOpening(p, id, { look: { color: '#c39a6b', handle: 'pomo' } });
    expect(doorLook(p, p.openings[id])).toEqual({ style: 'rayas-v', color: '#c39a6b', handle: 'pomo', handleFinish: 'negro' });
  });

  it('la doble exterior no toma lo de General; las correderas llevan uñero en vez de manilla o pomo', () => {
    const r = room();
    let [p, ext] = addOpening(r.plan, { wallId: r.wallIds[0], kind: 'doble', offset: 200, width: 140, side: -1, exterior: true });
    let sl: string;
    let pk: string;
    [p, sl] = addOpening(p, { wallId: r.wallIds[2], kind: 'corredera', offset: 200, width: 80 });
    [p, pk] = addOpening(p, { wallId: r.wallIds[1], kind: 'empotrada', offset: 150, width: 80 });
    p = setGeneral(p, { door: { style: 'clasica', color: '#c39a6b', handle: 'pomo' } });
    expect(doorLook(p, p.openings[ext])).toEqual(DOOR_DEFAULT);
    expect(doorLook(p, p.openings[sl])).toMatchObject({ style: 'clasica', handle: 'unero' });
    p = updateOpening(p, sl, { look: { handle: 'tirador' } });
    p = updateOpening(p, pk, { look: { handle: 'tirador' } });
    expect(doorLook(p, p.openings[sl]).handle).toBe('tirador');
    // La empotrada se esconde en el muro: ni tirador.
    expect(doorLook(p, p.openings[pk]).handle).toBe('unero');
  });

  it('se guardan con el plano, y se descarta lo que no tiene sentido', () => {
    let { plan: p, id } = withDoor();
    p = updateOpening(p, id, { look: { style: 'granero', color: '#2e4566', handle: 'tirador', handleFinish: 'laton' }, position: 'cerrada' });
    p = setGeneral(p, { floor: 'tarima', floorColor: '#aa8866', ceilingColor: '#cbd6df', door: { style: 'industrial' } });
    const back = sanitizePlan(JSON.parse(JSON.stringify(p)));
    expect(back.openings[id]).toEqual(p.openings[id]);
    expect(back.general).toEqual(p.general);
    const bad = JSON.parse(JSON.stringify(p));
    bad.openings[id].look = { style: 'barroca', color: 'rojo', handle: 'pomo' };
    bad.openings[id].position = 'a medias';
    bad.general = { floor: 'tarima', ceilingColor: 3, door: { handleFinish: 'oro' } };
    const clean = sanitizePlan(bad);
    expect(clean.openings[id].look).toEqual({ handle: 'pomo' });
    expect('position' in clean.openings[id]).toBe(false);
    expect(clean.general).toEqual({ floor: 'tarima' });
    expect(cleanDoorLook({ style: 'lisa' })).toEqual({ style: 'lisa' });
    expect(cleanDoorLook({})).toBeUndefined();
    // Sin nada en General, el plano no lo lleva.
    expect('general' in setGeneral(p, {})).toBe(false);
    expect('general' in setGeneral(p, { door: {} })).toBe(false);
  });

  it('abierta (de serie), entreabierta o cerrada', () => {
    const { plan: p, id } = withDoor();
    const o = p.openings[id];
    expect([doorAngle(o), doorClosed(o)]).toEqual([90, 0]);
    expect([doorAngle({ ...o, position: 'entreabierta' }), doorClosed({ ...o, position: 'entreabierta' })]).toEqual([40, 0.5]);
    expect([doorAngle({ ...o, position: 'cerrada' }), doorClosed({ ...o, position: 'cerrada' })]).toEqual([0, 1]);
  });
});

describe('puertas en 3D', () => {
  it('abierta, la abatible sale a 90°; cerrada, queda en el hueco a ras del muro; entreabierta, a 40°', () => {
    const { plan: p, id } = withDoor();
    const open = slab(leafOf(p));
    expect(Math.abs(open.u.x)).toBeLessThan(1e-9);
    expect(open.c.y).toBeCloseTo(5 + 40, 6);
    const closed = slab(leafOf(updateOpening(p, id, { position: 'cerrada' })));
    expect(Math.abs(closed.u.y)).toBeLessThan(1e-9);
    expect(closed.c.x).toBeCloseTo(100, 6);
    expect(closed.c.y).toBeCloseTo(5 - LEAF / 2, 6);
    const ajar = slab(leafOf(updateOpening(p, id, { position: 'entreabierta' })));
    expect(Math.abs(ajar.u.y)).toBeCloseTo(Math.sin((40 * Math.PI) / 180), 6);
  });

  it('cada diseño se queda dentro de la hoja; los de cristal llevan vidrio y el granero, cruces', () => {
    const { plan, id } = withDoor();
    const glass: Record<DoorStyle, number> = { lisa: 0, 'rayas-v': 0, 'rayas-h': 0, clasica: 0, cristal: 1, franja: 1, granero: 0, industrial: 1 };
    for (const { id: style } of DOOR_STYLES) {
      const p = updateOpening(plan, id, { position: 'cerrada', look: { style } });
      const ls = leafOf(p);
      expect(ls.filter((l) => l.glass).length, style).toBe(glass[style]);
      for (const l of ls) {
        // Cerrada en el muro de arriba: a lo largo, de 60 a 140; de alto, hasta el dintel (210).
        expect(Math.abs(l.c.x - 100) + (l.roll ? 0 : l.length / 2), style).toBeLessThanOrEqual(40.01);
        expect(l.z0, style).toBeGreaterThanOrEqual(0);
        expect(l.z1, style).toBeLessThanOrEqual(210.01);
      }
      if (style === 'lisa') expect(ls).toHaveLength(1);
      if (style === 'rayas-v' || style === 'rayas-h' || style === 'clasica') expect(ls.filter((l) => l.detail).length, style).toBeGreaterThan(4);
      expect(ls.filter((l) => l.roll).length, style).toBe(style === 'granero' ? 4 : 0);
    }
  });

  it('la manilla va en las dos caras, del acabado elegido (con los acabados)', () => {
    const { plan, id } = withDoor();
    const parts: Record<DoorHandle, number> = { manilla: 3, placa: 4, pomo: 3, tirador: 3, unero: 1 };
    for (const [handle, n] of Object.entries(parts) as [DoorHandle, number][]) {
      const p = updateOpening(plan, id, { look: { handle, handleFinish: 'laton' } });
      const hw = buildModel(p, { cut: null }).hardware;
      expect(hw, handle).toHaveLength(2 * n);
      if (handle !== 'unero') expect(hw.every((h) => h.fin === 'brass'), handle).toBe(true);
      // Sin acabados, oscuras, como los detalles de la maqueta.
      expect(buildModel(p, { cut: null, finishes: false }).hardware.every((h) => !h.fin && h.m === 'dark'), handle).toBe(true);
    }
  });

  it('la corredera, abierta, queda recogida junto al hueco y cerrada lo tapa; la empotrada abierta no se ve', () => {
    const r = room();
    // Muro de abajo (y = 300, de x = 400 a 0): hueco de 160 a 240.
    let [p, id] = addOpening(r.plan, { wallId: r.wallIds[2], kind: 'corredera', offset: 200, width: 80 });
    const xs = () => {
      const l = slab(leafOf(p));
      return [l.c.x - l.length / 2, l.c.x + l.length / 2].map((v) => Math.round(v));
    };
    const open = xs();
    expect(open[0] >= 240 || open[1] <= 160).toBe(true);
    p = updateOpening(p, id, { position: 'cerrada' });
    expect(xs()).toEqual([160, 240]);
    p = updateOpening(p, id, { position: 'entreabierta' });
    expect(Math.abs(xs()[0] - 160) === 40 || Math.abs(xs()[1] - 240) === 40).toBe(true);
    [p, id] = addOpening(r.plan, { wallId: r.wallIds[2], kind: 'empotrada', offset: 200, width: 80 });
    expect(leafOf(p)).toHaveLength(0);
    p = updateOpening(p, id, { position: 'cerrada' });
    expect(xs()).toEqual([160, 240]);
    // Dentro del muro, centrada en su grueso.
    expect(slab(leafOf(p)).c.y).toBeCloseTo(300, 6);
  });

  it('el tapajuntas rodea el hueco por las dos caras, y con los acabados todo va del color de la puerta', () => {
    let { plan: p } = withDoor();
    const trims = () => buildModel(p, { cut: null }).leaves.filter((l) => l.trim);
    expect(trims()).toHaveLength(6);
    expect(trims().some((l) => l.c.y > 5) && trims().some((l) => l.c.y < -5)).toBe(true);
    expect(Math.max(...trims().map((l) => l.z1))).toBe(217);
    p = setGeneral(p, { door: { color: '#2e4566', style: 'rayas-h' } });
    const all = buildModel(p, { cut: null }).leaves;
    expect(all.every((l) => l.color === '#2e4566')).toBe(true);
    // Sin acabados, el color del tema (pero el mismo diseño).
    const plain = buildModel(p, { cut: null, finishes: false }).leaves;
    expect(plain.some((l) => l.color)).toBe(false);
    expect(plain.filter((l) => l.detail).length).toBe(all.filter((l) => l.detail).length);
    // La doble exterior no lleva tapajuntas.
    const r = room();
    [p] = addOpening(r.plan, { wallId: r.wallIds[0], kind: 'doble', offset: 200, width: 140, side: -1, exterior: true });
    expect(buildModel(p, { cut: null }).leaves.some((l) => l.trim)).toBe(false);
  });
});

describe('paseo con puertas cerradas', () => {
  /** Dos estancias separadas por un tabique en x = 200, con una puerta de 80 centrada en y = 150. */
  function twoRooms(kind: 'abatible' | 'corredera') {
    const r = room();
    const mid = addWall(r.plan, free(200, 0), free(200, 300), T);
    const wallId = mid.wallIds.find((w) => {
      const wall = mid.plan.walls[w];
      return Math.abs(mid.plan.nodes[wall.a].x - 200) < 1e-6 && Math.abs(mid.plan.nodes[wall.b].x - 200) < 1e-6;
    })!;
    const a = mid.plan.nodes[mid.plan.walls[wallId].a];
    return addOpening(mid.plan, { wallId, kind, offset: Math.abs(150 - a.y), width: 80 });
  }
  const walkRight = (p: Plan) => {
    const blocks = walkBlocks(p);
    let st: WalkState = { pos: { x: 100, y: 150 }, yaw: 0, vel: { x: 0, y: 0 } };
    for (let i = 0; i < 180; i++) st = stepWalk(blocks, st, { ...NO_INPUT, forward: 1 }, 1 / 60);
    return st.pos.x;
  };

  it('una puerta cerrada no deja pasar; abierta, sí', () => {
    for (const kind of ['abatible', 'corredera'] as const) {
      const [p, id] = twoRooms(kind);
      expect(walkRight(p), kind).toBeGreaterThan(250);
      expect(walkRight(updateOpening(p, id, { position: 'cerrada' })), kind).toBeLessThan(200);
    }
  });
});

describe('acabados generales', () => {
  const g = { floor: 'tarima', floorColor: '#aa8866', ceilingColor: '#cbd6df' } as const;

  it('las estancias toman el suelo y el techo de General, salvo lo que tengan ellas y las exteriores', () => {
    expect(withGeneral(null, g, 'dia')).toEqual(g);
    expect(withGeneral({ floor: 'porcelanico' }, g, 'agua')).toEqual({ floor: 'porcelanico', ceilingColor: '#cbd6df' });
    expect(withGeneral({ ceilingColor: '#4a4f54', paint: '#efe9dd' }, g, 'noche')).toEqual({ floor: 'tarima', floorColor: '#aa8866', ceilingColor: '#4a4f54', paint: '#efe9dd' });
    expect(withGeneral(null, g, 'exterior')).toBeNull();
    expect(withGeneral(null, undefined, 'dia')).toBeNull();
    expect(withGeneral(null, { door: { style: 'lisa' } }, 'dia')).toBeNull();
  });

  it('se ve en 3D y se mide en el presupuesto', () => {
    let { plan: p } = withDoor();
    [p] = upsertRoomTag(p, { x: 200, y: 150, name: 'Salón', use: 'dia' });
    p = setGeneral(p, g);
    const room = detectRooms(p).rooms[0];
    expect(room.finish).toMatchObject(g);
    // Lo suyo sigue siendo nada: lo de General no se copia en la estancia.
    expect(p.rooms[room.tagId!].finish).toBeUndefined();
    const floor = buildModel(p, { cut: null }).floors[0];
    expect([floor.color, floor.ceilingColor]).toEqual(['#aa8866', '#cbd6df']);
    const qty = (key: string) => measurements(p, null).find((l) => l.key === key)?.qty;
    expect(qty('solado-tarima')).toBeCloseTo(room.area, 6);
    expect(qty('pintura-techos')).toBeCloseTo(room.area, 6);
  });
});

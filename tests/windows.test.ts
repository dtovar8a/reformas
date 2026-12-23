import { describe, expect, it } from 'vitest';
import { addOpening, addWall, emptyPlan, sanitizePlan, updateOpening, upsertRoomTag, type Target, type WallProps } from '../src/model/plan';
import { windowInside } from '../src/model/rooms';
import { cleanWindow, leafCount, leavesMeet, windowDescription, windowLeaves } from '../src/model/windows';
import { measurements } from '../src/model/budget';
import { buildModel } from '../src/three/model3d';
import { SHUTTER_BOX } from '../src/three/windows3d';
import type { Opening, Plan } from '../src/model/types';

const T: WallProps = { thickness: 25, height: 260, kind: 'exterior' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

/** Recinto de 400 × 300 con una ventana de 120 en el muro de arriba (y = 0, su normal hacia y +, hacia dentro). */
function withWindow(patch: Partial<Opening> = {}, kind: 'ventana' | 'balconera' = 'ventana'): { plan: Plan; id: string } {
  let plan = emptyPlan();
  const pts = [free(0, 0), free(400, 0), free(400, 300), free(0, 300), free(0, 0)];
  const ids: string[] = [];
  for (let i = 0; i < 4; i++) {
    const r = addWall(plan, pts[i], pts[i + 1], T);
    plan = r.plan;
    ids.push(...r.wallIds);
  }
  const [p, id] = addOpening(plan, { wallId: ids[0], kind, offset: 200, width: 120 });
  return { plan: updateOpening(p, id, patch), id };
}

const spec = (width: number, extra: Partial<Opening> = {}) => ({ width, hinge: 'a' as const, ...extra });

describe('hojas de las ventanas', () => {
  it('sin elegirlas, una si es estrecha y dos si no; la corredera, al menos dos', () => {
    expect(leafCount(spec(80))).toBe(1);
    expect(leafCount(spec(90))).toBe(2);
    expect(leafCount(spec(80, { windowType: 'corredera' }))).toBe(2);
    expect(leafCount(spec(200, { windowType: 'corredera', leaves: 1 }))).toBe(2);
    expect(leafCount(spec(200, { leaves: 4 }))).toBe(4);
  });

  it('las abatibles van por parejas que cierran una contra otra, con la manilla en la segunda', () => {
    const one = windowLeaves(spec(80));
    expect(one).toMatchObject([{ t0: 0, t1: 80, hinge: 'start', handle: true, tilt: false }]);
    expect(windowLeaves(spec(80, { hinge: 'b' }))[0].hinge).toBe('end');

    const two = windowLeaves(spec(120));
    expect(two.map((l) => [l.t0, l.t1, l.hinge, l.handle])).toEqual([
      [0, 60, 'start', false],
      [60, 120, 'end', true],
    ]);
    expect(leavesMeet(two, 0)).toBe(true);

    // Tres: las de los lados en su jamba y la del centro sobre el lado de las bisagras; un montante
    // entre la que va suelta y las otras.
    const three = windowLeaves(spec(180, { leaves: 3 }));
    expect(three.map((l) => l.hinge)).toEqual(['start', 'start', 'end']);
    expect([leavesMeet(three, 0), leavesMeet(three, 1)]).toEqual([false, true]);
    expect(three.map((l) => l.handle)).toEqual([true, false, true]);
    expect(windowLeaves(spec(180, { leaves: 3, hinge: 'b' })).map((l) => l.hinge)).toEqual(['start', 'end', 'end']);

    // Cuatro: dos parejas, con un montante en el centro.
    const four = windowLeaves(spec(240, { leaves: 4 }));
    expect(four.map((l) => l.hinge)).toEqual(['start', 'end', 'start', 'end']);
    expect([0, 1, 2].map((i) => leavesMeet(four, i))).toEqual([true, false, true]);
    expect(four.map((l) => l.handle)).toEqual([false, true, false, true]);
  });

  it('en la oscilobatiente bascula la hoja de la manilla', () => {
    const ls = windowLeaves(spec(240, { windowType: 'oscilobatiente', leaves: 4 }));
    expect(ls.map((l) => l.tilt)).toEqual([false, true, false, true]);
    expect(windowLeaves(spec(120)).some((l) => l.tilt)).toBe(false);
  });

  it('las correderas se reparten el ancho solapándose, en carriles alternos', () => {
    const ls = windowLeaves(spec(180, { windowType: 'corredera', leaves: 3 }));
    expect(ls.map((l) => l.track)).toEqual([0, 1, 0]);
    expect(ls[0].t0).toBe(0);
    expect(ls[2].t1).toBeCloseTo(180, 6);
    // Cada una se monta 4 cm sobre la siguiente y todas miden lo mismo.
    expect(ls[0].t1 - ls[1].t0).toBeCloseTo(4, 6);
    expect(new Set(ls.map((l) => (l.t1 - l.t0).toFixed(6))).size).toBe(1);
    expect(ls.map((l) => l.handle)).toEqual([true, false, true]);
  });

  it('se describe para el presupuesto', () => {
    expect(windowDescription(spec(120))).toBe('abatible de 2 hojas');
    expect(windowDescription(spec(70, { windowType: 'oscilobatiente', shutter: { position: 'cerrada' } }))).toBe('oscilobatiente de 1 hoja, con persiana');
  });
});

describe('lo que se guarda', () => {
  it('se limpia al leer: solo tipos, hojas y posiciones que existen, y colores válidos', () => {
    expect(cleanWindow({ windowType: 'basculante', leaves: 7, shutter: { position: 'medio', color: 'rojo' }, inside: 2 })).toEqual({ shutter: { position: 'abierta' } });
    expect(cleanWindow({ windowType: 'corredera', leaves: 3, shutter: { position: 'cerrada', color: '#4a4f54' }, inside: -1 })).toEqual({
      windowType: 'corredera',
      leaves: 3,
      shutter: { position: 'cerrada', color: '#4a4f54' },
      inside: -1,
    });
  });

  it('las puertas no se quedan con persiana ni hojas de ventana', () => {
    const { plan, id } = withWindow({ windowType: 'oscilobatiente', leaves: 3, shutter: { position: 'entreabierta', color: '#6b4a33' } });
    const read = sanitizePlan(JSON.parse(JSON.stringify(plan)));
    expect(read.openings[id]).toMatchObject({ windowType: 'oscilobatiente', leaves: 3, shutter: { position: 'entreabierta', color: '#6b4a33' } });
    const door = sanitizePlan(JSON.parse(JSON.stringify(updateOpening(plan, id, { kind: 'abatible' }))));
    expect(door.openings[id].shutter).toBeUndefined();
    expect(door.openings[id].windowType).toBeUndefined();
    expect(door.openings[id].leaves).toBeUndefined();
  });
});

describe('lado del interior', () => {
  it('es el de la estancia; «Dar la vuelta» lo cambia', () => {
    const { plan, id } = withWindow();
    expect(windowInside(plan, plan.openings[id])).toBe(1);
    expect(windowInside(plan, { ...plan.openings[id], inside: -1 })).toBe(-1);
  });

  it('si al otro lado tampoco hay interior (la estancia es una terraza), el de apertura', () => {
    const { plan, id } = withWindow();
    const [p] = upsertRoomTag(plan, { x: 200, y: 150, name: 'Terraza', use: 'exterior' });
    expect(windowInside(p, { ...p.openings[id], side: -1 })).toBe(-1);
    expect(windowInside(p, { ...p.openings[id], side: 1 })).toBe(1);
  });
});

describe('ventanas en 3D', () => {
  const COLOR = '#4a4f54';
  const model = (patch: Partial<Opening>, kind: 'ventana' | 'balconera' = 'ventana') => buildModel(withWindow(patch, kind).plan, { cut: null, furniture: false });
  const shutterParts = (m: ReturnType<typeof buildModel>) => m.leaves.filter((l) => l.color === COLOR);

  it('marco, una hoja con su vidrio por cada hoja y una manilla por pareja', () => {
    for (const leaves of [1, 2, 3, 4]) {
      const m = model({ leaves });
      expect(m.panes).toHaveLength(leaves);
      // Cada manilla son dos piezas: la base y la palanca.
      expect(m.hardware).toHaveLength(2 * [1, 1, 2, 2][leaves - 1]);
    }
    // Los vidrios no se montan: cada uno en su hoja, de izquierda a derecha.
    const xs = model({ leaves: 3 }).panes.map((g) => [g.c.x - g.length / 2, g.c.x + g.length / 2]).sort((a, b) => a[0] - b[0]);
    expect(xs[0][1]).toBeLessThan(xs[1][0]);
    expect(xs[1][1]).toBeLessThan(xs[2][0]);
  });

  it('las correderas van en dos carriles, solapadas', () => {
    const m = model({ windowType: 'corredera' });
    expect(m.panes).toHaveLength(2);
    const [a, b] = [...m.panes].sort((p, q) => p.c.x - q.c.x);
    expect(Math.abs(a.c.y - b.c.y)).toBeGreaterThan(1);
    // Con los perfiles de las dos hojas solapados, los vidrios casi se tocan.
    expect(b.c.x - b.length / 2 - (a.c.x + a.length / 2)).toBeLessThan(12);
    expect(m.hardware).toHaveLength(4);
  });

  it('la persiana va por fuera, con el cajón arriba dentro del hueco, y baja hasta donde toque', () => {
    const closed = model({ shutter: { position: 'cerrada', color: COLOR } });
    const parts = shutterParts(closed);
    expect(parts.length).toBeGreaterThan(10);
    // Por fuera: el muro de arriba tiene el interior hacia y +.
    expect(parts.every((l) => l.c.y < 0)).toBe(true);
    // El cajón, de 18 cm bajo el dintel; el vidrio queda por debajo.
    expect(parts.some((l) => l.z0 === 215 - SHUTTER_BOX && l.z1 === 215 && l.length === 120)).toBe(true);
    expect(Math.max(...closed.panes.map((g) => g.z1))).toBeLessThan(215 - SHUTTER_BOX);
    // Lo más bajo de las lamas (sin contar las guías): el antepecho, la mitad o arriba del todo.
    const lowest = (m: ReturnType<typeof buildModel>) => Math.min(...shutterParts(m).filter((l) => l.length > 10).map((l) => l.z0));
    expect(lowest(closed)).toBe(90);
    const half = lowest(model({ shutter: { position: 'entreabierta', color: COLOR } }));
    expect(half).toBeGreaterThan(130);
    expect(half).toBeLessThan(150);
    expect(lowest(model({ shutter: { position: 'abierta', color: COLOR } }))).toBe(215 - SHUTTER_BOX - 3);
  });

  it('al darle la vuelta, la persiana pasa al otro lado', () => {
    const m = model({ shutter: { position: 'cerrada', color: COLOR }, inside: -1 });
    expect(shutterParts(m).every((l) => l.c.y > 0)).toBe(true);
  });

  it('sin persiana, el vidrio sube hasta cerca del dintel; la balconera tiene un umbral bajo', () => {
    const m = model({});
    expect(shutterParts(m)).toHaveLength(0);
    expect(Math.max(...m.panes.map((g) => g.z1))).toBeGreaterThan(200);
    const door = model({}, 'balconera');
    expect(Math.min(...door.panes.map((g) => g.z0))).toBeLessThan(10);
  });
});

describe('presupuesto de ventanas', () => {
  it('por medida, apertura, hojas y persiana; la de siempre conserva su clave', () => {
    const line = (p: Plan) => measurements(p, null).find((l) => l.key.startsWith('ventana-'))!;
    expect(line(withWindow().plan)).toMatchObject({ key: 'ventana-120x125', label: 'Ventana abatible de 2 hojas, 120 × 125 cm' });
    expect(line(withWindow({ windowType: 'oscilobatiente', shutter: { position: 'abierta' } }).plan)).toMatchObject({
      key: 'ventana-120x125-oscilobatiente-persiana',
      label: 'Ventana oscilobatiente de 2 hojas, con persiana, 120 × 125 cm',
    });
    expect(line(withWindow({ windowType: 'corredera', leaves: 3 }).plan)).toMatchObject({ key: 'ventana-120x125-corredera-3h', label: 'Ventana corredera de 3 hojas, 120 × 125 cm' });
  });
});

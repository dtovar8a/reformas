import { describe, expect, it } from 'vitest';
import { addFixture, fixtureAt, fixtureCounts, snapFixture } from '../src/model/fixtures';
import { addWall, deleteItems, emptyPlan, sanitizePlan, scalePlan, upsertRoomTag, type Target, type WallProps } from '../src/model/plan';
import { buildModel } from '../src/three/model3d';

const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });
const wallPlan = () => addWall(emptyPlan(), free(0, 0), free(400, 0), T).plan;

describe('instalaciones', () => {
  it('las de pared se pegan a la cara del muro del lado del cursor, mirando hacia fuera del muro', () => {
    const p = wallPlan();
    expect(snapFixture(p, 'enchufe', { x: 100, y: 20 }, 40)).toMatchObject({ x: 100, y: 5, rotation: 90, wall: true });
    expect(snapFixture(p, 'interruptor', { x: 150, y: -25 }, 40)).toMatchObject({ x: 150, y: -5, rotation: -90, wall: true });
    // Lejos de los muros, donde está el cursor.
    expect(snapFixture(p, 'enchufe', { x: 100, y: 200 }, 40)).toMatchObject({ x: 100, y: 200, wall: false });
    // Las de techo y suelo, siempre donde se ponen.
    expect(snapFixture(p, 'luz-techo', { x: 100, y: 12 }, 40)).toMatchObject({ x: 100, y: 12, wall: false });
  });

  it('se pinchan por su símbolo, que sale de la pared', () => {
    let p = wallPlan();
    let id: string;
    [p, id] = addFixture(p, { kind: 'enchufe', x: 100, y: 5, rotation: 90, height: 30 });
    expect(fixtureAt(p, { x: 100, y: 13 }, 2)?.id).toBe(id);
    expect(fixtureAt(p, { x: 100, y: 40 }, 2)).toBeNull();
    expect(fixtureCounts(p)).toEqual({ enchufe: 1 });
    expect(Object.keys(deleteItems(p, { fixtures: [id] }).fixtures)).toHaveLength(0);
  });

  it('se mueven con el plano al recalibrar; en 3D son placas a su altura (con muros bajos, solo las bajas)', () => {
    let p = wallPlan();
    [p] = addFixture(p, { kind: 'enchufe', x: 100, y: 5, rotation: 90, height: 30 });
    [p] = addFixture(p, { kind: 'interruptor', x: 200, y: 5, rotation: 90, height: 110 });
    [p] = addFixture(p, { kind: 'luz-techo', x: 200, y: 150, rotation: 0, height: 260 });
    const s = scalePlan(p, { x: 0, y: 0 }, 2);
    expect(Object.values(s.fixtures).map((f) => f.x).sort((a, b) => a - b)).toEqual([200, 400, 400]);
    const m = buildModel(p, { cut: null });
    expect(m.fixtures).toHaveLength(3);
    const plug = m.fixtures.find((f) => f.z1 === 34)!;
    expect(plug.z0).toBe(26);
    expect(buildModel(p, { cut: 100 }).fixtures).toHaveLength(1);
  });

  it('al leer un plano guardado se conservan las instalaciones y los acabados; lo inválido se descarta', () => {
    let p = wallPlan();
    [p] = addFixture(p, { kind: 'tv', x: 100, y: 5, rotation: 90, height: 30 });
    [p] = upsertRoomTag(p, { x: 10, y: 10, name: 'Salón', use: 'dia', finish: { floor: 'tarima', paint: '#ffeedd', tile: 120, tileColor: 'rojo' } });
    const back = sanitizePlan(JSON.parse(JSON.stringify(p)));
    expect(Object.values(back.fixtures)[0]).toMatchObject({ kind: 'tv', height: 30 });
    expect(Object.values(back.rooms)[0].finish).toEqual({ floor: 'tarima', paint: '#ffeedd', tile: 120 });
    // Planos de antes de las instalaciones.
    const old = JSON.parse(JSON.stringify(p));
    delete old.fixtures;
    expect(sanitizePlan(old).fixtures).toEqual({});
  });
});

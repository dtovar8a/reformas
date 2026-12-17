import { describe, expect, it } from 'vitest';
import { addOpening, addWall, deleteItems, emptyPlan, type Target, type WallProps } from '../src/model/plan';
import { buildModel, CUT_HEIGHT } from '../src/three/model3d';

const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

/** Recinto de 400 × 300; wallIds: arriba, derecha, abajo, izquierda. */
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

describe('buildModel', () => {
  it('un muro sin huecos es un solo prisma de su altura', () => {
    const m = buildModel(room().plan, { cut: null });
    expect(m.walls).toHaveLength(4);
    expect(m.walls.every((w) => w.z0 === 0 && w.z1 === 260 && w.kind === 'wall')).toBe(true);
    expect(m.floors).toHaveLength(1);
    expect(m.top).toBe(260);
  });

  it('una ventana deja antepecho, dintel y vidrio', () => {
    const r = room();
    const [p] = addOpening(r.plan, { wallId: r.wallIds[0], kind: 'ventana', offset: 150, width: 120 });
    const m = buildModel(p, { cut: null });
    const sill = m.walls.find((w) => w.kind === 'sill')!;
    const lintel = m.walls.find((w) => w.kind === 'lintel')!;
    expect([sill.z0, sill.z1, sill.length]).toEqual([0, 90, 120]);
    expect([lintel.z0, lintel.z1]).toEqual([215, 260]);
    expect(m.panes).toHaveLength(1);
    expect([m.panes[0].z0, m.panes[0].z1]).toEqual([90, 215]);
    // El muro queda partido en dos tramos a los lados del hueco.
    expect(m.walls.filter((w) => w.kind === 'wall')).toHaveLength(5);
  });

  it('cortado a 120 cm no hay dinteles y el vidrio se recorta', () => {
    const r = room();
    const [p] = addOpening(r.plan, { wallId: r.wallIds[0], kind: 'ventana', offset: 150, width: 120 });
    const m = buildModel(p, { cut: CUT_HEIGHT });
    expect(m.walls.some((w) => w.kind === 'lintel')).toBe(false);
    expect(Math.max(...m.walls.map((w) => w.z1))).toBe(120);
    expect(m.panes[0].z1).toBe(120);
  });

  it('una puerta abatible tiene hoja abierta hacia su lado y una corredera, recogida', () => {
    const r = room();
    let [p] = addOpening(r.plan, { wallId: r.wallIds[0], kind: 'abatible', offset: 100, width: 80, side: 1 });
    [p] = addOpening(p, { wallId: r.wallIds[2], kind: 'corredera', offset: 200, width: 80 });
    const m = buildModel(p, { cut: null });
    expect(m.leaves).toHaveLength(2);
    expect(m.walls.filter((w) => w.kind === 'sill')).toHaveLength(0);
    expect(m.walls.filter((w) => w.kind === 'lintel')).toHaveLength(2);
    // La abatible está en el muro de arriba (horizontal): su hoja abierta va en vertical.
    const swing = m.leaves.find((l) => Math.abs(l.u.x) < 1e-9)!;
    expect(swing.length).toBe(80);
    expect(swing.z1).toBe(210);
  });

  it('las separaciones no levantan muro', () => {
    const r = room();
    const p = addWall(r.plan, free(200, 0), free(200, 300), { thickness: 0, height: 260, kind: 'separacion' }).plan;
    const m = buildModel(p, { cut: null });
    expect(m.walls).toHaveLength(6); // los dos muros partidos por la separación, en dos tramos cada uno
    expect(m.floors).toHaveLength(2);
  });

  it('con un plano de referencia marca lo derribado', () => {
    const base = addWall(room().plan, free(200, 0), free(200, 300), T);
    const m = buildModel(deleteItems(base.plan, { walls: base.wallIds }), { cut: null, ref: base.plan });
    expect(m.demolished).toHaveLength(1);
    expect(m.demolished[0].length).toBeCloseTo(300, 6);
    expect(m.added).toHaveLength(0);
  });
});

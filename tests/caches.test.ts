import { describe, expect, it } from 'vitest';
import { diffWallsCached } from '../src/model/diff';
import { addFurniture, moveFurniture } from '../src/model/furniture';
import { addOpening, addWall, emptyPlan, joinAtNode, moveNodes, openingsOfWall, planBounds, splitWall, upsertRoomTag, wallsAtNode, type Target, type WallProps } from '../src/model/plan';
import { detectRooms } from '../src/model/rooms';
import type { Plan, Vec } from '../src/model/types';

// Índices y cachés que evitan recalcular al editar: tienen que seguir cada cambio del plano y no
// rehacerse cuando lo que cambia no les afecta.

const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

function rect(w: number, h: number): Plan {
  const pts: Vec[] = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
  let p = emptyPlan();
  let first: string | null = null;
  let prev: Target = free(0, 0);
  for (let i = 1; i <= pts.length; i++) {
    const q = pts[i % pts.length];
    const r = addWall(p, prev, i === pts.length && first ? { kind: 'node', id: first } : free(q.x, q.y), T);
    p = r.plan;
    first ??= r.startNode;
    prev = { kind: 'node', id: r.endNode };
  }
  return p;
}

const brute = {
  wallsAtNode: (p: Plan, n: string) => Object.values(p.walls).filter((w) => w.a === n || w.b === n),
  openingsOfWall: (p: Plan, w: string) =>
    Object.values(p.openings)
      .filter((o) => o.wallId === w)
      .sort((a, b) => a.offset - b.offset),
};

function sameAsBrute(p: Plan) {
  for (const n of Object.keys(p.nodes)) expect(wallsAtNode(p, n).map((w) => w.id).sort()).toEqual(brute.wallsAtNode(p, n).map((w) => w.id).sort());
  for (const w of Object.keys(p.walls)) expect(openingsOfWall(p, w).map((o) => o.id)).toEqual(brute.openingsOfWall(p, w).map((o) => o.id));
}

describe('índices de muros por nudo y huecos por muro', () => {
  it('siguen al plano al partir, unir y mover', () => {
    let p = rect(400, 300);
    const w0 = Object.keys(p.walls)[0];
    [p] = addOpening(p, { wallId: w0, kind: 'ventana', offset: 300, width: 80 });
    [p] = addOpening(p, { wallId: w0, kind: 'abatible', offset: 100, width: 80 });
    sameAsBrute(p);
    expect(openingsOfWall(p, w0).map((o) => o.offset)).toEqual([100, 300]);

    const [split, node] = splitWall(p, w0, { x: 200, y: 0 });
    sameAsBrute(split);
    expect(wallsAtNode(split, node)).toHaveLength(2);
    // El plano de antes no cambia.
    sameAsBrute(p);

    const joined = joinAtNode(split, node);
    sameAsBrute(joined);
    expect(wallsAtNode(joined, node)).toHaveLength(0);

    const moved = moveNodes(p, { [p.walls[w0].b]: { x: 450, y: 0 } });
    sameAsBrute(moved);
  });

  it('un nudo o un muro sin nada devuelve una lista vacía', () => {
    const p = rect(400, 300);
    expect(wallsAtNode(p, 'no-existe')).toEqual([]);
    expect(openingsOfWall(p, Object.keys(p.walls)[0])).toEqual([]);
  });
});

describe('cachés que no dependen de los muebles', () => {
  it('mover un mueble no recalcula las estancias, los derribos ni el contorno', () => {
    const p0 = rect(400, 300);
    const [p1, id] = addFurniture(p0, { type: 'caja', x: 100, y: 100, width: 60, depth: 60, height: 80 });
    const p2 = moveFurniture(p1, { [id]: p1.furniture[id] }, { x: 50, y: 30 });
    expect(p2.furniture[id].x).not.toBe(p1.furniture[id].x);
    expect(detectRooms(p2)).toBe(detectRooms(p1));
    expect(diffWallsCached(p0, p2)).toBe(diffWallsCached(p0, p1));
    expect(planBounds(p2)).toEqual(planBounds(p1));
  });

  it('cambiar el nombre de una estancia o mover un nudo sí las recalcula', () => {
    const p0 = rect(400, 300);
    const before = detectRooms(p0);
    const [named] = upsertRoomTag(p0, { name: 'Salón', x: 200, y: 150 });
    expect(detectRooms(named)).not.toBe(before);
    expect(detectRooms(named).rooms[0].name).toBe('Salón');

    const w0 = Object.values(p0.walls)[0];
    const moved = moveNodes(p0, { [w0.a]: { x: -100, y: 0 } });
    expect(detectRooms(moved).rooms[0].axisArea).toBeGreaterThan(before.rooms[0].axisArea);
    expect(planBounds(moved)!.minX).toBeLessThan(planBounds(p0)!.minX);
  });

  it('el contorno guardado no se estropea si se cambia el que se devuelve', () => {
    const p = rect(400, 300);
    const b = planBounds(p)!;
    b.minX = 9999;
    expect(planBounds(p)!.minX).toBe(-5);
  });
});

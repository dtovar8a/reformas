import { describe, expect, it } from 'vitest';
import {
  addOpening,
  addWall,
  canJoinAtNode,
  deleteItems,
  emptyPlan,
  fitsOpening,
  joinAtNode,
  mergeNodes,
  moveWall,
  nodePos,
  openingCenter,
  sanitizePlan,
  scalePlan,
  setWallLength,
  splitWall,
  wallFrame,
  wallPieces,
  wallsAtNode,
  type Target,
  type WallProps,
} from '../src/model/plan';
import type { Plan } from '../src/model/types';

const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });
const count = (p: Plan) => ({ nodes: Object.keys(p.nodes).length, walls: Object.keys(p.walls).length, openings: Object.keys(p.openings).length });
const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

/** Rectángulo de 400 × 300 con sus cuatro muros. */
function room(): Plan {
  let p = emptyPlan();
  const r1 = addWall(p, free(0, 0), free(400, 0), T);
  const r2 = addWall(r1.plan, { kind: 'node', id: r1.endNode }, free(400, 300), T);
  const r3 = addWall(r2.plan, { kind: 'node', id: r2.endNode }, free(0, 300), T);
  const r4 = addWall(r3.plan, { kind: 'node', id: r3.endNode }, { kind: 'node', id: r1.startNode }, T);
  p = r4.plan;
  return p;
}

describe('addWall', () => {
  it('crea dos nudos y un muro', () => {
    const r = addWall(emptyPlan(), free(0, 0), free(300, 0), T);
    expect(count(r.plan)).toEqual({ nodes: 2, walls: 1, openings: 0 });
    expect(r.wallIds).toHaveLength(1);
  });

  it('cierra un recinto reutilizando nudos', () => {
    expect(count(room())).toEqual({ nodes: 4, walls: 4, openings: 0 });
  });

  it('ignora muros sin longitud', () => {
    const r = addWall(emptyPlan(), free(0, 0), free(0.2, 0), T);
    expect(count(r.plan).walls).toBe(0);
  });

  it('parte el muro al que llega (unión en T)', () => {
    const base = addWall(emptyPlan(), free(0, 0), free(400, 0), T);
    const wallId = base.wallIds[0];
    const r = addWall(base.plan, { kind: 'wall', id: wallId, point: { x: 150, y: 0 } }, free(150, 200), T);
    expect(count(r.plan)).toEqual({ nodes: 4, walls: 3, openings: 0 });
    expect(wallsAtNode(r.plan, r.startNode)).toHaveLength(3);
  });

  it('parte los dos muros cuando se cruzan', () => {
    const base = addWall(emptyPlan(), free(0, 100), free(400, 100), T);
    const r = addWall(base.plan, free(200, 0), free(200, 300), T);
    expect(count(r.plan)).toEqual({ nodes: 5, walls: 4, openings: 0 });
    expect(r.wallIds).toHaveLength(2);
    const center = Object.values(r.plan.nodes).find((n) => Math.abs(n.x - 200) < 1e-6 && Math.abs(n.y - 100) < 1e-6);
    expect(center).toBeDefined();
    expect(wallsAtNode(r.plan, center!.id)).toHaveLength(4);
  });

  it('pasa por los nudos existentes y no repite muros', () => {
    const a = addWall(emptyPlan(), free(0, 0), free(200, 0), T);
    const b = addWall(a.plan, { kind: 'node', id: a.endNode }, free(400, 0), T);
    // Repasar todo el tramo: no debe crear nada nuevo.
    const c = addWall(b.plan, { kind: 'node', id: a.startNode }, { kind: 'node', id: b.endNode }, T);
    expect(count(c.plan)).toEqual({ nodes: 3, walls: 2, openings: 0 });
    expect(c.wallIds).toHaveLength(0);
  });

  it('reutiliza un nudo libre en el mismo punto', () => {
    const a = addWall(emptyPlan(), free(0, 0), free(200, 0), T);
    const b = addWall(a.plan, free(200, 0), free(200, 200), T);
    expect(count(b.plan).nodes).toBe(3);
  });
});

describe('splitWall', () => {
  it('reparte los huecos entre los dos tramos', () => {
    const base = addWall(emptyPlan(), free(0, 0), free(500, 0), T);
    const w = base.wallIds[0];
    let [p] = addOpening(base.plan, { wallId: w, kind: 'abatible', offset: 100, width: 80 });
    [p] = addOpening(p, { wallId: w, kind: 'ventana', offset: 400, width: 120 });
    const [split, nodeId] = splitWall(p, w, { x: 250, y: 3 });
    expect(nodePos(split, nodeId)).toEqual({ x: 250, y: 0 });
    const ops = Object.values(split.openings);
    const door = ops.find((o) => o.kind === 'abatible')!;
    const win = ops.find((o) => o.kind === 'ventana')!;
    expect(door.wallId).toBe(w);
    expect(door.offset).toBe(100);
    expect(win.wallId).not.toBe(w);
    expect(win.offset).toBe(150);
    close(openingCenter(split, win), { x: 400, y: 0 });
  });

  it('no parte por dentro de un hueco: se va al borde más cercano', () => {
    const base = addWall(emptyPlan(), free(0, 0), free(500, 0), T);
    const w = base.wallIds[0];
    const [p] = addOpening(base.plan, { wallId: w, kind: 'abatible', offset: 200, width: 100 });
    const [split, nodeId] = splitWall(p, w, { x: 230, y: 0 });
    expect(nodePos(split, nodeId).x).toBeCloseTo(250, 6);
  });
});

describe('mover', () => {
  it('al mover un muro, los muros unidos se estiran y sus huecos no se mueven', () => {
    let p = room();
    const top = Object.values(p.walls).find((w) => {
      const f = wallFrame(p, w);
      return f.a.y === 0 && f.b.y === 0;
    })!;
    const left = Object.values(p.walls).find((w) => {
      const f = wallFrame(p, w);
      return f.a.x === 0 && f.b.x === 0;
    })!;
    let doorId: string;
    [p, doorId] = addOpening(p, { wallId: left.id, kind: 'abatible', offset: 150, width: 80 });
    const before = openingCenter(p, p.openings[doorId]);
    p = moveWall(p, top.id, { x: 0, y: -50 });
    const f = wallFrame(p, p.walls[top.id]);
    expect(f.a.y).toBe(-50);
    expect(wallFrame(p, p.walls[left.id]).length).toBe(350);
    close(openingCenter(p, p.openings[doorId]), before);
  });

  it('cambia la longitud moviendo el nudo final', () => {
    const r = addWall(emptyPlan(), free(0, 0), free(300, 0), T);
    const p = setWallLength(r.plan, r.wallIds[0], 420);
    expect(nodePos(p, r.endNode)).toEqual({ x: 420, y: 0 });
  });
});

describe('mergeNodes', () => {
  it('une nudos y quita los muros que se quedan sin longitud', () => {
    const a = addWall(emptyPlan(), free(0, 0), free(200, 0), T);
    const b = addWall(a.plan, { kind: 'node', id: a.endNode }, free(205, 100), T);
    const merged = mergeNodes(b.plan, a.endNode, b.endNode);
    expect(count(merged)).toEqual({ nodes: 2, walls: 1, openings: 0 });
  });

  it('quita los muros repetidos al unir', () => {
    // Dos muros paralelos con extremos casi iguales: al unir los nudos quedan repetidos.
    const a = addWall(emptyPlan(), free(0, 0), free(200, 0), T);
    const b = addWall(a.plan, { kind: 'node', id: a.startNode }, free(200, 30), T);
    const merged = mergeNodes(b.plan, a.endNode, b.endNode);
    expect(count(merged)).toEqual({ nodes: 2, walls: 1, openings: 0 });
  });
});

describe('joinAtNode', () => {
  it('une dos muros alineados y conserva la posición de los huecos', () => {
    const a = addWall(emptyPlan(), free(0, 0), free(200, 0), T);
    // El segundo muro va en sentido contrario, para probar la inversión de bisagras.
    const b = addWall(a.plan, free(500, 0), { kind: 'node', id: a.endNode }, T);
    const [p, doorId] = addOpening(b.plan, { wallId: b.wallIds[0], kind: 'abatible', offset: 100, width: 80, hinge: 'a', side: 1 });
    const before = openingCenter(p, p.openings[doorId]);
    expect(canJoinAtNode(p, a.endNode)).toBe(true);
    const joined = joinAtNode(p, a.endNode);
    expect(count(joined)).toEqual({ nodes: 2, walls: 1, openings: 1 });
    const door = joined.openings[doorId];
    close(openingCenter(joined, door), before);
    expect(door.hinge).toBe('b');
    expect(door.side).toBe(-1);
  });

  it('no une muros en ángulo', () => {
    const r = room();
    const n = Object.keys(r.nodes)[0];
    expect(canJoinAtNode(r, n)).toBe(false);
  });
});

describe('huecos y borrado', () => {
  it('detecta huecos que no caben o se pisan', () => {
    const r = addWall(emptyPlan(), free(0, 0), free(300, 0), T);
    const w = r.wallIds[0];
    const [p] = addOpening(r.plan, { wallId: w, kind: 'abatible', offset: 100, width: 80 });
    expect(fitsOpening(p, w, 200, 80)).toBe(true);
    expect(fitsOpening(p, w, 150, 80)).toBe(false);
    expect(fitsOpening(p, w, 280, 80)).toBe(false);
  });

  it('al borrar un muro se van sus huecos y los nudos sueltos', () => {
    const r = addWall(emptyPlan(), free(0, 0), free(300, 0), T);
    const [p] = addOpening(r.plan, { wallId: r.wallIds[0], kind: 'ventana', offset: 150, width: 100 });
    expect(count(deleteItems(p, { walls: r.wallIds }))).toEqual({ nodes: 0, walls: 0, openings: 0 });
  });

  it('al borrar un nudo se van sus muros', () => {
    const p = room();
    const n = Object.keys(p.nodes)[0];
    expect(count(deleteItems(p, { nodes: [n] }))).toEqual({ nodes: 3, walls: 2, openings: 0 });
  });
});

describe('dibujo y escala', () => {
  it('alarga los extremos en esquina y deja los huecos sin muro', () => {
    let p = room();
    const top = Object.values(p.walls).find((w) => wallFrame(p, w).a.y === 0 && wallFrame(p, w).b.y === 0)!;
    [p] = addOpening(p, { wallId: top.id, kind: 'ventana', offset: 200, width: 100 });
    expect(wallPieces(p, top)).toEqual([
      [-5, 150],
      [250, 405],
    ]);
  });

  it('no alarga un muro que sigue recto', () => {
    const a = addWall(emptyPlan(), free(0, 0), free(200, 0), T);
    const b = addWall(a.plan, { kind: 'node', id: a.endNode }, free(400, 0), T);
    expect(wallPieces(b.plan, b.plan.walls[a.wallIds[0]])).toEqual([[0, 200]]);
  });

  it('escala lo dibujado sin tocar los grosores', () => {
    const r = addWall(emptyPlan(), free(100, 100), free(300, 100), T);
    const [p] = addOpening(r.plan, { wallId: r.wallIds[0], kind: 'abatible', offset: 100, width: 80 });
    const s = scalePlan(p, { x: 100, y: 100 }, 2);
    expect(nodePos(s, r.endNode)).toEqual({ x: 500, y: 100 });
    const o = Object.values(s.openings)[0];
    expect([o.offset, o.width]).toEqual([200, 160]);
    expect(s.walls[r.wallIds[0]].thickness).toBe(10);
  });

  it('limpia referencias rotas al cargar', () => {
    const p = sanitizePlan({
      nodes: { a: { id: 'a', x: 0, y: 0 }, b: { id: 'b', x: 100, y: 0 }, c: { id: 'c', x: 5, y: 5 } },
      walls: { w: { id: 'w', a: 'a', b: 'b', thickness: 10, height: 260, kind: 'tabique' }, x: { id: 'x', a: 'a', b: 'zz', thickness: 10, height: 260, kind: 'tabique' } },
      openings: { o: { id: 'o', wallId: 'x', kind: 'abatible', offset: 1, width: 1, sill: 0, head: 1, hinge: 'a', side: 1 } },
    });
    expect(count(p)).toEqual({ nodes: 2, walls: 1, openings: 0 });
  });
});

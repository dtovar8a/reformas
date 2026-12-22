// Bloquear la estructura, los muros y las ventanas: lo bloqueado no se mueve, ni gira, ni se borra hasta
// desbloquearlo.

import { beforeEach, describe, expect, it } from 'vitest';
import {
  addOpening,
  addWall,
  canJoinAtNode,
  deleteItems,
  emptyPlan,
  emptySelection,
  kept,
  lengthEnd,
  moveNodes,
  moveWall,
  nodeFreedom,
  nodePos,
  openingCenter,
  sanitizePlan,
  setWallLength,
  splitWall,
  wallFrame,
  wallPinned,
  type Target,
} from '../src/model/plan';
import { allLocked, lockableOf, lockLabel, nodeDragBlock, setLocked, wallDragBlock } from '../src/model/locks';
import { addStructure, lockStructure, structureAt, unlockedIds } from '../src/model/structure';
import { applyDetection } from '../src/import/detect/apply';
import type { Plan, Structure, Vec, Wall } from '../src/model/types';
import { useEditor } from '../src/state/editor';

const pillar = (x: number, y: number): Omit<Structure, 'id'> => ({ kind: 'pilar', x, y, rotation: 0, width: 30, depth: 30 });
const beam = (y: number): Omit<Structure, 'id'> => ({ kind: 'viga', x: 200, y, rotation: 0, width: 400, depth: 30, drop: 30 });

/** Plano con dos pilares y una viga; devuelve también sus ids. */
function sample(): { plan: Plan; a: string; b: string; v: string } {
  let plan = emptyPlan();
  let a: string;
  let b: string;
  let v: string;
  [plan, a] = addStructure(plan, pillar(100, 100));
  [plan, b] = addStructure(plan, pillar(300, 100));
  [plan, v] = addStructure(plan, beam(200));
  return { plan, a, b, v };
}

describe('bloquear la estructura (modelo)', () => {
  it('bloquea y desbloquea; sin cambios devuelve el mismo plano', () => {
    const { plan, a, b } = sample();
    const locked = lockStructure(plan, [a], true);
    expect(locked.structure[a].locked).toBe(true);
    expect(locked.structure[b].locked).toBeUndefined();
    expect(lockStructure(locked, [a], true)).toBe(locked);
    expect(lockStructure(locked, ['no-existe'], true)).toBe(locked);
    const open = lockStructure(locked, [a], false);
    expect('locked' in open.structure[a]).toBe(false);
    expect(unlockedIds(locked, [a, b, 'no-existe'])).toEqual([b]);
  });

  it('al borrar, lo bloqueado se queda', () => {
    const { plan, a, b } = sample();
    const p = deleteItems(lockStructure(plan, [a], true), { structure: [a, b] });
    expect(Object.keys(p.structure)).toContain(a);
    expect(p.structure[b]).toBeUndefined();
  });

  it('se guarda y se lee', () => {
    const { plan, a } = sample();
    const json = JSON.parse(JSON.stringify(lockStructure(plan, [a], true)));
    const back = sanitizePlan(json);
    expect(back.structure[a].locked).toBe(true);
    // Solo vale true: cualquier otra cosa se ignora.
    json.structure[a].locked = 'sí';
    expect('locked' in sanitizePlan(json).structure[a]).toBe(false);
  });

  it('la detección con «sustituir» respeta los pilares bloqueados y no pone otro encima', () => {
    const { plan, a, b } = sample();
    const det = {
      walls: [],
      openings: [],
      pillars: [
        { id: 'd1', x: 102, y: 99, width: 30, depth: 30, rotation: 0, round: false },
        { id: 'd2', x: 500, y: 100, width: 30, depth: 30, rotation: 0, round: false },
      ],
    };
    const p = applyDetection(lockStructure(plan, [a], true), det, new Set(), true);
    const pillars = Object.values(p.structure).filter((e) => e.kind === 'pilar');
    expect(pillars.map((e) => [e.x, e.y]).sort()).toEqual([
      [100, 100],
      [500, 100],
    ]);
    expect(p.structure[a].locked).toBe(true);
    expect(p.structure[b]).toBeUndefined();
  });

  it('structureAt puede saltarse lo bloqueado', () => {
    const { plan, v } = sample();
    const locked = lockStructure(plan, [v], true);
    const at = { x: 200, y: 205 };
    expect(structureAt(locked, at, 5)?.id).toBe(v);
    expect(structureAt(locked, at, 5, true, (e) => !e.locked)).toBeNull();
  });
});

describe('bloquear la estructura (editor)', () => {
  const st = () => useEditor.getState();
  let ids: { a: string; b: string; v: string };

  beforeEach(() => {
    const { plan, ...rest } = sample();
    ids = rest;
    useEditor.setState({ doc: { ...st().doc, plan }, selection: emptySelection(), past: [], future: [], notice: null });
  });

  it('Ctrl+Mayús+L bloquea la selección, y otra vez la desbloquea', () => {
    st().select({ structure: [ids.a, ids.b] });
    st().lockSelection();
    expect(st().doc.plan.structure[ids.a].locked).toBe(true);
    expect(st().doc.plan.structure[ids.b].locked).toBe(true);
    st().lockSelection();
    expect(st().doc.plan.structure[ids.a].locked).toBeUndefined();
    // Con una parte bloqueada, bloquea el resto.
    st().commitPlan((p) => lockStructure(p, [ids.a], true));
    st().lockSelection();
    expect(st().doc.plan.structure[ids.b].locked).toBe(true);
    // Se deshace como cualquier cambio.
    st().undo();
    expect(st().doc.plan.structure[ids.b].locked).toBeUndefined();
  });

  it('Supr no borra lo bloqueado: lo deja seleccionado y avisa', () => {
    st().commitPlan((p) => lockStructure(p, [ids.a], true));
    st().select({ structure: [ids.a, ids.b] });
    st().deleteSelection();
    expect(st().doc.plan.structure[ids.a]).toBeDefined();
    expect(st().doc.plan.structure[ids.b]).toBeUndefined();
    expect(st().selection.structure).toEqual([ids.a]);
    expect(st().notice).toMatch(/bloqueado se queda/);
    // Solo lo bloqueado: no cambia el plano (ni se puede deshacer nada nuevo).
    const before = st().doc;
    st().deleteSelection();
    expect(st().doc).toBe(before);
    expect(st().notice).toMatch(/Elemento bloqueado/);
  });
});

// ---------------------------------------------------------------------------
// Muros, tabiques y ventanas

const EXT = { thickness: 20, height: 260, kind: 'exterior' as const };
const TAB = { thickness: 10, height: 260, kind: 'tabique' as const };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });
const close = (p: Vec, x: number, y: number) => {
  expect(p.x).toBeCloseTo(x, 3);
  expect(p.y).toBeCloseTo(y, 3);
};
const ofKind = (plan: Plan, kind: Wall['kind']) => Object.values(plan.walls).filter((w) => w.kind === kind);

/** Un muro de 0 a 400 en y = 0, con una ventana de 100 centrada en 250. */
function oneWall(): { plan: Plan; w: string; win: string } {
  let plan = addWall(emptyPlan(), free(0, 0), free(400, 0), EXT).plan;
  const w = Object.keys(plan.walls)[0];
  let win: string;
  [plan, win] = addOpening(plan, { wallId: w, kind: 'ventana', offset: 250, width: 100 });
  return { plan, w, win };
}

/**
 * Fachada de 0 a 600 en y = 0 (partida en x = 200 por el tabique que baja hasta y = 300), con una
 * ventana de 100 centrada en x = 450; la fachada, bloqueada.
 */
function facade(): { plan: Plan; tab: Wall; t: string; win: string } {
  let plan = addWall(emptyPlan(), free(0, 0), free(600, 0), EXT).plan;
  const f = Object.keys(plan.walls)[0];
  let win: string;
  [plan, win] = addOpening(plan, { wallId: f, kind: 'ventana', offset: 450, width: 100 });
  plan = addWall(plan, { kind: 'wall', id: f, point: { x: 200, y: 0 } }, free(200, 300), TAB).plan;
  plan = setLocked(plan, { structure: [], walls: ofKind(plan, 'exterior').map((w) => w.id), openings: [] }, true);
  const tab = ofKind(plan, 'tabique')[0];
  const t = [tab.a, tab.b].find((id) => nodePos(plan, id).y === 0)!;
  return { plan, tab, t, win };
}

describe('bloquear muros y ventanas (modelo)', () => {
  it('un muro bloqueado no se mueve, ni deja mover sus nudos, ni cambia de longitud, ni se borra', () => {
    const { plan: p0, w } = oneWall();
    const plan = setLocked(p0, { structure: [], walls: [w], openings: [] }, true);
    const { a, b } = plan.walls[w];
    expect(plan.walls[w].locked).toBe(true);
    expect(moveWall(plan, w, { x: 0, y: 50 })).toBe(plan);
    expect(moveNodes(plan, { [a]: { x: -50, y: 0 }, [b]: { x: 400, y: 80 } })).toBe(plan);
    expect(lengthEnd(plan, plan.walls[w])).toBeNull();
    expect(setWallLength(plan, w, 300)).toBe(plan);
    expect(nodeFreedom(plan, a).kind).toBe('fixed');
    expect(nodeDragBlock(plan, a)).toMatch(/muro bloqueado/);
    expect(wallDragBlock(plan, w)).toMatch(/Elemento bloqueado/);
    // Ni el muro ni sus nudos (se lo llevarían) se borran.
    expect(kept(plan, { walls: [w], nodes: [a] })).toMatchObject({ walls: [w], nodes: [a] });
    expect(deleteItems(plan, { walls: [w] }).walls[w]).toBeDefined();
    expect(deleteItems(plan, { nodes: [a] }).walls[w]).toBeDefined();
    // Desbloqueado, vuelve a moverse.
    const open = setLocked(plan, { structure: [], walls: [w], openings: [] }, false);
    expect('locked' in open.walls[w]).toBe(false);
    close(nodePos(moveWall(open, w, { x: 0, y: 50 }), a), 0, 50);
  });

  it('una ventana bloqueada no se mueve ni se borra, y su muro tampoco se mueve', () => {
    const { plan: p0, w, win } = oneWall();
    const plan = setLocked(p0, { structure: [], walls: [], openings: [win] }, true);
    expect(plan.openings[win].locked).toBe(true);
    expect(wallPinned(plan, plan.walls[w])).toBe(true);
    expect(wallDragBlock(plan, w)).toMatch(/ventana bloqueada/);
    expect(moveWall(plan, w, { x: 0, y: 50 })).toBe(plan);
    expect(deleteItems(plan, { openings: [win] }).openings[win]).toBeDefined();
    const p = deleteItems(plan, { walls: [w] });
    expect(p.walls[w]).toBeDefined();
    expect(p.openings[win]).toBeDefined();
  });

  it('el tabique que acaba en una fachada bloqueada se sigue moviendo: su punta se desliza, sin pasar de la ventana', () => {
    const { plan, tab, t, win } = facade();
    const fr = nodeFreedom(plan, t);
    expect(fr.kind).toBe('slide');
    const center = openingCenter(plan, plan.openings[win]);
    const ext = () => ofKind(plan, 'exterior').map((w) => w.id);
    // 50 cm a la derecha: el tabique entero, y la fachada sigue igual (dos mitades en línea, la ventana en su sitio).
    let p = moveWall(plan, tab.id, { x: 50, y: 0 });
    close(nodePos(p, t), 250, 0);
    close(nodePos(p, tab.a === t ? tab.b : tab.a), 250, 300);
    for (const id of ext()) for (const n of [p.walls[id].a, p.walls[id].b]) expect(nodePos(p, n).y).toBeCloseTo(0, 6);
    close(openingCenter(p, p.openings[win]), center.x, center.y);
    // 300 a la derecha: se para, entero, donde empieza la ventana (x = 400).
    p = moveWall(plan, tab.id, { x: 300, y: 0 });
    close(nodePos(p, t), 400, 0);
    close(nodePos(p, tab.a === t ? tab.b : tab.a), 400, 300);
    close(openingCenter(p, p.openings[win]), center.x, center.y);
    // Hacia la izquierda, hasta 1 cm del final de la fachada.
    p = moveWall(plan, tab.id, { x: -500, y: 0 });
    close(nodePos(p, t), 1, 0);
    // Mover el nudo a mano: solo a lo largo de la fachada.
    p = moveNodes(plan, { [t]: { x: 150, y: 40 } });
    close(nodePos(p, t), 150, 0);
    // Se puede arrastrar, pero no borrar.
    expect(wallDragBlock(plan, tab.id)).toBeNull();
    expect(nodeDragBlock(plan, t)).toBeNull();
    expect(deleteItems(plan, { nodes: [t] }).nodes[t]).toBeDefined();
  });

  it('un tabique en diagonal sigue en diagonal al deslizar su punta por el muro bloqueado', () => {
    let plan = addWall(emptyPlan(), free(0, 0), free(600, 0), EXT).plan;
    const f = Object.keys(plan.walls)[0];
    plan = addWall(plan, { kind: 'wall', id: f, point: { x: 200, y: 0 } }, free(500, 300), TAB).plan;
    plan = setLocked(plan, { structure: [], walls: ofKind(plan, 'exterior').map((w) => w.id), openings: [] }, true);
    const tab = ofKind(plan, 'tabique')[0];
    const before = wallFrame(plan, tab).u;
    // En perpendicular al tabique, como al arrastrarlo.
    const p = moveWall(plan, tab.id, { x: 30, y: -30 });
    const after = wallFrame(p, p.walls[tab.id]).u;
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
    const t = [tab.a, tab.b].find((id) => nodePos(plan, id).y === 0)!;
    close(nodePos(p, t), 260, 0);
  });

  it('en la punta de un muro bloqueado, el nudo no se mueve: el tabique unido ahí no se arrastra y cambia de longitud por el otro extremo', () => {
    const { plan: p0, w } = oneWall();
    let plan = setLocked(p0, { structure: [], walls: [w], openings: [] }, true);
    const end = plan.walls[w].b;
    plan = addWall(plan, free(400, 300), { kind: 'node', id: end }, TAB).plan;
    const tab = ofKind(plan, 'tabique')[0];
    expect(tab.b).toBe(end);
    expect(nodeFreedom(plan, end).kind).toBe('fixed');
    expect(wallDragBlock(plan, tab.id)).toMatch(/punta de un muro bloqueado/);
    expect(moveWall(plan, tab.id, { x: 50, y: 0 })).toBe(plan);
    expect(lengthEnd(plan, tab)).toBe('a');
    const p = setWallLength(plan, tab.id, 200);
    close(nodePos(p, tab.a), 400, 200);
    close(nodePos(p, end), 400, 0);
  });

  it('partir un muro bloqueado deja las dos mitades bloqueadas; solo se unen si las dos lo están', () => {
    const { plan: p0, w } = oneWall();
    const plan = setLocked(p0, { structure: [], walls: [w], openings: [] }, true);
    const [p, n] = splitWall(plan, w, { x: 100, y: 0 });
    const halves = Object.values(p.walls);
    expect(halves).toHaveLength(2);
    expect(halves.every((h) => h.locked)).toBe(true);
    expect(canJoinAtNode(p, n)).toBe(true);
    const other = halves.find((h) => h.id !== w)!;
    expect(canJoinAtNode(setLocked(p, { structure: [], walls: [other.id], openings: [] }, false), n)).toBe(false);
  });

  it('se guarda y se lee; en los huecos, solo el de las ventanas', () => {
    const { plan: p0, w, win } = oneWall();
    let plan = setLocked(p0, { structure: [], walls: [w], openings: [win] }, true);
    let door: string;
    [plan, door] = addOpening(plan, { wallId: w, kind: 'abatible', offset: 80, width: 80 });
    const json = JSON.parse(JSON.stringify(plan));
    json.openings[door].locked = true;
    const back = sanitizePlan(json);
    expect(back.walls[w].locked).toBe(true);
    expect(back.openings[win].locked).toBe(true);
    expect('locked' in back.openings[door]).toBe(false);
    json.walls[w].locked = 'sí';
    expect('locked' in sanitizePlan(json).walls[w]).toBe(false);
  });

  it('de la selección se bloquean la estructura, los muros y las ventanas (no las puertas)', () => {
    const { plan: p0, w, win } = oneWall();
    let plan = p0;
    let door: string;
    let pil: string;
    [plan, door] = addOpening(plan, { wallId: w, kind: 'abatible', offset: 80, width: 80 });
    [plan, pil] = addStructure(plan, pillar(100, 100));
    const l = lockableOf(plan, { walls: [w], openings: [win, door], structure: [pil] });
    expect(l).toEqual({ structure: [pil], walls: [w], openings: [win] });
    expect(lockLabel(l)).toBe('Bloquear 1 muro, 1 ventana y 1 elemento de estructura');
    expect(lockLabel({ structure: [], walls: [w, 'x'], openings: [] })).toBe('Bloquear 2 muros');
    expect(allLocked(plan, l)).toBe(false);
    const locked = setLocked(plan, l, true);
    expect(allLocked(locked, l)).toBe(true);
    expect(locked.openings[door].locked).toBeUndefined();
    expect(setLocked(locked, l, true)).toBe(locked);
  });

  it('la detección con «sustituir» respeta los muros bloqueados y no pone otro encima', () => {
    const { plan: p0, w } = oneWall();
    const plan = setLocked(p0, { structure: [], walls: [w], openings: [] }, true);
    const det = {
      walls: [
        // Por encima del bloqueado, y más largo por los dos lados.
        { id: 'd1', a: { x: -100, y: 1 }, b: { x: 600, y: 1 }, thickness: 20, kind: 'exterior' as const },
        { id: 'd2', a: { x: 600, y: 1 }, b: { x: 600, y: 300 }, thickness: 20, kind: 'exterior' as const },
      ],
      openings: [],
    };
    const p = applyDetection(plan, det, new Set(), true);
    expect(p.walls[w]).toMatchObject({ locked: true });
    close(nodePos(p, p.walls[w].a), 0, 0);
    close(nodePos(p, p.walls[w].b), 400, 0);
    // Lo detectado se pone solo fuera del bloqueado, unido a él: de -100 a 0 y de 400 a 600.
    const spans = Object.values(p.walls)
      .filter((x) => x.id !== w && Math.abs(nodePos(p, x.a).y - nodePos(p, x.b).y) < 2)
      .map((x) => [nodePos(p, x.a).x, nodePos(p, x.b).x].sort((m, n) => m - n).map(Math.round));
    expect(spans.sort((m, n) => m[0] - n[0])).toEqual([
      [-100, 0],
      [400, 600],
    ]);
    const { a, b } = p.walls[w];
    expect(Object.values(p.walls).filter((x) => x.id !== w && [x.a, x.b].some((n) => n === a || n === b))).toHaveLength(2);
    // Su ventana se queda.
    expect(Object.values(p.openings).filter((o) => o.wallId === w)).toHaveLength(1);
  });
});

describe('bloquear muros y ventanas (editor)', () => {
  const st = () => useEditor.getState();

  it('Ctrl+Mayús+L bloquea muros y ventanas; Supr no los borra', () => {
    const { plan, w, win } = oneWall();
    useEditor.setState({ doc: { ...st().doc, plan }, selection: emptySelection(), past: [], future: [], notice: null });
    st().select({ walls: [w], openings: [win] });
    st().lockSelection();
    expect(st().doc.plan.walls[w].locked).toBe(true);
    expect(st().doc.plan.openings[win].locked).toBe(true);
    st().deleteSelection();
    expect(st().doc.plan.walls[w]).toBeDefined();
    expect(st().doc.plan.openings[win]).toBeDefined();
    expect(st().notice).toMatch(/2 elementos bloqueados se quedan/);
    // El nudo de un muro bloqueado tampoco.
    st().select({ nodes: [st().doc.plan.walls[w].a] });
    st().deleteSelection();
    expect(st().doc.plan.walls[w]).toBeDefined();
    expect(st().notice).toMatch(/Nudo de un muro bloqueado/);
    st().select({ walls: [w], openings: [win] });
    st().lockSelection();
    expect(st().doc.plan.walls[w].locked).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';
import { addOpening, addWall, deleteItems, emptyPlan, sanitizePlan, scalePlan, upsertRoomTag, type Target, type WallProps } from '../src/model/plan';
import { detectRooms } from '../src/model/rooms';
import { addStructure, areaInside, beamBetween, beamEnds, clipConvex, defaultDrafts, fromDraft, snapStructure, structureAt, structureFootprint, structureName } from '../src/model/structure';
import type { Plan, Structure, Vec } from '../src/model/types';
import { DEFAULT_RULES, runChecks } from '../src/model/checks';
import { measurements } from '../src/model/budget';
import { finishAreas } from '../src/model/finishes';
import { buildModel } from '../src/three/model3d';
import { walkBlocks } from '../src/model/walk';
import { addFurniture } from '../src/model/furniture';

const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

function poly(pts: Vec[], base = emptyPlan()): Plan {
  let p = base;
  let first: string | null = null;
  let prev: Target = free(pts[0].x, pts[0].y);
  for (let i = 1; i <= pts.length; i++) {
    const q = pts[i % pts.length];
    const to: Target = i === pts.length && first ? { kind: 'node', id: first } : free(q.x, q.y);
    const r = addWall(p, prev, to, T);
    p = r.plan;
    first ??= r.startNode;
    prev = { kind: 'node', id: r.endNode };
  }
  return p;
}

const room = () => poly([{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }]);
const put = (plan: Plan, e: Omit<Structure, 'id'>) => addStructure(plan, e)[0];
const pillar = (x: number, y: number, w = 30, d = 30): Omit<Structure, 'id'> => ({ kind: 'pilar', x, y, rotation: 0, width: w, depth: d });
const usable = (p: Plan) => detectRooms(p).rooms[0].area;

describe('estructura: superficie útil', () => {
  it('un pilar exento resta su huella entera', () => {
    expect(usable(put(room(), pillar(200, 150)))).toBeCloseTo(11.31 - 0.09, 6);
  });

  it('un pilar en la esquina solo resta lo que asoma dentro', () => {
    // La esquina interior está en (5, 5): del pilar de -15 a 15 asoman 10 × 10 cm.
    expect(usable(put(room(), pillar(0, 0)))).toBeCloseTo(11.31 - 0.01, 6);
  });

  it('el pilar redondo resta su círculo y la viga no resta nada', () => {
    const round = put(room(), { kind: 'pilar-redondo', x: 200, y: 150, rotation: 0, width: 30, depth: 30 });
    expect(11.31 - usable(round)).toBeCloseTo((Math.PI * 15 * 15) / 10000, 3);
    const beam = put(room(), { kind: 'viga', x: 200, y: 150, rotation: 0, width: 400, depth: 30, drop: 30 });
    expect(usable(beam)).toBeCloseTo(11.31, 6);
  });

  it('la bajante forrada resta su caja', () => {
    const p = put(room(), { kind: 'bajante', x: 30, y: 30, rotation: 0, width: 11, depth: 11, use: 'fecales', box: 25 });
    expect(usable(p)).toBeCloseTo(11.31 - 0.0625, 6);
  });

  it('un pilar en un tabique resta en las dos estancias lo que asoma en cada una', () => {
    let p = room();
    p = addWall(p, free(200, 0), free(200, 300), T).plan;
    const before = detectRooms(p).rooms.reduce((s, r) => s + r.area, 0);
    p = put(p, pillar(200, 150, 40, 40));
    const rooms = detectRooms(p).rooms;
    expect(rooms).toHaveLength(2);
    // 40 × 40 menos el tabique de 10: asoman 15 × 40 a cada lado.
    for (const r of rooms) expect(r.area).toBeCloseTo(before / 2 - 0.06, 6);
  });
});

describe('estructura: imán y huella', () => {
  it('el pilar se centra en el nudo cercano', () => {
    const s = snapStructure(room(), { kind: 'pilar', width: 30, depth: 30 }, { x: 396, y: 6 }, 10);
    expect(s).toMatchObject({ x: 400, y: 0, snap: 'nudo' });
  });

  it('el patinillo se arrima a la cara del muro y, cerca de otro muro, al rincón', () => {
    const wall = snapStructure(room(), { kind: 'patinillo', width: 40, depth: 30 }, { x: 200, y: 24 }, 10);
    expect(wall.snap).toBe('muro');
    expect(wall.y).toBeCloseTo(5 + 15, 6);
    expect(wall.x).toBe(200);
    const corner = snapStructure(room(), { kind: 'patinillo', width: 40, depth: 30 }, { x: 30, y: 22 }, 10);
    expect(corner.snap).toBe('rincón');
    // Contra el muro de arriba (y = 5) y el de la izquierda (x = 5).
    const fp = structureFootprint({ kind: 'patinillo', x: corner.x, y: corner.y, rotation: corner.rotation, width: 40, depth: 30 });
    expect(Math.min(...fp.map((v) => v.x))).toBeCloseTo(5, 6);
    expect(Math.min(...fp.map((v) => v.y))).toBeCloseTo(5, 6);
  });

  it('lejos de los muros queda donde está el cursor', () => {
    expect(snapStructure(room(), { kind: 'bajante', width: 11, depth: 11 }, { x: 200.4, y: 150.6 }, 10)).toMatchObject({ x: 200, y: 151, snap: null });
  });

  it('la viga va de un punto a otro', () => {
    const b = beamBetween({ x: 0, y: 100 }, { x: 0, y: 400 });
    expect(b).toMatchObject({ x: 0, y: 250, width: 300, rotation: 90 });
    const [a, z] = beamEnds(b);
    expect(a.y).toBeCloseTo(100, 6);
    expect(z.y).toBeCloseTo(400, 6);
  });

  it('se pincha por dentro, antes que las vigas', () => {
    let p = put(room(), { kind: 'viga', x: 200, y: 150, rotation: 0, width: 400, depth: 30, drop: 30 });
    p = put(p, pillar(200, 150));
    expect(structureAt(p, { x: 205, y: 150 }, 2)?.kind).toBe('pilar');
    expect(structureAt(p, { x: 100, y: 150 }, 2)?.kind).toBe('viga');
    expect(structureAt(p, { x: 100, y: 150 }, 2, false)).toBeNull();
    expect(structureAt(p, { x: 100, y: 250 }, 2)).toBeNull();
  });

  it('recorta un polígono con otro convexo', () => {
    const sq = (x: number, y: number, s: number): Vec[] => [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }];
    const part = clipConvex(sq(0, 0, 10), sq(5, 5, 10));
    expect(part.length).toBeGreaterThanOrEqual(4);
    expect(areaInside({ id: 'x', ...pillar(10, 10, 10, 10) }, sq(0, 0, 10))).toBeCloseTo(25, 6);
  });

  it('el borrador da las medidas de cada tipo', () => {
    const d = defaultDrafts();
    expect(fromDraft('bajante', { ...d.bajante, boxed: true })).toMatchObject({ width: 11, depth: 11, use: 'fecales', box: 25 });
    expect(fromDraft('viga', d.viga)).toMatchObject({ depth: 30, drop: 30 });
    expect(fromDraft('pilar-redondo', { ...d['pilar-redondo'], width: 40, depth: 10 })).toMatchObject({ width: 40, depth: 40 });
    expect(structureName({ id: 'x', kind: 'bajante', x: 0, y: 0, rotation: 0, width: 11, depth: 11, use: 'pluviales' })).toBe('Bajante de pluviales Ø11 cm');
  });
});

describe('estructura en el plano', () => {
  it('se borra, se escala (las vigas se alargan) y se limpia al leer', () => {
    let p = put(room(), pillar(100, 100));
    p = put(p, { kind: 'viga', x: 200, y: 150, rotation: 0, width: 400, depth: 30, drop: 30 });
    const ids = Object.keys(p.structure);
    expect(Object.keys(deleteItems(p, { structure: [ids[0]] }).structure)).toEqual([ids[1]]);
    const big = scalePlan(p, { x: 0, y: 0 }, 2);
    expect(big.structure[ids[0]]).toMatchObject({ x: 200, y: 200, width: 30 });
    expect(big.structure[ids[1]]).toMatchObject({ x: 400, y: 300, width: 800 });

    const raw = JSON.parse(JSON.stringify(p));
    raw.structure.bad = { id: 'bad', kind: 'columna', x: 0, y: 0 };
    raw.structure.b2 = { id: 'b2', kind: 'bajante', x: 1, y: 2, width: 11, box: 5, use: 'otra' };
    const clean = sanitizePlan(raw);
    expect(Object.keys(clean.structure)).toHaveLength(3);
    expect(clean.structure.b2).toMatchObject({ use: 'fecales', box: 11, rotation: 0 });
    expect(sanitizePlan({ nodes: {} }).structure).toEqual({});
  });

  it('el falso techo se guarda en los acabados de la estancia', () => {
    const raw = { rooms: { r: { id: 'r', x: 0, y: 0, name: 'Baño', use: 'agua', finish: { ceiling: 240, floor: 'porcelanico' } }, q: { id: 'q', x: 0, y: 0, name: '', use: null, finish: { ceiling: -3 } } } };
    const clean = sanitizePlan(raw);
    expect(clean.rooms.r.finish?.ceiling).toBe(240);
    expect(clean.rooms.q.finish).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Avisos, mediciones, 3D y paseo

/** Muro horizontal a la altura y. */
const wallAtY = (p: Plan, y: number) => Object.values(p.walls).find((w) => p.nodes[w.a].y === y && p.nodes[w.b].y === y)!;

describe('estructura: avisos', () => {
  it('pilar en el barrido de una puerta', () => {
    let p = room();
    const top = wallAtY(p, 0);
    const startsLeft = p.nodes[top.a].x === 0;
    [p] = addOpening(p, { wallId: top.id, kind: 'abatible', offset: 200, width: 80, side: startsLeft ? 1 : -1 });
    const ok = runChecks(p).filter((i) => i.kind === 'estructura-puerta');
    expect(ok).toHaveLength(0);
    p = put(p, pillar(200, 40));
    const issues = runChecks(p).filter((i) => i.kind === 'estructura-puerta');
    expect(issues).toHaveLength(1);
    expect(issues[0].title).toBe('Pilar en el paso de una puerta');
    expect(issues[0].target).toEqual({ structure: [Object.keys(p.structure)[0]] });
  });

  it('viga que baja más que el dintel de una ventana', () => {
    let p = room();
    const bottom = wallAtY(p, 300);
    [p] = addOpening(p, { wallId: bottom.id, kind: 'ventana', offset: 200, width: 120 });
    const beam = (drop: number) => put(p, { kind: 'viga', x: 200, y: 300, rotation: 0, width: 400, depth: 30, drop });
    expect(runChecks(beam(30)).filter((i) => i.kind === 'viga-hueco')).toHaveLength(0);
    const issues = runChecks(beam(60)).filter((i) => i.kind === 'viga-hueco');
    expect(issues).toHaveLength(1);
    expect(issues[0].detail).toContain('200 cm');
  });

  it('mueble colgado que choca con una viga y mueble dentro de un pilar', () => {
    let p = put(room(), { kind: 'viga', x: 200, y: 300, rotation: 0, width: 400, depth: 30, drop: 60 });
    [p] = addFurniture(p, { type: 'x', x: 200, y: 277.5, width: 80, depth: 35, height: 70, elevation: 150, rotation: 0 });
    let issues = runChecks(p).filter((i) => i.kind === 'mueble-estructura');
    expect(issues.map((i) => i.title)).toEqual(['Mueble que choca con una viga']);
    p = put(p, pillar(100, 150));
    [p] = addFurniture(p, { type: 'x', x: 110, y: 150, width: 40, depth: 40, height: 80, rotation: 0 });
    issues = runChecks(p).filter((i) => i.kind === 'mueble-estructura');
    expect(issues.map((i) => i.title).sort()).toEqual(['Mueble dentro de un pilar', 'Mueble que choca con una viga']);
    // Con los avisos de muebles apagados, nada.
    expect(runChecks(p, { ...DEFAULT_RULES, furniture: false }).filter((i) => i.kind === 'mueble-estructura')).toHaveLength(0);
  });

  it('avisa si se quita o se mueve algo que había en el estado de partida', () => {
    const ref = put(put(room(), pillar(100, 100)), { kind: 'bajante', x: 30, y: 30, rotation: 0, width: 11, depth: 11, use: 'fecales' });
    const [pid, bid] = Object.keys(ref.structure);
    expect(runChecks(ref, undefined, undefined, undefined, ref).filter((i) => i.kind === 'estructura-cambiada')).toHaveLength(0);
    const cur = { ...deleteItems(ref, { structure: [pid] }) };
    cur.structure = { ...cur.structure, [bid]: { ...cur.structure[bid], x: 60 } };
    const issues = runChecks(cur, undefined, undefined, undefined, ref).filter((i) => i.kind === 'estructura-cambiada');
    expect(issues.map((i) => i.title).sort()).toEqual(['Bajante movida', 'Pilar quitado']);
    expect(issues.find((i) => i.title === 'Pilar quitado')!.detail).toContain('quitarlo necesita proyecto');
  });
});

describe('estructura: mediciones, 3D y paseo', () => {
  it('falso techo en m² y bajantes forradas; las paredes se acaban hasta el falso techo', () => {
    let p = room();
    [p] = upsertRoomTag(p, { x: 200, y: 150, name: 'Baño', use: 'agua', finish: { paint: '#ffffff', ceiling: 240 } });
    p = put(p, { kind: 'bajante', x: 30, y: 30, rotation: 0, width: 11, depth: 11, use: 'fecales', box: 25 });
    const ls = measurements(p, null);
    const room0 = detectRooms(p).rooms[0];
    expect(ls.find((l) => l.key === 'falso-techo')).toMatchObject({ chapter: 'Albañilería', unit: 'm²' });
    expect(ls.find((l) => l.key === 'falso-techo')!.qty).toBeCloseTo(room0.area, 2);
    expect(ls.find((l) => l.key === 'forrado-bajante')).toMatchObject({ unit: 'ud', qty: 1 });
    // Pintura: perímetro útil por 240 cm (no 260).
    expect(finishAreas(p, room0).paint).toBeCloseTo((room0.perimeter * 240) / 10000, 3);
  });

  it('en 3D: pilares de suelo a techo, vigas colgando, falso techo y pilares quitados', () => {
    let p = put(room(), pillar(100, 100));
    p = put(p, { kind: 'viga', x: 200, y: 150, rotation: 0, width: 400, depth: 30, drop: 40 });
    p = put(p, { kind: 'bajante', x: 30, y: 30, rotation: 0, width: 11, depth: 11, use: 'pluviales' });
    [p] = upsertRoomTag(p, { x: 200, y: 150, name: 'Salón', use: 'dia', finish: { ceiling: 250 } });
    const m = buildModel(p, { cut: null });
    const byKind = (k: string) => m.structure.filter((s) => s.kind === k);
    expect(byKind('pilar')[0]).toMatchObject({ z0: 0, z1: 260, length: 30, thickness: 30, round: false });
    expect(byKind('viga')[0]).toMatchObject({ z0: 220, z1: 260, length: 400 });
    expect(byKind('bajante')[0]).toMatchObject({ round: true, length: 11 });
    expect(m.floors[0].ceiling).toBe(250);
    // Cortado a 120 cm, la viga no se ve y el pilar llega al corte.
    const cut = buildModel(p, { cut: 120 });
    expect(cut.structure.find((s) => s.kind === 'viga')).toBeUndefined();
    expect(cut.structure.find((s) => s.kind === 'pilar')!.z1).toBe(120);
    // Con la versión de referencia, el pilar quitado sale como derribado.
    const without = deleteItems(p, { structure: Object.values(p.structure).filter((e) => e.kind === 'pilar').map((e) => e.id) });
    const obras = buildModel(without, { cut: null, ref: p });
    expect(obras.demolished.some((b) => b.length === 30 && b.thickness === 30)).toBe(true);
  });

  it('en el paseo, los pilares no se atraviesan y las vigas sí', () => {
    let p = put(room(), pillar(100, 100));
    p = put(p, { kind: 'viga', x: 200, y: 150, rotation: 0, width: 400, depth: 30, drop: 40 });
    const extra = walkBlocks(p).length - walkBlocks(room()).length;
    expect(extra).toBe(1);
  });
});

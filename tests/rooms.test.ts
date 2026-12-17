import { describe, expect, it } from 'vitest';
import { diffWalls } from '../src/model/diff';
import { addOpening, addWall, deleteItems, emptyPlan, moveWall, upsertRoomTag, type Target, type WallProps } from '../src/model/plan';
import { detectRooms, pointInPolygon, roomAt, summarize } from '../src/model/rooms';
import type { Plan, Vec } from '../src/model/types';
import { useForName } from '../src/model/types';

const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const SEP: WallProps = { thickness: 0, height: 260, kind: 'separacion' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

/** Polígono cerrado de muros. */
function poly(pts: Vec[], props: WallProps | WallProps[] = T, base = emptyPlan()): Plan {
  let p = base;
  let first: string | null = null;
  let prev: Target = free(pts[0].x, pts[0].y);
  for (let i = 1; i <= pts.length; i++) {
    const q = pts[i % pts.length];
    const to: Target = i === pts.length && first ? { kind: 'node', id: first } : free(q.x, q.y);
    const r = addWall(p, prev, to, Array.isArray(props) ? props[i - 1] : props);
    p = r.plan;
    first ??= r.startNode;
    prev = { kind: 'node', id: r.endNode };
  }
  return p;
}

const rect = (w: number, h: number, props?: WallProps | WallProps[]) => poly([{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], props);

describe('detectRooms', () => {
  it('un rectángulo es una estancia; la superficie útil descuenta medio muro por lado', () => {
    const { rooms } = detectRooms(rect(400, 300));
    expect(rooms).toHaveLength(1);
    expect(rooms[0].axisArea).toBeCloseTo(12, 6);
    expect(rooms[0].area).toBeCloseTo(11.31, 6);
    expect(rooms[0].perimeter).toBeCloseTo(1360, 6);
    expect(pointInPolygon(rooms[0].labelAt, rooms[0].inner)).toBe(true);
  });

  it('un tabique de lado a lado la divide en dos', () => {
    const p = addWall(rect(400, 300), free(200, 0), free(200, 300), T).plan;
    const { rooms } = detectRooms(p);
    expect(rooms).toHaveLength(2);
    for (const r of rooms) expect(r.area).toBeCloseTo(5.51, 6);
  });

  it('una separación divide sin restar superficie', () => {
    const p = addWall(rect(400, 300), free(200, 0), free(200, 300), SEP).plan;
    const { rooms } = detectRooms(p);
    expect(rooms).toHaveLength(2);
    for (const r of rooms) expect(r.area).toBeCloseTo(1.95 * 2.9, 6);
  });

  it('un muro suelto dentro de la estancia resta su huella', () => {
    const p = addWall(rect(400, 300), free(200, 0), free(200, 150), T).plan;
    const { rooms } = detectRooms(p);
    expect(rooms).toHaveLength(1);
    expect(rooms[0].area).toBeCloseTo(11.31 - 0.15, 6);
  });

  it('cada lado descuenta la mitad de su propio grosor', () => {
    const ext: WallProps = { thickness: 30, height: 260, kind: 'exterior' };
    const { rooms } = detectRooms(rect(400, 300, [ext, T, T, T]));
    expect(rooms[0].area).toBeCloseTo((390 * 280) / 10000, 6);
  });

  it('calcula estancias en L', () => {
    const p = poly([
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 200 },
      { x: 200, y: 200 },
      { x: 200, y: 400 },
      { x: 0, y: 400 },
    ]);
    const { rooms } = detectRooms(p);
    expect(rooms).toHaveLength(1);
    expect(rooms[0].axisArea).toBeCloseTo(12, 6);
    expect(rooms[0].area).toBeCloseTo(11.21, 6);
  });

  it('asigna las etiquetas a la estancia que las contiene', () => {
    let p = addWall(rect(400, 300), free(200, 0), free(200, 300), T).plan;
    [p] = upsertRoomTag(p, { x: 100, y: 150, name: 'Salón', use: 'dia' });
    let extra: string;
    [p, extra] = upsertRoomTag(p, { x: 120, y: 100, name: 'Otro', use: null });
    let orphan: string;
    [p, orphan] = upsertRoomTag(p, { x: 900, y: 900, name: 'Fuera', use: null });
    const { rooms, orphanTags } = detectRooms(p);
    const left = roomAt(p, { x: 50, y: 50 })!;
    expect(left.name).toBe('Salón');
    expect(left.use).toBe('dia');
    expect(left.labelAt).toEqual({ x: 100, y: 150 });
    expect(left.extraTags).toEqual([extra]);
    expect(orphanTags).toEqual([orphan]);
    expect(rooms.filter((r) => r.name === '')).toHaveLength(1);
  });

  it('suma superficies por uso y deja lo exterior aparte', () => {
    let p = addWall(rect(400, 300), free(200, 0), free(200, 300), T).plan;
    [p] = upsertRoomTag(p, { x: 100, y: 150, name: 'Salón', use: 'dia' });
    [p] = upsertRoomTag(p, { x: 300, y: 150, name: 'Terraza', use: 'exterior' });
    const s = summarize(detectRooms(p).rooms);
    expect(s.byUse.dia).toBeCloseTo(5.51, 6);
    expect(s.exterior).toBeCloseTo(5.51, 6);
    expect(s.interior).toBeCloseTo(5.51, 6);
  });
});

describe('useForName', () => {
  it('reconoce los nombres habituales', () => {
    expect(useForName('Dormitorio 2')).toBe('noche');
    expect(useForName('Salón-cocina-comedor')).toBe('dia');
    expect(useForName('baño suite')).toBe('agua');
    expect(useForName('Sala de juegos')).toBe(null);
  });
});

describe('diffWalls', () => {
  const base = () => addWall(rect(400, 300), free(200, 0), free(200, 300), T);

  it('sin cambios no hay obras', () => {
    const p = base().plan;
    const d = diffWalls(p, p);
    expect([d.demolishedLength, d.addedLength]).toEqual([0, 0]);
  });

  it('quitar un tabique es derribo', () => {
    const r = base();
    const d = diffWalls(r.plan, deleteItems(r.plan, { walls: r.wallIds }));
    expect(d.demolishedLength).toBeCloseTo(300, 6);
    expect(d.addedLength).toBe(0);
  });

  it('abrir una puerta es derribo y cerrarla es muro nuevo', () => {
    const r = base();
    const [withDoor] = addOpening(r.plan, { wallId: r.wallIds[0], kind: 'abatible', offset: 150, width: 80 });
    expect(diffWalls(r.plan, withDoor).demolishedLength).toBeCloseTo(80, 6);
    expect(diffWalls(withDoor, r.plan).addedLength).toBeCloseTo(80, 6);
  });

  it('mover un tabique es derribo y muro nuevo', () => {
    const r = base();
    const moved = moveWall(r.plan, r.wallIds[0], { x: 40, y: 0 });
    const d = diffWalls(r.plan, moved);
    expect(d.demolishedLength).toBeCloseTo(300, 6);
    expect(d.addedLength).toBeCloseTo(300, 6);
  });

  it('las separaciones no cuentan como muro', () => {
    const p = rect(400, 300);
    const withSep = addWall(p, free(200, 0), free(200, 300), SEP).plan;
    const d = diffWalls(p, withSep);
    expect([d.demolishedLength, d.addedLength]).toEqual([0, 0]);
  });
});

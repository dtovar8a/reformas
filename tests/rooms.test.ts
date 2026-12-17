import { describe, expect, it } from 'vitest';
import { diffWalls } from '../src/model/diff';
import { addOpening, addWall, deleteItems, emptyPlan, moveWall, upsertRoomTag, type Target, type WallProps } from '../src/model/plan';
import { detectRooms, opensToOutside, pointInPolygon, roomAt, summarize } from '../src/model/rooms';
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

  it('un muro suelto dentro de la estancia resta su huella desde la cara del muro del que sale', () => {
    const p = addWall(rect(400, 300), free(200, 0), free(200, 150), T).plan;
    const { rooms } = detectRooms(p);
    expect(rooms).toHaveLength(1);
    // 150 cm hasta el eje del muro de arriba, 145 desde su cara, por 10 de grueso.
    expect(rooms[0].area).toBeCloseTo(11.31 - 0.145, 6);
  });

  it('un muro exento dentro de la estancia también resta su huella', () => {
    const p = addWall(rect(400, 300), free(100, 100), free(300, 100), T).plan;
    const { rooms } = detectRooms(p);
    expect(rooms).toHaveLength(1);
    expect(rooms[0].area).toBeCloseTo(11.31 - 0.2, 6);
  });

  it('un pilar resta su huella entera (con el grosor de sus muros)', () => {
    const p = poly([{ x: 185, y: 135 }, { x: 215, y: 135 }, { x: 215, y: 165 }, { x: 185, y: 165 }], T, rect(400, 300));
    const host = roomAt(p, { x: 50, y: 50 })!;
    // 30 × 30 por los ejes; 40 × 40 con los muros.
    expect(host.area).toBeCloseTo(11.31 - 0.16, 6);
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

describe('superficie construida', () => {
  it('es la útil más lo que ocupan los muros, hasta su cara de fuera', () => {
    const r = detectRooms(rect(400, 300));
    expect(r.built).toBeCloseTo(4.1 * 3.1, 6);
    expect(r.rooms[0].area).toBeCloseTo(3.9 * 2.9, 6);
  });

  it('cada muro de fuera cuenta con su grosor', () => {
    const ext: WallProps = { thickness: 30, height: 260, kind: 'exterior' };
    expect(detectRooms(rect(400, 300, [ext, T, T, T])).built).toBeCloseTo(4.1 * 3.2, 6);
  });

  it('los tabiques de dentro cuentan una vez y no cambian la construida', () => {
    const p = addWall(rect(400, 300), free(200, 0), free(200, 300), T).plan;
    const r = detectRooms(p);
    expect(r.built).toBeCloseTo(4.1 * 3.1, 6);
    expect(summarize(r.rooms).interior).toBeCloseTo(2 * 1.9 * 2.9, 6);
  });

  it('en L suma los muros de las esquinas sin repetirlos', () => {
    const p = poly([
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 200 },
      { x: 200, y: 200 },
      { x: 200, y: 400 },
      { x: 0, y: 400 },
    ]);
    // Área por ejes + perímetro × medio grosor + (5 esquinas salientes − 1 entrante) × (medio grosor)².
    expect(detectRooms(p).built).toBeCloseTo((120000 + 1600 * 5 + 4 * 25) / 10000, 6);
  });

  it('no cuenta lo exterior, pero sí el muro que lo separa de la vivienda', () => {
    let p = addWall(rect(400, 300), free(200, 0), free(200, 300), T).plan;
    [p] = upsertRoomTag(p, { x: 300, y: 150, name: 'Terraza', use: 'exterior' });
    expect(detectRooms(p).built).toBeCloseTo(2.1 * 3.1, 6);
  });

  it('un pilar o una isla de muros dentro no la cambian; dos edificios se suman', () => {
    const pillar = poly([{ x: 185, y: 135 }, { x: 215, y: 135 }, { x: 215, y: 165 }, { x: 185, y: 165 }], T, rect(400, 300));
    expect(detectRooms(pillar).built).toBeCloseTo(4.1 * 3.1, 6);
    const two = poly([{ x: 1000, y: 0 }, { x: 1200, y: 0 }, { x: 1200, y: 200 }, { x: 1000, y: 200 }], T, rect(400, 300));
    expect(detectRooms(two).built).toBeCloseTo(4.1 * 3.1 + 2.1 * 2.1, 6);
  });

  it('las separaciones no ocupan nada', () => {
    const p = addWall(rect(400, 300), free(200, 0), free(200, 300), SEP).plan;
    expect(detectRooms(p).built).toBeCloseTo(4.1 * 3.1, 6);
  });
});

describe('opensToOutside', () => {
  it('da afuera el muro de fachada y el que linda con una terraza; no un tabique entre estancias', () => {
    let p = addWall(rect(400, 300), free(200, 0), free(200, 300), T).plan;
    const wallAt = (x: number, y: number) =>
      Object.values(p.walls).find((w) => {
        const a = p.nodes[w.a];
        const b = p.nodes[w.b];
        return Math.min(a.x, b.x) <= x && x <= Math.max(a.x, b.x) && Math.min(a.y, b.y) <= y && y <= Math.max(a.y, b.y);
      })!;
    const offsetAt = (id: string, x: number, y: number) => Math.hypot(x - p.nodes[p.walls[id].a].x, y - p.nodes[p.walls[id].a].y);
    const top = wallAt(100, 0).id;
    const mid = wallAt(200, 150).id;
    expect(opensToOutside(p, top, offsetAt(top, 100, 0))).toBe(true);
    expect(opensToOutside(p, mid, offsetAt(mid, 200, 150))).toBe(false);
    [p] = upsertRoomTag(p, { x: 300, y: 150, name: 'Terraza', use: 'exterior' });
    expect(opensToOutside(p, mid, offsetAt(mid, 200, 150))).toBe(true);
  });

  it('sin estancias, lo decide el tipo de muro', () => {
    const ext: WallProps = { thickness: 25, height: 260, kind: 'exterior' };
    const p1 = addWall(emptyPlan(), free(0, 0), free(400, 0), ext).plan;
    const p2 = addWall(emptyPlan(), free(0, 0), free(400, 0), T).plan;
    expect(opensToOutside(p1, Object.keys(p1.walls)[0], 200)).toBe(true);
    expect(opensToOutside(p2, Object.keys(p2.walls)[0], 200)).toBe(false);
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

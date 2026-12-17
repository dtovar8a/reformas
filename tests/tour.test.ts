import { describe, expect, it } from 'vitest';
import { addOpening, addWall, emptyPlan, nearestWall, openingRange, updateOpening, updateWalls, upsertRoomTag, wallFrame, type Target, type WallProps } from '../src/model/plan';
import { dist, projectOnSegment } from '../src/model/geometry';
import { buildTimeline, planTour, samplePose } from '../src/model/tour';
import { addFurniture } from '../src/model/furniture';
import { pointInPolygon, detectRooms } from '../src/model/rooms';
import type { Plan } from '../src/model/types';

const EXT: WallProps = { thickness: 20, height: 260, kind: 'exterior' };
const TAB: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

function wallAt(p: Plan, x: number, y: number) {
  const hit = nearestWall(p, { x, y }, 5)!;
  return { wallId: hit.wall.id, offset: hit.offset };
}

/**
 * Piso de 900 × 400 en tres estancias: recibidor (x < 300), salón (300–600) y cocina (600–900).
 * Entrada abajo en el recibidor, puerta del recibidor al salón y separación entre salón y cocina.
 */
function flat(opts: { entry?: boolean; trastero?: boolean } = {}): Plan {
  let p = emptyPlan();
  const pts = [free(0, 0), free(900, 0), free(900, 400), free(0, 400), free(0, 0)];
  for (let i = 0; i < 4; i++) p = addWall(p, pts[i], pts[i + 1], EXT).plan;
  p = addWall(p, free(300, 0), free(300, 400), TAB).plan;
  const sep = addWall(p, free(600, 0), free(600, 400), TAB);
  p = updateWalls(sep.plan, sep.wallIds, { kind: 'separacion', thickness: 0 });
  if (opts.trastero) {
    // Un trastero cerrado, sin puerta, en la esquina de la cocina.
    p = addWall(p, free(780, 0), free(780, 120), TAB).plan;
    p = addWall(p, free(780, 120), free(900, 120), TAB).plan;
  }
  let id: string;
  [p, id] = addOpening(p, { ...wallAt(p, 150, 400), kind: 'abatible', width: 90 });
  if (opts.entry !== false) p = updateOpening(p, id, { entry: true });
  [p] = addOpening(p, { ...wallAt(p, 300, 200), kind: 'abatible', width: 80 });
  [p] = upsertRoomTag(p, { x: 150, y: 200, name: 'Recibidor', use: 'paso' });
  [p] = upsertRoomTag(p, { x: 450, y: 200, name: 'Salón', use: 'dia' });
  [p] = upsertRoomTag(p, { x: 700, y: 300, name: 'Cocina', use: 'dia' });
  if (opts.trastero) [p] = upsertRoomTag(p, { x: 840, y: 60, name: 'Trastero', use: 'agua' });
  return p;
}

describe('planTour', () => {
  it('entra por la puerta de entrada y pasa por todas las estancias, con una parada en cada una', () => {
    const p = flat();
    const tour = planTour(p);
    expect(tour.stops.map((s) => s.name)).toEqual(['Recibidor', 'Salón', 'Cocina']);
    expect(tour.unreached).toEqual([]);
    expect(tour.note).toBeNull();
    // Empieza fuera, delante de la puerta (abajo), y acaba en la última parada.
    expect(tour.path[0].y).toBeGreaterThan(400 + 10 + 100);
    expect(Math.abs(tour.path[0].x - 150)).toBeLessThan(1);
    expect(tour.path[tour.path.length - 1]).toEqual(tour.stops[2].at);
    // Cada parada está dentro de su estancia y mira hacia dentro.
    const { rooms } = detectRooms(p);
    for (const s of tour.stops) {
      const r = rooms.find((x) => x.key === s.roomKey)!;
      expect(pointInPolygon(s.at, r.inner)).toBe(true);
      expect(pointInPolygon(s.look, r.inner)).toBe(true);
      expect(tour.path[s.index]).toEqual(s.at);
    }
    // Del recibidor al salón cruza por la puerta del tabique (x = 300, y = 200).
    const crossing = tour.path.findIndex((q, i) => i > 0 && tour.path[i - 1].x < 300 && q.x > 300);
    expect(Math.abs(tour.path[crossing].y - 200)).toBeLessThan(1);
  });

  it('dice qué estancias no tienen paso y, sin entrada marcada, entra por una puerta que dé afuera', () => {
    const tour = planTour(flat({ entry: false, trastero: true }));
    expect(tour.stops.map((s) => s.name)).toEqual(['Recibidor', 'Salón', 'Cocina']);
    expect(tour.unreached).toEqual(['Trastero']);
    expect(tour.path[0].y).toBeGreaterThan(500);
  });

  it('sin puertas a fuera, empieza dentro y lo avisa', () => {
    let p = flat({ entry: false });
    const door = Object.values(p.openings).find((o) => Math.abs(o.offset - 150) < 1 && p.walls[o.wallId].kind === 'exterior')!;
    p = { ...p, openings: Object.fromEntries(Object.entries(p.openings).filter(([id]) => id !== door.id)) };
    const tour = planTour(p);
    expect(tour.note).toMatch(/No hay puerta de entrada/);
    expect(tour.stops[0].name).toBe('Salón');
    expect(tour.stops.map((s) => s.name).sort()).toEqual(['Cocina', 'Recibidor', 'Salón']);
  });

  it('en una estancia estrecha mira a lo largo, no a la pared de enfrente ni de cerca a un mueble alto o a una hoja', () => {
    // Pasillo de 500 × 160 con la entrada en el lado largo (abajo), abriendo hacia fuera.
    let p = emptyPlan();
    const pts = [free(0, 0), free(500, 0), free(500, 160), free(0, 160), free(0, 0)];
    for (let i = 0; i < 4; i++) p = addWall(p, pts[i], pts[i + 1], EXT).plan;
    let id: string;
    [p, id] = addOpening(p, { ...wallAt(p, 200, 160), kind: 'abatible', width: 90, side: -1 });
    p = updateOpening(p, id, { entry: true });
    const [s] = planTour(p).stops;
    expect(Math.abs(s.look.x - s.at.x)).toBeGreaterThan(2 * Math.abs(s.look.y - s.at.y));
    // Hacia el lado con más recorrido (la puerta está a la izquierda del centro), y lejos: el punto al
    // que mira está a 0,6 de lo que se ve de frente.
    expect(s.look.x).toBeGreaterThan(s.at.x);
    expect(dist(s.at, s.look)).toBeGreaterThan(150);
    // Una mesa baja delante no tapa: la vista no cambia.
    const ahead = (k: number) => ({ x: s.at.x + ((s.look.x - s.at.x) / dist(s.at, s.look)) * k, y: 80 });
    const [low] = addFurniture(p, { type: 'mesa-comedor', ...ahead(80), width: 40, depth: 100, height: 75 });
    expect(planTour(low).stops[0]).toEqual(s);
    // Un armario alto que cierra el pasillo delante: se aparta y no lo mira de cerca (de frente se ven
    // más de 150 cm).
    const [tall] = addFurniture(p, { type: 'armario', ...ahead(80), width: 40, depth: 140, height: 200 });
    const blocked = planTour(tall).stops[0];
    expect(dist(blocked.at, blocked.look)).toBeGreaterThan(0.6 * 150);
    expect(Math.abs(blocked.at.x - ahead(80).x)).toBeGreaterThan(20 + 30 - 1);
    // La hoja abierta hacia dentro también tapa, y no se para encima ni pegado a ella.
    const inward = updateOpening(p, id, { side: 1, hinge: 'a' });
    const leaf = planTour(inward).stops[0];
    expect(dist(leaf.at, leaf.look)).toBeGreaterThan(0.6 * 150);
    const o = inward.openings[id];
    const w = inward.walls[o.wallId];
    const f = wallFrame(inward, w);
    const [s0, e0] = openingRange(o);
    const nSide = { x: f.n.x * o.side, y: f.n.y * o.side };
    const hinge = { x: f.a.x + f.u.x * s0 + (nSide.x * w.thickness) / 2, y: f.a.y + f.u.y * s0 + (nSide.y * w.thickness) / 2 };
    const tip = { x: hinge.x + nSide.x * (e0 - s0), y: hinge.y + nSide.y * (e0 - s0) };
    expect(projectOnSegment(leaf.at, hinge, tip).dist).toBeGreaterThan(30 - 1);
  });

  it('no se para encima de un mueble, ni alto ni bajo', () => {
    const p0 = flat();
    const first = planTour(p0).stops[1];
    // Una columna justo donde se pararía al entrar en el salón: fuera de ella y a 15 cm por lo menos.
    const [p] = addFurniture(p0, { type: 'columna-despensa', x: first.at.x, y: first.at.y, width: 60, depth: 60, height: 220 });
    const s = planTour(p).stops[1];
    expect(Math.max(Math.abs(s.at.x - first.at.x), Math.abs(s.at.y - first.at.y))).toBeGreaterThan(30 + 15 - 1);
    // Una mesa baja no tapa la vista, pero tampoco se para encima (a 10 cm por lo menos).
    const [q] = addFurniture(p0, { type: 'mesa-comedor', x: first.at.x, y: first.at.y, width: 100, depth: 100, height: 75 });
    const t = planTour(q).stops[1];
    expect(Math.max(Math.abs(t.at.x - first.at.x), Math.abs(t.at.y - first.at.y))).toBeGreaterThan(50 + 10 - 1);
  });

  it('sin estancias no hay visita', () => {
    expect(planTour(emptyPlan())).toMatchObject({ stops: [], path: [] });
  });
});

describe('buildTimeline', () => {
  it('anda por el camino, se para en cada estancia mirando hacia dentro y gira a los lados', () => {
    const tour = planTour(flat());
    const tl = buildTimeline(tour);
    expect(tl.stopAt).toHaveLength(3);
    expect(tl.stopAt[0]).toBeGreaterThan(0);
    expect(tl.stopAt[1]).toBeGreaterThan(tl.stopAt[0] + 7);
    expect(tl.duration).toBeGreaterThan(tl.stopAt[2] + 7);
    // Al empezar, fuera y mirando a la puerta (hacia arriba: y decreciente).
    const start = samplePose(tl, 0);
    expect(start).toMatchObject({ x: tour.path[0].x, y: tour.path[0].y, stop: -1 });
    expect(Math.sin(start.yaw)).toBeLessThan(-0.9);
    // En cada parada, en su sitio, mirando a su punto y luego girando a un lado.
    tour.stops.forEach((s, i) => {
      const pose = samplePose(tl, tl.stopAt[i] + 0.2);
      expect(pose.stop).toBe(i);
      expect(Math.hypot(pose.x - s.at.x, pose.y - s.at.y)).toBeLessThan(0.01);
      const want = Math.atan2(s.look.y - s.at.y, s.look.x - s.at.x);
      expect(Math.cos(pose.yaw - want)).toBeGreaterThan(0.999);
      const panned = samplePose(tl, tl.stopAt[i] + 0.8 + 1.6);
      expect(Math.abs(Math.cos(panned.yaw - want) - Math.cos((35 * Math.PI) / 180))).toBeLessThan(0.001);
    });
    // Sin saltos: de un instante al siguiente no se mueve ni gira de golpe.
    let prev = samplePose(tl, 0);
    for (let t = 0.05; t < tl.duration; t += 0.05) {
      const pose = samplePose(tl, t);
      expect(Math.hypot(pose.x - prev.x, pose.y - prev.y)).toBeLessThan(10);
      expect(Math.abs(pose.yaw - prev.yaw)).toBeLessThan(0.2);
      prev = pose;
    }
    expect(samplePose(tl, tl.duration + 5)).toMatchObject({ stop: 2 });
  });
});

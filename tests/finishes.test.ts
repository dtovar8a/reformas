import { describe, expect, it } from 'vitest';
import { finishAreas, finishPanels, roomSides } from '../src/model/finishes';
import { addOpening, addWall, emptyPlan, upsertRoomTag, type Target, type WallProps } from '../src/model/plan';
import { detectRooms, roomAt } from '../src/model/rooms';
import { buildModel } from '../src/three/model3d';
import { TILE_FULL, type Plan, type RoomFinish } from '../src/model/types';

const T: WallProps = { thickness: 10, height: 250, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

/** Recinto de 400 × 300 por los ejes (390 × 290 por dentro); muros: arriba, derecha, abajo, izquierda. */
function room(): { plan: Plan; walls: string[] } {
  let plan = emptyPlan();
  const walls: string[] = [];
  const pts = [free(0, 0), free(400, 0), free(400, 300), free(0, 300), free(0, 0)];
  for (let i = 0; i < 4; i++) {
    const r = addWall(plan, pts[i], i === 3 ? { kind: 'node', id: Object.values(plan.nodes).find((n) => n.x === 0 && n.y === 0)!.id } : pts[i + 1], T);
    plan = r.plan;
    walls.push(...r.wallIds);
  }
  return { plan, walls };
}
const withFinish = (p: Plan, finish: RoomFinish) => upsertRoomTag(p, { x: 200, y: 150, name: 'Baño', use: 'agua', finish })[0];

describe('acabados', () => {
  it('los lados de la estancia van por la cara de dentro de los muros', () => {
    const { plan } = room();
    const sides = roomSides(plan, roomAt(plan, { x: 200, y: 150 })!);
    expect(sides).toHaveLength(4);
    expect(sides.map((s) => Math.round(s.length)).sort()).toEqual([290, 290, 390, 390]);
  });

  it('la pintura cubre las paredes sin los huecos; la ventana deja antepecho y dintel', () => {
    const { plan, walls } = room();
    let p = withFinish(plan, { paint: '#ffffff' });
    // Puerta de 80 × 210 y ventana de 100 de 90 a 210 (muros de 250).
    [p] = addOpening(p, { wallId: walls[0], kind: 'abatible', offset: 100, width: 80 });
    [p] = addOpening(p, { wallId: walls[2], kind: 'ventana', offset: 200, width: 100 });
    const r = roomAt(p, { x: 200, y: 150 })!;
    const a = finishAreas(p, r);
    const wallsArea = (2 * 390 + 2 * 290) * 250;
    const door = 80 * 210;
    const win = 100 * (p.openings[Object.keys(p.openings)[1]].head - 90);
    expect(a.paint).toBeCloseTo((wallsArea - door - win) / 10000, 6);
    expect(a.tile).toBe(0);
    // Sin suelo puesto no hay rodapié.
    expect(a.skirting).toBe(0);
  });

  it('el alicatado ocupa hasta su altura y la pintura el resto; rodapié sin las puertas', () => {
    const { plan, walls } = room();
    let p = withFinish(plan, { paint: '#ffffff', tile: 120, floor: 'porcelanico' });
    [p] = addOpening(p, { wallId: walls[0], kind: 'abatible', offset: 100, width: 80 });
    const r = roomAt(p, { x: 200, y: 150 })!;
    const a = finishAreas(p, r);
    const per = 2 * 390 + 2 * 290;
    expect(a.tile).toBeCloseTo((per * 120 - 80 * 120) / 10000, 6);
    // Sobre la puerta (de 210 a 250) solo hay pintura: 80 × 40.
    expect(a.paint).toBeCloseTo(((per - 80) * 130 + 80 * 40) / 10000, 6);
    // Alicatado: sin rodapié.
    expect(a.skirting).toBe(0);
    const p2 = withFinish(plan, { floor: 'tarima' });
    let q = p2;
    [q] = addOpening(q, { wallId: walls[0], kind: 'abatible', offset: 100, width: 80 });
    expect(finishAreas(q, roomAt(q, { x: 200, y: 150 })!).skirting).toBeCloseTo((per - 80) / 100, 6);
  });

  it('alicatado hasta el techo: toda la pared', () => {
    const p = withFinish(room().plan, { tile: TILE_FULL });
    const a = finishAreas(p, roomAt(p, { x: 200, y: 150 })!);
    expect(a.tile).toBeCloseTo(((2 * 390 + 2 * 290) * 250) / 10000, 6);
  });

  it('en 3D el suelo lleva su color y las paredes, sus paños por dentro (con muros bajos, recortados)', () => {
    const p = withFinish(room().plan, { floor: 'tarima', floorColor: '#aa7744', paint: '#ddeeff' });
    const m = buildModel(p, { cut: null });
    expect(m.floors[0].color).toBe('#aa7744');
    expect(m.finishes).toHaveLength(4);
    expect(m.finishes.every((f) => f.color === '#ddeeff' && f.z1 === 250)).toBe(true);
    // Por dentro: el paño de la pared de arriba está en y > 5 (cara de dentro).
    const top = m.finishes.find((f) => Math.abs(f.u.y) < 1e-9 && f.c.y < 150)!;
    expect(top.c.y).toBeGreaterThan(5);
    expect(top.c.y).toBeLessThan(6);
    expect(buildModel(p, { cut: 120 }).finishes.every((f) => f.z1 === 120)).toBe(true);
    // Sin acabados: los colores de las zonas.
    const off = buildModel(p, { cut: null, finishes: false });
    expect(off.floors[0].color).toBeUndefined();
    expect(off.finishes).toHaveLength(0);
  });

  it('las separaciones no tienen pared que pintar', () => {
    let p = room().plan;
    p = addWall(p, free(200, 0), free(200, 300), { thickness: 0, height: 250, kind: 'separacion' }).plan;
    p = withFinish(p, { paint: '#ffffff' });
    const r = roomAt(p, { x: 100, y: 150 }) ?? detectRooms(p).rooms[0];
    const panels = finishPanels(p, { ...r, finish: { paint: '#ffffff' } });
    // Tres lados con muro (el de la separación no cuenta).
    expect(new Set(panels.map((x) => x.wallId)).size).toBe(3);
  });
});

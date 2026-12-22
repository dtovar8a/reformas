import { describe, expect, it } from 'vitest';
import { addOpening, addWall, emptyPlan, nearestWall, updateOpening, updateWalls, upsertRoomTag, type Target, type WallProps } from '../src/model/plan';
import { addFurniture } from '../src/model/furniture';
import { blocksWalk, collide, keysInput, MAX_PITCH, NO_INPUT, placeAt, RADIUS, SPEED, stepWalk, TILT, tiltPitch, TURN, walkBlocks, walkSetup, type WalkInput, type WalkState } from '../src/model/walk';
import type { Plan } from '../src/model/types';

const EXT: WallProps = { thickness: 20, height: 260, kind: 'exterior' };
const TAB: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

function wallAt(p: Plan, x: number, y: number) {
  const hit = nearestWall(p, { x, y }, 5)!;
  return { wallId: hit.wall.id, offset: hit.offset };
}

/**
 * Piso de 900 × 400 (caras interiores de 10 a 890 y de 10 a 390) en tres estancias: recibidor
 * (x < 300), salón (300–600) y cocina (600–900). Entrada abajo en el recibidor, puerta de 80 del
 * recibidor al salón (y de 160 a 240) y separación entre salón y cocina.
 */
function flat(): Plan {
  let p = emptyPlan();
  const pts = [free(0, 0), free(900, 0), free(900, 400), free(0, 400), free(0, 0)];
  for (let i = 0; i < 4; i++) p = addWall(p, pts[i], pts[i + 1], EXT).plan;
  p = addWall(p, free(300, 0), free(300, 400), TAB).plan;
  const sep = addWall(p, free(600, 0), free(600, 400), TAB);
  p = updateWalls(sep.plan, sep.wallIds, { kind: 'separacion', thickness: 0 });
  let id: string;
  [p, id] = addOpening(p, { ...wallAt(p, 150, 400), kind: 'abatible', width: 90 });
  p = updateOpening(p, id, { entry: true });
  [p] = addOpening(p, { ...wallAt(p, 300, 200), kind: 'abatible', width: 80 });
  [p] = upsertRoomTag(p, { x: 150, y: 200, name: 'Recibidor', use: 'paso' });
  [p] = upsertRoomTag(p, { x: 450, y: 200, name: 'Salón', use: 'dia' });
  [p] = upsertRoomTag(p, { x: 700, y: 300, name: 'Cocina', use: 'dia' });
  return p;
}

/** Anda `secs` segundos con lo pedido, a 60 pasos por segundo. */
function walk(p: Plan, s: Partial<WalkState> & Pick<WalkState, 'pos'>, input: Partial<WalkInput>, secs: number): WalkState {
  const blocks = walkBlocks(p);
  let st: WalkState = { yaw: 0, vel: { x: 0, y: 0 }, ...s };
  for (let i = 0; i < Math.round(secs * 60); i++) st = stepWalk(blocks, st, { ...NO_INPUT, ...input }, 1 / 60);
  return st;
}

const deg = (d: number) => (d * Math.PI) / 180;

describe('paseo libre', () => {
  it('cruza las puertas y las separaciones y se para en la pared del fondo, sin atravesarla', () => {
    // Del recibidor hacia la derecha, por el centro de la puerta del tabique: salón, cocina y pared.
    const st = walk(flat(), { pos: { x: 150, y: 200 } }, { forward: 1 }, 7);
    expect(st.pos.x).toBeCloseTo(890 - RADIUS, 1);
    expect(st.pos.y).toBeCloseTo(200, 1);
    expect(Math.hypot(st.vel.x, st.vel.y)).toBeLessThan(1);
  });

  it('un tabique sin puerta lo para; al andar contra una pared en diagonal, se desliza a lo largo', () => {
    const p = flat();
    expect(walk(p, { pos: { x: 150, y: 60 } }, { forward: 1 }, 3).pos.x).toBeCloseTo(295 - RADIUS, 1);
    const slide = walk(p, { pos: { x: 450, y: 100 }, yaw: deg(-70) }, { forward: 1 }, 2);
    expect(slide.pos.y).toBeCloseTo(10 + RADIUS, 1);
    expect(slide.pos.x).toBeGreaterThan(450 + 50);
  });

  it('no atraviesa la hoja abierta de una puerta', () => {
    const p = flat();
    const door = Object.values(p.openings).find((o) => p.walls[o.wallId].kind === 'tabique')!;
    // La hoja sale del tabique hacia un lado, desde una jamba: andando pegado a esa jamba, choca.
    const blocks = walkBlocks(p);
    const leaf = blocks.find((b) => b.kind === 'leaf' && Math.abs(b.c.x - 300) < 100)!;
    const side = Math.sign(leaf.c.x - 300);
    const jambY = leaf.c.y;
    expect(Math.abs(Math.abs(jambY - 200) - 38)).toBeLessThan(0.5);
    const st = walk(p, { pos: { x: 300 + side * 60, y: jambY + Math.sign(200 - jambY) * -60 }, yaw: Math.sign(200 - jambY) > 0 ? deg(90) : deg(-90) }, { forward: 1 }, 2);
    // Se queda a RADIUS de la hoja (por el lado de donde venía), no pasa al otro lado.
    expect(Math.abs(st.pos.y - jambY)).toBeCloseTo(2 + RADIUS, 1);
    expect(Math.sign(st.pos.y - jambY)).toBe(-Math.sign(200 - jambY));
    expect(door.width).toBe(80);
  });

  it('si queda metido en algo, sale lo justo y no sale disparado', () => {
    const p = flat();
    const blocks = walkBlocks(p);
    // A 5 cm de la cara de dentro del muro de arriba (y = 10): se mete 17 cm en él.
    let st: WalkState = { pos: { x: 450, y: 15 }, yaw: 0, vel: { x: 0, y: 0 } };
    st = stepWalk(blocks, st, NO_INPUT, 1 / 60);
    expect(st.pos.y).toBeCloseTo(10 + RADIUS, 6);
    expect(Math.hypot(st.vel.x, st.vel.y)).toBe(0);
    for (let i = 0; i < 90; i++) st = stepWalk(blocks, st, NO_INPUT, 1 / 60);
    expect(st.pos).toEqual({ x: 450, y: 10 + RADIUS });
  });

  it('chocan los muebles de suelo y a la altura del cuerpo; las alfombras y una lámpara de techo, no', () => {
    expect(blocksWalk({ elevation: 0, height: 75 })).toBe(true); // mesa
    expect(blocksWalk({ elevation: 150, height: 70 })).toBe(true); // mueble alto de cocina
    expect(blocksWalk({ elevation: 0, height: 1 })).toBe(false); // alfombra
    expect(blocksWalk({ elevation: 175, height: 60 })).toBe(false); // lámpara de techo
    let p = flat();
    [p] = addFurniture(p, { type: 'mesa-comedor', x: 450, y: 200, width: 160, depth: 90, height: 75 });
    [p] = addFurniture(p, { type: 'alfombra', x: 450, y: 320, width: 200, depth: 100, height: 1 });
    // Contra la mesa, se para a RADIUS de su borde; por encima de la alfombra, pasa.
    expect(walk(p, { pos: { x: 320, y: 200 } }, { forward: 1 }, 2).pos.x).toBeCloseTo(370 - RADIUS, 1);
    expect(walk(p, { pos: { x: 320, y: 320 } }, { forward: 1 }, 2).pos.x).toBeGreaterThan(500);
    // Si cae dentro de la mesa, sale por el lado más cercano.
    expect(collide(walkBlocks(p), { x: 450, y: 230 })).toEqual({ x: 450, y: 245 + RADIUS });
  });

  it('va de lado a la derecha, gira con las flechas y arranca y frena con suavidad', () => {
    const p = flat();
    const side = walk(p, { pos: { x: 450, y: 150 } }, { strafe: 1 }, 0.7);
    expect(side.pos.y).toBeGreaterThan(200);
    expect(Math.abs(side.pos.x - 450)).toBeLessThan(0.01);
    expect(walk(p, { pos: { x: 450, y: 200 } }, { turn: 1 }, 0.9).yaw).toBeCloseTo(TURN * 0.9, 6);
    const first = walk(p, { pos: { x: 450, y: 200 } }, { forward: 1 }, 1 / 60);
    expect(Math.hypot(first.vel.x, first.vel.y)).toBeLessThan(SPEED / 3);
    const cruising = walk(p, { pos: { x: 330, y: 200 } }, { forward: 1 }, 0.8);
    expect(cruising.vel.x).toBeCloseTo(SPEED, 0);
    const run = walk(p, { pos: { x: 330, y: 200 } }, { forward: 1, run: true }, 0.6);
    expect(run.vel.x).toBeGreaterThan(SPEED * 2);
    const stopped = walk(p, cruising, {}, 0.6);
    expect(stopped.vel).toEqual({ x: 0, y: 0 });
    expect(stopped.pos.x - cruising.pos.x).toBeLessThan(25);
  });

  it('con Ctrl, las flechas ← → van de lado y ↑ ↓ suben o bajan la mirada sin moverse', () => {
    const keys = (...k: string[]) => keysInput(new Set(k));
    // Sin Ctrl: ↑ ↓ andan y ← → giran.
    expect(keys('arrowup')).toEqual({ input: { forward: 1, strafe: 0, turn: 0, run: false }, tilt: 0 });
    expect(keys('arrowright').input.turn).toBe(1);
    expect(keys('arrowleft').input.turn).toBe(-1);
    // Con Ctrl: → a la derecha y ← a la izquierda, sin girar.
    expect(keys('control', 'arrowright')).toEqual({ input: { forward: 0, strafe: 1, turn: 0, run: false }, tilt: 0 });
    expect(keys('control', 'arrowleft').input).toEqual({ forward: 0, strafe: -1, turn: 0, run: false });
    // Con Ctrl: ↑ mira arriba y ↓ abajo, sin andar; Mayús sigue corriendo y W S A D siguen andando.
    expect(keys('control', 'arrowup')).toEqual({ input: NO_INPUT, tilt: 1 });
    expect(keys('control', 'arrowdown')).toEqual({ input: NO_INPUT, tilt: -1 });
    expect(keys('control', 'shift', 'arrowright').input).toEqual({ forward: 0, strafe: 1, turn: 0, run: true });
    expect(keys('control', 'w', 'arrowup')).toEqual({ input: { forward: 1, strafe: 0, turn: 0, run: false }, tilt: 1 });
    // Ctrl sola no hace nada.
    expect(keys('control')).toEqual({ input: NO_INPUT, tilt: 0 });
    // El mando táctil se suma y no pasa de 1.
    expect(keysInput(new Set(['control', 'arrowright']), { x: 0.6, y: -0.5 }).input).toEqual({ forward: 0.5, strafe: 1, turn: 0, run: false });

    // La mirada sube y baja a su ritmo, hasta el techo o el suelo (no da la vuelta).
    expect(tiltPitch(0, 1, 0.5)).toBeCloseTo(TILT * 0.5, 6);
    expect(tiltPitch(0, -1, 0.5)).toBeCloseTo(-TILT * 0.5, 6);
    expect(tiltPitch(0, 1, 10)).toBe(MAX_PITCH);
    expect(tiltPitch(0, -1, 10)).toBe(-MAX_PITCH);
    expect(tiltPitch(0.3, 0, 1)).toBe(0.3);
    // Y quien pasea no se mueve al mirar arriba o abajo.
    const still = walk(flat(), { pos: { x: 450, y: 200 } }, keys('control', 'arrowup').input, 0.8);
    expect(still.pos).toEqual({ x: 450, y: 200 });
    expect(still.yaw).toBe(0);
  });

  it('empieza donde para la visita al entrar (o en la estancia elegida) y salta a cada estancia', () => {
    const p = flat();
    const setup = walkSetup(p);
    expect(setup.places.map((q) => q.name)).toEqual(['Recibidor', 'Salón', 'Cocina']);
    expect(setup.start).toEqual(setup.places[0].pose);
    for (const q of setup.places) {
      expect(placeAt(setup.places, q.pose.at)?.name).toBe(q.name);
      expect(collide(setup.blocks, q.pose.at)).toEqual(q.pose.at);
    }
    expect(walkSetup(p, { x: 750, y: 200 }).start).toEqual(setup.places[2].pose);
    expect(placeAt(setup.places, { x: 2000, y: 200 })).toBeNull();
    expect(walkSetup(emptyPlan()).start).toBeNull();
  });
});

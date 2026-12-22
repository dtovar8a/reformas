// Paseo libre en primera persona: lo que no se puede atravesar (muros, salvo por sus puertas, pasos y
// balconeras; las hojas abiertas y los muebles de suelo) y cómo se mueve quien pasea, que choca con
// ello y se desliza a lo largo. También dónde empieza el paseo y dónde se pone al saltar a una
// estancia. Todo en cm y en el plano (y hacia abajo); los giros, en radianes (atan2(dy, dx)).

import { add, dist, mul } from './geometry';
import { doorAngle, doorClosed, hasLeaf } from './doors';
import { furnitureAxes } from './furniture';
import { openingRange, wallFrame } from './plan';
import { detectRooms, pointInPolygon, type Room } from './rooms';
import { footprintSize, onFloor } from './structure';
import { planTour, tourRoomName } from './tour';
import { DOOR_KINDS, isSeparator, type Furniture, type Plan, type Vec } from './types';

/** Medio ancho de quien pasea: no se acerca más a una pared o a un mueble. */
export const RADIUS = 22;
/** Velocidad al andar (cm/s), cuánto más rápido al correr y velocidad de giro con las flechas. */
export const SPEED = 140;
export const RUN = 2.2;
export const TURN = (100 * Math.PI) / 180;
/** Cuánto tarda en llegar a la velocidad (o en pararse), en segundos. */
const EASE = 0.12;
/** Lo más que avanza de una vez al comprobar los choques, para no saltarse un tabique fino. */
const SUBSTEP = 8;

/** Caja en planta: centro, ejes (unitarios) y medio ancho y medio fondo a lo largo de ellos. */
export interface Block {
  kind: 'wall' | 'leaf' | 'furniture';
  c: Vec;
  ux: Vec;
  uy: Vec;
  hw: number;
  hd: number;
}

/**
 * ¿Choca un mueble al andar? Los que están en el suelo o a la altura del cuerpo (hasta 170 cm), menos
 * las alfombras y lo que apenas levanta del suelo.
 */
export const blocksWalk = (f: Pick<Furniture, 'elevation' | 'height'>): boolean => f.elevation < 170 && f.elevation + f.height > 15;

/**
 * Lo que no se puede atravesar: los muros en cajas, con sus puertas, pasos y balconeras abiertos (las
 * separaciones no son muro), las hojas de las puertas en la posición en que estén (abierta,
 * entreabierta o cerrada: una puerta cerrada no deja pasar) y los muebles que chocan.
 */
export function walkBlocks(plan: Plan): Block[] {
  const out: Block[] = [];
  const piece = (a: Vec, u: Vec, n: Vec, from: number, to: number, half: number) => {
    if (to - from < 0.5) return;
    out.push({ kind: 'wall', c: add(a, mul(u, (from + to) / 2)), ux: u, uy: n, hw: (to - from) / 2, hd: half });
  };
  for (const w of Object.values(plan.walls)) {
    if (isSeparator(w)) continue;
    const f = wallFrame(plan, w);
    if (f.length < 0.5) continue;
    const half = w.thickness / 2;
    const gaps = Object.values(plan.openings)
      .filter((o) => o.wallId === w.id && (DOOR_KINDS.includes(o.kind) || o.kind === 'balconera'))
      .map((o) => openingRange(o).map((t) => Math.max(0, Math.min(f.length, t))) as [number, number])
      .sort((p, q) => p[0] - q[0]);
    // Los tramos macizos entre huecos; en los nudos, medio grueso más, para cerrar las esquinas.
    let from = -half;
    for (const [s, e] of gaps) {
      piece(f.a, f.u, f.n, from, s, half);
      from = Math.max(from, e);
    }
    piece(f.a, f.u, f.n, from, f.length + half, half);
  }
  for (const o of Object.values(plan.openings)) {
    if (!hasLeaf(o.kind)) continue;
    const w = plan.walls[o.wallId];
    if (!w) continue;
    const f = wallFrame(plan, w);
    const [s, e] = openingRange(o).map((t) => Math.max(0, Math.min(f.length, t)));
    const nSide = mul(f.n, o.side);
    const t = (doorAngle(o) * Math.PI) / 180;
    // Hoja abatible desde su jamba hacia `along`, girada t desde el hueco hacia el lado de apertura,
    // como en 3D: gira por la arista de la cara del muro y su grueso queda hacia el hueco.
    const swing = (at: number, along: Vec, len: number) => {
      const root = add(add(f.a, mul(f.u, at)), mul(nSide, w.thickness / 2));
      const dir = add(mul(along, Math.cos(t)), mul(nSide, Math.sin(t)));
      const face = add(mul(nSide, Math.cos(t)), mul(along, -Math.sin(t)));
      out.push({ kind: 'leaf', c: add(add(root, mul(dir, len / 2)), mul(face, -2)), ux: { x: -dir.y, y: dir.x }, uy: dir, hw: 2, hd: len / 2 });
    };
    if (o.kind === 'abatible') swing(o.hinge === 'a' ? s : e, o.hinge === 'a' ? f.u : mul(f.u, -1), e - s);
    else if (o.kind === 'doble') {
      swing(s, f.u, (e - s) / 2);
      swing(e, mul(f.u, -1), (e - s) / 2);
    } else if (doorClosed(o) > 0) {
      // Corredera o empotrada cerrada (o a medias): la hoja tapa el hueco, o la mitad del lado de las bisagras.
      const len = (e - s) * doorClosed(o);
      const from = o.hinge === 'a' ? s : e - len;
      out.push({ kind: 'leaf', c: add(f.a, mul(f.u, from + len / 2)), ux: f.u, uy: f.n, hw: len / 2, hd: w.thickness / 2 });
    }
  }
  for (const m of Object.values(plan.furniture)) {
    if (!blocksWalk(m)) continue;
    const { ux, uy } = furnitureAxes(m.rotation);
    out.push({ kind: 'furniture', c: { x: m.x, y: m.y }, ux, uy, hw: m.width / 2, hd: m.depth / 2 });
  }
  // Pilares, bajantes y patinillos, como muro (los redondos, en su cuadrado).
  for (const e of Object.values(plan.structure)) {
    if (!onFloor(e)) continue;
    const { ux, uy } = furnitureAxes(e.rotation);
    const sz = footprintSize(e);
    out.push({ kind: 'wall', c: { x: e.x, y: e.y }, ux, uy, hw: sz.width / 2, hd: sz.depth / 2 });
  }
  return out;
}

/**
 * Lo más cerca de p donde cabe quien pasea: lo separa de cada caja hasta `r` (si está dentro de una,
 * lo saca por el lado más cercano). Unas pocas pasadas, para los rincones entre dos cajas.
 */
export function collide(blocks: Block[], p: Vec, r = RADIUS): Vec {
  let x = p.x;
  let y = p.y;
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const b of blocks) {
      const dx = x - b.c.x;
      const dy = y - b.c.y;
      const lx = dx * b.ux.x + dy * b.ux.y;
      const ly = dx * b.uy.x + dy * b.uy.y;
      if (Math.abs(lx) >= b.hw + r || Math.abs(ly) >= b.hd + r) continue;
      const ox = lx - Math.max(-b.hw, Math.min(b.hw, lx));
      const oy = ly - Math.max(-b.hd, Math.min(b.hd, ly));
      const d = Math.hypot(ox, oy);
      let px: number;
      let py: number;
      if (d > 1e-9) {
        if (d >= r - 1e-9) continue;
        px = (ox / d) * (r - d);
        py = (oy / d) * (r - d);
      } else {
        // Dentro: sale por el lado más cercano.
        const fx = b.hw - Math.abs(lx);
        const fy = b.hd - Math.abs(ly);
        if (fx < fy) {
          px = (lx < 0 ? -1 : 1) * (fx + r);
          py = 0;
        } else {
          px = 0;
          py = (ly < 0 ? -1 : 1) * (fy + r);
        }
      }
      x += px * b.ux.x + py * b.uy.x;
      y += px * b.ux.y + py * b.uy.y;
      moved = true;
    }
    if (!moved) break;
  }
  return { x, y };
}

export interface WalkState {
  pos: Vec;
  yaw: number;
  /** Velocidad en el plano, en cm/s. */
  vel: Vec;
}

/** Lo que pide quien pasea, de −1 a 1: avanzar (o retroceder), ir de lado (a la derecha) y girar. */
export interface WalkInput {
  forward: number;
  strafe: number;
  turn: number;
  run: boolean;
}

export const NO_INPUT: WalkInput = { forward: 0, strafe: 0, turn: 0, run: false };

/** Hasta dónde se mira arriba y abajo (en radianes) y lo rápido que sube o baja la mirada con Ctrl+↑ ↓. */
export const MAX_PITCH = (55 * Math.PI) / 180;
export const TILT = (60 * Math.PI) / 180;

/**
 * Lo que piden las teclas pulsadas (en minúscula, como las da KeyboardEvent.key: 'w', 'arrowup',
 * 'shift', 'control'…) y el mando táctil (x a la derecha e y hacia abajo, hasta 1). W S y ↑ ↓ andan,
 * A D van de lado, ← → giran y Mayús corre. Con Ctrl, las flechas cambian: ← → van de lado y ↑ ↓ suben
 * o bajan la mirada sin moverse, como quien se queda quieto y mira al techo o al suelo (tilt: 1 arriba,
 * −1 abajo).
 */
export function keysInput(keys: ReadonlySet<string>, stick: Vec | null = null): { input: WalkInput; tilt: number } {
  const has = (k: string) => keys.has(k);
  const axis = (plus: boolean, minus: boolean) => (plus ? 1 : 0) - (minus ? 1 : 0);
  const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
  const ctrl = has('control');
  const [up, down, left, right] = ['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].map(has);
  return {
    input: {
      forward: clamp1(axis(has('w') || (!ctrl && up), has('s') || (!ctrl && down)) - (stick?.y ?? 0)),
      strafe: clamp1(axis(has('d') || (ctrl && right), has('a') || (ctrl && left)) + (stick?.x ?? 0)),
      turn: ctrl ? 0 : axis(right, left),
      run: has('shift'),
    },
    tilt: ctrl ? axis(up, down) : 0,
  };
}

/** Sube (tilt 1) o baja (−1) la mirada durante dt segundos, sin pasar de MAX_PITCH. */
export const tiltPitch = (pitch: number, tilt: number, dt: number): number => Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch + tilt * TILT * dt));

/** Hacia delante y hacia la derecha de quien mira con el giro yaw. */
export const facing = (yaw: number): { f: Vec; r: Vec } => ({ f: { x: Math.cos(yaw), y: Math.sin(yaw) }, r: { x: -Math.sin(yaw), y: Math.cos(yaw) } });

/**
 * Un paso de dt segundos: gira, acelera o frena con suavidad hacia la velocidad pedida y avanza
 * chocando con las cajas (se desliza a lo largo de una pared en vez de pararse en seco).
 */
export function stepWalk(blocks: Block[], s: WalkState, input: WalkInput, dt: number): WalkState {
  const yaw = s.yaw + input.turn * TURN * dt;
  const { f, r } = facing(yaw);
  let tx = f.x * input.forward + r.x * input.strafe;
  let ty = f.y * input.forward + r.y * input.strafe;
  const len = Math.hypot(tx, ty);
  if (len > 1) {
    tx /= len;
    ty /= len;
  }
  const speed = SPEED * (input.run ? RUN : 1);
  const k = Math.min(1, dt / EASE);
  let vel = { x: s.vel.x + (tx * speed - s.vel.x) * k, y: s.vel.y + (ty * speed - s.vel.y) * k };
  if (len === 0 && Math.hypot(vel.x, vel.y) < 2) vel = { x: 0, y: 0 };
  const dx = vel.x * dt;
  const dy = vel.y * dt;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / SUBSTEP));
  let pos = s.pos;
  for (let i = 0; i < n; i++) pos = collide(blocks, { x: pos.x + dx / n, y: pos.y + dy / n });
  // Si una pared lo ha parado, la velocidad que queda es la que de verdad ha llevado; pero lo que un
  // choque le empuja para separarlo no es velocidad (si no, quieto junto a una pared se iría deslizando).
  if (dt > 0) {
    const real = { x: (pos.x - s.pos.x) / dt, y: (pos.y - s.pos.y) / dt };
    const top = Math.hypot(vel.x, vel.y);
    const m = Math.hypot(real.x, real.y);
    vel = m > top ? (top > 0 ? { x: (real.x / m) * top, y: (real.y / m) * top } : { x: 0, y: 0 }) : real;
  }
  if (len === 0 && Math.hypot(vel.x, vel.y) < 2) vel = { x: 0, y: 0 };
  return { pos, yaw, vel };
}

// ---------------------------------------------------------------------------
// Dónde empieza y a dónde se salta

export interface WalkPose {
  at: Vec;
  yaw: number;
}

export interface WalkPlace {
  key: string;
  name: string;
  /** Contorno por los ejes de los muros, para saber en qué estancia está. */
  polygon: Vec[];
  pose: WalkPose;
}

export interface WalkSetup {
  places: WalkPlace[];
  /** Dónde empieza: en la estancia elegida o, si no, nada más entrar por la puerta de entrada. */
  start: WalkPose | null;
  blocks: Block[];
}

const angle = (from: Vec, to: Vec) => Math.atan2(to.y - from.y, to.x - from.x);

/**
 * Las estancias del plano con el sitio en que se pone al saltar a cada una: donde se para la visita
 * guiada (cerca de la puerta, mirando hacia donde más se ve) o, en las que la visita no alcanza, el
 * punto más holgado mirando a la esquina más lejana. Las de la visita van primero y en su orden.
 */
export function walkSetup(plan: Plan, selected?: Vec | null): WalkSetup {
  const blocks = walkBlocks(plan);
  const rooms = detectRooms(plan).rooms;
  const tour = rooms.length ? planTour(plan) : null;
  const byKey = new Map(rooms.map((r) => [r.key, r]));
  const place = (r: Room, pose: WalkPose): WalkPlace => ({ key: r.key, name: tourRoomName(r), polygon: r.polygon, pose });
  const places: WalkPlace[] = [];
  for (const st of tour?.stops ?? []) {
    const r = byKey.get(st.roomKey);
    if (r) places.push(place(r, { at: collide(blocks, st.at), yaw: angle(st.at, st.look) }));
  }
  for (const r of rooms) {
    if (places.some((p) => p.key === r.key)) continue;
    const at = collide(blocks, r.labelAt);
    const far = r.inner.reduce((best, q) => (dist(q, at) > dist(best, at) ? q : best), r.inner[0] ?? at);
    places.push(place(r, { at, yaw: angle(at, far) }));
  }
  const chosen = selected ? places.find((p) => pointInPolygon(selected, p.polygon)) : undefined;
  return { places, start: (chosen ?? places[0])?.pose ?? null, blocks };
}

/** La estancia en la que está p, o null (en el grueso de un muro, fuera de la vivienda). */
export const placeAt = (places: WalkPlace[], p: Vec): WalkPlace | null => places.find((q) => pointInPolygon(p, q.polygon)) ?? null;

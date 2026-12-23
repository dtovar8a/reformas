// Visita virtual: el camino de la cámara desde la puerta de entrada por todas las estancias, con una
// parada dentro de cada una, y su línea de tiempo (dónde está y hacia dónde mira en cada instante).
// Las estancias se unen por sus puertas, pasos y balconeras, y por las separaciones (salón y cocina
// abiertos). Todo en cm y en el plano (y hacia abajo); los giros, en radianes.

import { add, dist, mul, projectOnSegment, segmentIntersection } from './geometry';
import { num2 } from './format';
import { isFigureType } from './figures';
import { furnitureAxes } from './furniture';
import { openingRange, openingCenter, wallFrame } from './plan';
import { detectRooms, pointInPolygon, roomAt, type Room } from './rooms';
import { DOOR_KINDS, isSeparator, type Plan, type Vec } from './types';

/** Puerta, paso o separación entre dos estancias; null es fuera de la vivienda. */
interface Link {
  /** Estancia del lado al que apunta la normal, y la del otro lado. */
  a: string | null;
  b: string | null;
  /** Centro del paso y normal del muro. */
  c: Vec;
  n: Vec;
  /** Medio grosor del muro (0 en las separaciones). */
  half: number;
  width: number;
  entry: boolean;
  /** Puerta de verdad (no balconera ni separación): para elegir la entrada si no está marcada. */
  door: boolean;
}

export interface TourStop {
  roomKey: string;
  name: string;
  /** Dónde se para la cámara y hacia qué punto mira. */
  at: Vec;
  look: Vec;
  /** Punto del camino en que se para. */
  index: number;
}

export interface Tour {
  /** Camino de la cámara: desde fuera de la puerta de entrada hasta la última parada. */
  path: Vec[];
  stops: TourStop[];
  /** Estancias a las que no se llega por ninguna puerta, paso o separación. */
  unreached: string[];
  /** Aviso para quien la ve (sin puerta de entrada, por ejemplo). */
  note: string | null;
}

/** Cuánto pasa el camino de la cara del muro al cruzar un paso. */
const STEP = 35;
/**
 * Dónde se para en cada estancia: a lo sumo a ROAM de la puerta, a CLEAR de las paredes, y desde
 * donde se vea más superficie en un ángulo de 2 × HALF_FOV (algo menos que lo que abarca la cámara).
 */
const ROAM = 160;
const CLEAR = 30;
const HALF_FOV = (35 * Math.PI) / 180;
/** Desde dónde empieza, fuera de la puerta de entrada. */
const OUTSIDE = 150;

export const tourRoomName = (r: Pick<Room, 'name' | 'area'>): string => r.name || `Estancia de ${num2(Math.round(r.area * 10) / 10)} m²`;

function links(plan: Plan): Link[] {
  const side = (p: Vec) => roomAt(plan, p)?.key ?? null;
  const out: Link[] = [];
  for (const o of Object.values(plan.openings)) {
    if (!DOOR_KINDS.includes(o.kind) && o.kind !== 'balconera') continue;
    const w = plan.walls[o.wallId];
    if (!w) continue;
    const f = wallFrame(plan, w);
    const c = openingCenter(plan, o);
    const d = w.thickness / 2 + 20;
    out.push({ a: side(add(c, mul(f.n, d))), b: side(add(c, mul(f.n, -d))), c, n: f.n, half: w.thickness / 2, width: o.width, entry: !!o.entry, door: o.kind !== 'balconera' && !o.exterior });
  }
  for (const w of Object.values(plan.walls)) {
    if (!isSeparator(w)) continue;
    const f = wallFrame(plan, w);
    if (f.length < 40) continue;
    const c = add(f.a, mul(f.u, f.length / 2));
    out.push({ a: side(add(c, mul(f.n, 20))), b: side(add(c, mul(f.n, -20))), c, n: f.n, half: 0, width: f.length, entry: false, door: false });
  }
  return out.filter((l) => l.a !== l.b);
}

type Segment = [Vec, Vec];

interface Blockers {
  segs: Segment[];
  /** Planta de los muebles con un margen (más en los altos): ahí no se para la cámara. */
  boxes: Vec[][];
}

/**
 * Lo que tapa la vista a la altura de los ojos: las hojas de las puertas abatibles (en 3D se ven
 * abiertas a 90°) y los muebles altos (armarios, columnas, chimeneas, muebles colgados).
 */
function blockers(plan: Plan): Blockers {
  const out: Segment[] = [];
  const boxes: Vec[][] = [];
  for (const o of Object.values(plan.openings)) {
    if (o.kind !== 'abatible' && o.kind !== 'doble') continue;
    const w = plan.walls[o.wallId];
    if (!w) continue;
    const f = wallFrame(plan, w);
    const [s0, e0] = openingRange(o);
    const s = Math.max(0, s0);
    const e = Math.min(f.length, e0);
    const nSide = mul(f.n, o.side);
    const leaf = (at: number, len: number) => {
      const inner = add(add(f.a, mul(f.u, at)), mul(nSide, w.thickness / 2));
      out.push([inner, add(inner, mul(nSide, len))]);
    };
    if (o.kind === 'abatible') leaf(o.hinge === 'a' ? s : e, e - s);
    else for (const at of [s, e]) leaf(at, (e - s) / 2);
  }
  for (const m of Object.values(plan.furniture)) {
    // Los habitantes no tapan la vista (como los muebles bajos), pero la cámara no se para encima.
    const tall = !isFigureType(m.type) && m.elevation <= 165 && m.elevation + m.height >= 110;
    // Los bajos (mesas, camas, lavabos…) no tapan, pero tampoco se para encima de ellos.
    if (!tall && m.elevation >= 150) continue;
    const { ux, uy } = furnitureAxes(m.rotation);
    const c = { x: m.x, y: m.y };
    const corners = (grow: number) =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([i, j]) => add(c, add(mul(ux, (i * (m.width + grow)) / 2), mul(uy, (j * (m.depth + grow)) / 2))));
    if (!tall) {
      boxes.push(corners(20));
      continue;
    }
    const pts = corners(0);
    for (let i = 0; i < 4; i++) out.push([pts[i], pts[(i + 1) % 4]]);
    boxes.push(corners(30));
  }
  return { segs: out, boxes };
}

/** Lo que se ve desde p en la dirección d: distancia hasta el contorno de la estancia o hasta lo que tape. */
function reach(room: Room, p: Vec, d: Vec, block: Blockers): number {
  const far = add(p, mul(d, 1e5));
  let best = Infinity;
  const poly = room.inner;
  const hit = (a: Vec, b: Vec) => {
    const x = segmentIntersection(p, far, a, b);
    if (x) best = Math.min(best, dist(p, x.point));
  };
  for (let i = 0; i < poly.length; i++) hit(poly[i], poly[(i + 1) % poly.length]);
  for (const [a, b] of block.segs) hit(a, b);
  return Number.isFinite(best) ? best : 0;
}

/**
 * Hacia dónde mirar al entrar: la dirección con la vista más larga dentro de la estancia (a lo largo
 * en las alargadas, en diagonal en las cuadradas) sin que la tape la hoja de una puerta o un mueble
 * alto, y mejor de frente que de lado si la vista es parecida.
 */
function viewFrom(room: Room, at: Vec, forward: Vec, block: Blockers): Vec {
  const base = Math.atan2(forward.y, forward.x);
  const ray = (a: number) => Math.min(800, reach(room, at, { x: Math.cos(a), y: Math.sin(a) }, block));
  let best = { score: -1, a: base, len: 100 };
  // Hasta de lado (±100°): al entrar por el lado largo de una estancia, lo natural es mirar a lo largo.
  for (let deg = -100; deg <= 100; deg += 5) {
    const a = base + (deg * Math.PI) / 180;
    // Lo que se ve en todo el campo de visión (±24°), no solo en el centro: una hoja de puerta o un
    // mueble a un lado, muy cerca, estropea la vista aunque el centro quede libre.
    let sum = 0;
    for (let k = -3; k <= 3; k++) sum += ray(a + (k * 8 * Math.PI) / 180);
    const score = (sum / 7) * (0.7 + 0.3 * Math.cos((deg * Math.PI) / 180));
    if (score > best.score) best = { score, a, len: ray(a) };
  }
  return add(at, mul({ x: Math.cos(best.a), y: Math.sin(best.a) }, Math.max(30, best.len * 0.6)));
}

/** ¿Se cruzan el segmento pq y el ab? (Que p o q toquen ab no cuenta.) */
function crosses(p: Vec, q: Vec, a: Vec, b: Vec): boolean {
  const rx = q.x - p.x;
  const ry = q.y - p.y;
  const sx = b.x - a.x;
  const sy = b.y - a.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return false;
  const qx = a.x - p.x;
  const qy = a.y - p.y;
  const t = (qx * sy - qy * sx) / den;
  const u = (qx * ry - qy * rx) / den;
  return t > 1e-6 && t < 1 - 1e-6 && u >= 0 && u <= 1;
}

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Dónde pararse al entrar y hacia dónde mirar: cerca de la puerta (se llega en línea recta, sin
 * atravesar muebles altos ni hojas), sin pegarse a las paredes ni ponerse encima de un mueble, y
 * desde donde se vea más superficie de la estancia, y más lejos (lo que tapan las hojas, los muebles
 * altos o un recodo no cuenta). Mejor de frente que de lado, y mejor cerca de la puerta, si la vista
 * es parecida. null si no cabe en ningún sitio.
 */
function bestView(room: Room, after: Vec, inDir: Vec, block: Blockers): { at: Vec; look: Vec } | null {
  const poly = room.inner;
  if (poly.length < 3) return null;
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const walls: Segment[] = poly.map((p, i) => [p, poly[(i + 1) % poly.length]]);
  const inBox = ([a, b]: Segment) =>
    Math.max(a.x, b.x) >= x0 - 1 && Math.min(a.x, b.x) <= x1 + 1 && Math.max(a.y, b.y) >= y0 - 1 && Math.min(a.y, b.y) <= y1 + 1;
  const near = block.segs.filter(inBox);
  const sight = [...walls, ...near];
  const clear = (p: Vec, q: Vec) => !sight.some(([a, b]) => crosses(p, q, a, b));

  // La superficie, en una rejilla de unos 250 puntos.
  const g = Math.max(20, Math.sqrt((room.area * 1e4) / 250));
  const samples: Vec[] = [];
  for (let x = x0 + g / 2; x < x1; x += g) for (let y = y0 + g / 2; y < y1; y += g) if (pointInPolygon({ x, y }, poly)) samples.push({ x, y });

  const base = Math.atan2(inDir.y, inDir.x);
  const STEP_AT = 20;
  let best: { score: number; at: Vec; a: number } | null = null;
  for (let dx = -ROAM; dx <= ROAM; dx += STEP_AT) {
    for (let dy = -ROAM; dy <= ROAM; dy += STEP_AT) {
      const walk = Math.hypot(dx, dy);
      if (walk > ROAM) continue;
      const at = { x: after.x + dx, y: after.y + dy };
      if (!pointInPolygon(at, poly) || walls.some(([a, b]) => projectOnSegment(at, a, b).dist < CLEAR)) continue;
      // Ni pegado a una hoja de puerta o a un mueble alto (ni dentro).
      if (near.some(([a, b]) => projectOnSegment(at, a, b).dist < CLEAR)) continue;
      if (block.boxes.some((b) => pointInPolygon(at, b)) || !clear(after, at)) continue;
      // Lo que se ve, y cuánto vale: lo lejano más que lo cercano (da fondo a la vista, como cuando se
      // fotografía una estancia desde una esquina).
      const seen: { a: number; w: number }[] = [];
      for (const s of samples) {
        const d = dist(at, s);
        if (d >= 50 && clear(at, s)) seen.push({ a: Math.atan2(s.y - at.y, s.x - at.x), w: Math.min(d, 600) / 300 });
      }
      for (let deg = -100; deg <= 100; deg += 10) {
        const a = base + (deg * Math.PI) / 180;
        let n = 0;
        for (const t of seen) if (Math.abs(wrapAngle(t.a - a)) <= HALF_FOV) n += t.w;
        if (best && n <= best.score) continue;
        // Con el centro despejado: una hoja o un armario en medio de la imagen la estropea aunque
        // alrededor se vea mucho.
        let center = 0;
        for (const k of [-6, 0, 6]) center += Math.min(300, reach(room, at, { x: Math.cos(a + (k * Math.PI) / 180), y: Math.sin(a + (k * Math.PI) / 180) }, block)) / 900;
        const score = n * (0.5 + 0.5 * center) * (0.85 + 0.15 * Math.cos((deg * Math.PI) / 180)) * (1 - (0.15 * walk) / ROAM);
        if (!best || score > best.score) best = { score, at, a };
      }
    }
  }
  if (!best) return null;
  const dir = { x: Math.cos(best.a), y: Math.sin(best.a) };
  const far = Math.min(800, reach(room, best.at, dir, block));
  return { at: best.at, look: add(best.at, mul(dir, Math.max(30, far * 0.6))) };
}

/** ¿Va recto de p a q sin salirse de la estancia? */
function straight(room: Room, p: Vec, q: Vec): boolean {
  const n = Math.max(1, Math.ceil(dist(p, q) / 15));
  for (let i = 1; i < n; i++) if (!pointInPolygon({ x: p.x + ((q.x - p.x) * i) / n, y: p.y + ((q.y - p.y) * i) / n }, room.inner)) return false;
  return true;
}

/**
 * Recorrido de la visita. Entra por la puerta de entrada (la marcada como tal o, si no hay, una puerta
 * que dé afuera) y va de estancia en estancia, primero la más cercana y las terrazas al final de cada
 * tramo; al acabar una rama vuelve por donde vino. En cada estancia se para cerca de la puerta, donde
 * más se ve de ella. Se guarda por plano: la visita y el paseo lo piden cada vez que empiezan.
 */
export function planTour(plan: Plan): Tour {
  let tour = tours.get(plan);
  if (!tour) tours.set(plan, (tour = computeTour(plan)));
  return tour;
}

const tours = new WeakMap<Plan, Tour>();

function computeTour(plan: Plan): Tour {
  const { rooms } = detectRooms(plan);
  if (!rooms.length) return { path: [], stops: [], unreached: [], note: 'No hay estancias: dibuja los muros que las cierran.' };
  const byKey = new Map(rooms.map((r) => [r.key, r]));
  const all = links(plan);
  const block = blockers(plan);
  const outsideOf = (l: Link): 'a' | 'b' | null => {
    if (!l.a) return 'a';
    if (!l.b) return 'b';
    const ua = byKey.get(l.a)?.use;
    const ub = byKey.get(l.b)?.use;
    return ua === 'exterior' && ub !== 'exterior' ? 'a' : ub === 'exterior' && ua !== 'exterior' ? 'b' : null;
  };
  const entrance =
    all.find((l) => l.entry && outsideOf(l)) ??
    all.find((l) => l.entry) ??
    all.filter((l) => l.door && (!l.a || !l.b)).sort((x, y) => y.width - x.width)[0] ??
    null;

  const path: Vec[] = [];
  const stops: TourStop[] = [];
  const visited = new Set<string>();
  const push = (p: Vec) => {
    const last = path[path.length - 1];
    if (!last || dist(last, p) > 1) path.push(p);
  };
  /** Dentro de una estancia, hasta q: recto si cabe; si no, por su punto más holgado. */
  const walkTo = (room: Room | null, q: Vec) => {
    const p = path[path.length - 1];
    if (room && p && !straight(room, p, q)) push(room.labelAt);
    push(q);
  };
  /** Cruza un paso hacia la estancia `to`: hasta su puerta por dentro de `from` y al otro lado. */
  const cross = (l: Link, from: Room | null, to: string | null) => {
    const inDir = mul(l.n, l.a === to ? 1 : -1);
    walkTo(from, add(l.c, mul(inDir, -(l.half + STEP))));
    const after = add(l.c, mul(inDir, l.half + STEP));
    push(after);
    return { inDir, after };
  };

  const visit = (room: Room, entry: { inDir: Vec; after: Vec } | null) => {
    visited.add(room.key);
    let at: Vec;
    let look: Vec;
    if (entry) {
      const view = bestView(room, entry.after, entry.inDir, block);
      at = view?.at ?? entry.after;
      push(at);
      look = view?.look ?? viewFrom(room, at, entry.inDir, block);
    } else {
      at = room.labelAt;
      push(at);
      look = room.inner.reduce((far, p) => (dist(p, at) > dist(far, at) ? p : far), room.inner[0] ?? at);
    }
    stops.push({ roomKey: room.key, name: tourRoomName(room), at, look, index: path.length - 1 });
    for (;;) {
      const here = path[path.length - 1];
      const next = all
        .filter((l) => (l.a === room.key && l.b && !visited.has(l.b)) || (l.b === room.key && l.a && !visited.has(l.a)))
        .map((l) => ({ l, to: byKey.get(l.a === room.key ? l.b! : l.a!)! }))
        .sort((x, y) => (x.to.use === 'exterior' ? 1e6 : 0) + dist(here, x.l.c) - ((y.to.use === 'exterior' ? 1e6 : 0) + dist(here, y.l.c)))[0];
      if (!next) break;
      visit(next.to, cross(next.l, room, next.to.key));
      cross(next.l, next.to, room.key); // vuelta
    }
  };

  let note: string | null = null;
  const side = entrance && outsideOf(entrance);
  const startKey = entrance ? (side === 'a' ? entrance.b : side === 'b' ? entrance.a : entrance.b) : null;
  const start = startKey ? byKey.get(startKey) : undefined;
  if (entrance && start) {
    const inDir = mul(entrance.n, entrance.a === start.key ? 1 : -1);
    push(add(entrance.c, mul(inDir, -(entrance.half + OUTSIDE))));
    visit(start, cross(entrance, null, start.key));
  } else {
    const first = [...rooms].sort((x, y) => (y.use === 'dia' ? 1 : 0) - (x.use === 'dia' ? 1 : 0) || y.area - x.area)[0];
    note = `No hay puerta de entrada: marca «Puerta de entrada a la vivienda» en la suya. La visita empieza en ${tourRoomName(first)}.`;
    visit(first, null);
  }
  // Lo que queda después de la última parada es la vuelta: sobra.
  path.length = stops[stops.length - 1].index + 1;
  const unreached = rooms.filter((r) => !visited.has(r.key)).map(tourRoomName);
  return { path, stops, unreached, note };
}

// ---------------------------------------------------------------------------
// Línea de tiempo

export interface TourPace {
  /** Velocidad al andar, en cm/s. */
  walk: number;
  /** Velocidad de giro, en grados por segundo. */
  turn: number;
  /** Cuánto gira a cada lado para enseñar la estancia, en grados. */
  pan: number;
}

export const DEFAULT_PACE: TourPace = { walk: 90, turn: 75, pan: 35 };

interface Key {
  t: number;
  x: number;
  y: number;
  yaw: number;
  /** Última parada a la que ha llegado (−1 antes de la primera). */
  stop: number;
}

export interface Timeline {
  keys: Key[];
  duration: number;
  /** Instante en que cada parada ya mira a su estancia. */
  stopAt: number[];
}

export interface Pose {
  x: number;
  y: number;
  /** Hacia dónde mira, en el plano: atan2(dy, dx). */
  yaw: number;
  stop: number;
}

const angle = (from: Vec, to: Vec) => Math.atan2(to.y - from.y, to.x - from.x);
/** El mismo ángulo que `a`, lo más cerca posible de `ref` (sin saltos de una vuelta). */
const near = (a: number, ref: number) => ref + Math.atan2(Math.sin(a - ref), Math.cos(a - ref));
/** Hasta dónde mira por delante al andar, para girar con suavidad en las esquinas. */
const AHEAD = 70;
const SAMPLE = 10;

export function buildTimeline(tour: Tour, pace: TourPace = DEFAULT_PACE): Timeline {
  const keys: Key[] = [];
  const stopAt: number[] = [];
  if (!tour.stops.length) return { keys, duration: 0, stopAt };
  const turnRate = (pace.turn * Math.PI) / 180;
  const pan = (pace.pan * Math.PI) / 180;
  let t = 0;
  let stop = -1;
  let { x, y } = tour.path[0];
  const second = tour.path[1] ?? tour.stops[0].look;
  let yaw = angle(tour.path[0], second);
  const key = () => keys.push({ t, x, y, yaw, stop });
  const turnTo = (a: number, min = 0) => {
    const to = near(a, yaw);
    t += Math.max(min, Math.abs(to - yaw) / turnRate);
    yaw = to;
    key();
  };
  key();

  let from = 0;
  tour.stops.forEach((s, i) => {
    // El tramo hasta la parada, con la mirada un poco por delante.
    const leg = tour.path.slice(from, s.index + 1);
    const acc = [0];
    for (let k = 1; k < leg.length; k++) acc.push(acc[k - 1] + dist(leg[k - 1], leg[k]));
    const total = acc[acc.length - 1];
    const at = (d: number): Vec => {
      let k = 1;
      while (k < leg.length - 1 && acc[k] < d) k++;
      const seg = acc[k] - acc[k - 1] || 1;
      const u = Math.min(1, Math.max(0, (d - acc[k - 1]) / seg));
      return { x: leg[k - 1].x + (leg[k].x - leg[k - 1].x) * u, y: leg[k - 1].y + (leg[k].y - leg[k - 1].y) * u };
    };
    const heading = (d: number, prev: number) => {
      const p = at(d);
      const q = at(Math.min(total, d + AHEAD));
      return dist(p, q) > 5 ? near(angle(p, q), prev) : prev;
    };
    if (total > 1) {
      turnTo(heading(0, yaw));
      for (let d = SAMPLE; d < total + SAMPLE; d += SAMPLE) {
        const dd = Math.min(total, d);
        const p = at(dd);
        t += (dd - (d - SAMPLE)) / pace.walk;
        x = p.x;
        y = p.y;
        yaw = heading(dd, yaw);
        key();
      }
    }
    // La parada: mira hacia la estancia, se queda un momento y gira a un lado y al otro.
    stop = i;
    x = s.at.x;
    y = s.at.y;
    turnTo(angle(s.at, s.look), 0.4);
    stopAt.push(t);
    const center = yaw;
    t += 0.8;
    key();
    for (const [a, secs] of [
      [center + pan, 1.6],
      [center - pan, 3.2],
      [center, 1.6],
    ] as const) {
      t += secs;
      yaw = a;
      key();
    }
    t += 0.5;
    key();
    from = s.index;
  });
  return { keys, duration: t, stopAt };
}

/** Suave al empezar y al acabar (para los giros sin moverse). */
const smooth = (k: number) => k * k * (3 - 2 * k);

/** Dónde está y hacia dónde mira la cámara en el instante t. */
export function samplePose(tl: Timeline, t: number): Pose {
  const { keys } = tl;
  if (!keys.length) return { x: 0, y: 0, yaw: 0, stop: -1 };
  if (t <= keys[0].t) return { ...keys[0] };
  if (t >= keys[keys.length - 1].t) return { ...keys[keys.length - 1] };
  let lo = 0;
  let hi = keys.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = keys[lo];
  const b = keys[hi];
  const raw = (t - a.t) / (b.t - a.t || 1);
  const k = a.x === b.x && a.y === b.y ? smooth(raw) : raw;
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, yaw: a.yaw + (b.yaw - a.yaw) * k, stop: a.stop };
}

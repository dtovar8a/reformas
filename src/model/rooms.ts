// Estancias: se detectan solas como los recintos cerrados que forman los muros (y las separaciones).
//
// El plano es un grafo plano: los nudos son vértices y los muros, aristas (al dibujar se parten en
// cada cruce). Las caras interiores del grafo son las estancias. Cada cara se recorre girando
// siempre hacia el mismo lado en cada nudo; las caras interiores salen con área positiva y el
// contorno exterior de cada grupo de muros, con área negativa.

import { dist, lineIntersection, perp, sub, add, mul, norm, cross, dot } from './geometry';
import { areaInside, ceilingHeight, onFloor } from './structure';
import type { GeneralFinish, Id, Opening, Plan, RoomFinish, RoomUse, Vec, Wall } from './types';

export interface Room {
  /** Clave de la cara: sus nudos ordenados. Sirve como clave de lista, no como identidad duradera. */
  key: string;
  tagId: Id | null;
  name: string;
  use: RoomUse | null;
  finish: RoomFinish | null;
  /** Nudos del contorno, en orden (con la estancia a la izquierda de cada lado, según perp). */
  nodes: Id[];
  /** Contorno por los ejes de los muros. */
  polygon: Vec[];
  /** Contorno por dentro de los muros. */
  inner: Vec[];
  /** Superficie útil en m² (por dentro de los muros). */
  area: number;
  /** Superficie hasta los ejes de los muros, en m². */
  axisArea: number;
  /** Perímetro útil en cm. */
  perimeter: number;
  /** Dónde va el nombre: la etiqueta si la hay, o el punto más holgado de la estancia. */
  labelAt: Vec;
  /** Otras etiquetas que caen en la misma estancia. */
  extraTags: Id[];
}

export interface RoomsResult {
  rooms: Room[];
  /**
   * Superficie construida en m²: las estancias interiores con todos sus muros (los de fuera hasta su
   * cara exterior, los tabiques y los pilares). Lo exterior (terrazas, balcones) no cuenta.
   */
  built: number;
  /** Etiquetas que no caen en ninguna estancia (por ejemplo, porque se ha borrado un muro). */
  orphanTags: Id[];
}

const CM2_PER_M2 = 10000;
/** Caras más pequeñas que esto (en cm²) se ignoran. */
const MIN_FACE = 500;

export function signedArea(poly: Vec[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
}

export function pointInPolygon(p: Vec, poly: Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function perimeterOf(poly: Vec[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) s += dist(poly[i], poly[(i + 1) % poly.length]);
  return s;
}

// ---------------------------------------------------------------------------
// Caras del grafo

interface Face {
  nodes: Id[];
}

function faces(plan: Plan): Face[] {
  const out = new Map<Id, { to: Id; angle: number }[]>();
  for (const w of Object.values(plan.walls)) {
    const a = plan.nodes[w.a];
    const b = plan.nodes[w.b];
    if (!a || !b) continue;
    (out.get(w.a) ?? out.set(w.a, []).get(w.a)!).push({ to: w.b, angle: Math.atan2(b.y - a.y, b.x - a.x) });
    (out.get(w.b) ?? out.set(w.b, []).get(w.b)!).push({ to: w.a, angle: Math.atan2(a.y - b.y, a.x - b.x) });
  }
  for (const list of out.values()) list.sort((p, q) => p.angle - q.angle);
  const visited = new Set<string>();
  const result: Face[] = [];
  for (const [u, list] of out) {
    for (const e of list) {
      const startKey = `${u}>${e.to}`;
      if (visited.has(startKey)) continue;
      const nodes: Id[] = [];
      let from = u;
      let to = e.to;
      for (let guard = 0; guard < 100000; guard++) {
        const key = `${from}>${to}`;
        if (visited.has(key)) break;
        visited.add(key);
        nodes.push(from);
        const around = out.get(to)!;
        const back = around.findIndex((x) => x.to === from);
        const next = around[(back - 1 + around.length) % around.length];
        from = to;
        to = next.to;
      }
      result.push({ nodes });
    }
  }
  return result;
}

/** Componentes conexas de muros: el número de componente de cada nudo. */
function components(plan: Plan): Map<Id, number> {
  const parent = new Map<Id, Id>();
  const find = (x: Id): Id => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    let c = x;
    while (parent.get(c) !== r) {
      const n = parent.get(c)!;
      parent.set(c, r);
      c = n;
    }
    return r;
  };
  for (const w of Object.values(plan.walls)) {
    if (!plan.nodes[w.a] || !plan.nodes[w.b]) continue;
    if (!parent.has(w.a)) parent.set(w.a, w.a);
    if (!parent.has(w.b)) parent.set(w.b, w.b);
    const ra = find(w.a);
    const rb = find(w.b);
    if (ra !== rb) parent.set(ra, rb);
  }
  const ids = new Map<Id, number>();
  const out = new Map<Id, number>();
  for (const n of parent.keys()) {
    const r = find(n);
    if (!ids.has(r)) ids.set(r, ids.size);
    out.set(n, ids.get(r)!);
  }
  return out;
}

/**
 * Área de la unión de unas caras, con los muros de su borde hasta la cara de fuera (cm²). Se recorre
 * el borde de la unión (los lados de muro con una cara de la unión a un lado y otra cosa al otro) y
 * cada lado se saca medio grosor de su muro. Los muros de dentro ya los cubren las caras por los ejes.
 */
function unionWithWalls(list: Face[], inside: boolean[], walls: Map<string, Wall>, pos: (id: Id) => Vec): number {
  const he = new Map<string, { f: number; i: number }>();
  list.forEach((face, f) => face.nodes.forEach((u, i) => he.set(`${u}>${face.nodes[(i + 1) % face.nodes.length]}`, { f, i })));
  const nodeAt = (h: { f: number; i: number }, k: number) => list[h.f].nodes[(h.i + k) % list[h.f].nodes.length];
  const isBorder = (h: { f: number; i: number }) => {
    const twin = he.get(`${nodeAt(h, 1)}>${nodeAt(h, 0)}`);
    return !twin || !inside[twin.f];
  };
  const done = new Set<string>();
  let total = 0;
  list.forEach((face, f) => {
    if (!inside[f]) return;
    face.nodes.forEach((_, i0) => {
      const start = { f, i: i0 };
      if (!isBorder(start) || done.has(`${f}:${i0}`)) return;
      const ring: Id[] = [];
      let cur = start;
      for (let guard = 0; guard < 100000; guard++) {
        done.add(`${cur.f}:${cur.i}`);
        ring.push(nodeAt(cur, 0));
        // Siguiente lado del borde: se gira alrededor del nudo cruzando las caras de la unión.
        let next = { f: cur.f, i: (cur.i + 1) % list[cur.f].nodes.length };
        for (let turn = 0; turn < 1000 && !isBorder(next); turn++) {
          const twin = he.get(`${nodeAt(next, 1)}>${nodeAt(next, 0)}`)!;
          next = { f: twin.f, i: (twin.i + 1) % list[twin.f].nodes.length };
        }
        cur = next;
        if (cur.f === start.f && cur.i === start.i) break;
      }
      if (ring.length < 3) return;
      const half = ring.map((id, i) => -(walls.get(`${id}|${ring[(i + 1) % ring.length]}`)?.thickness ?? 0) / 2);
      total += signedArea(insetPolygon(ring.map(pos), half));
    });
  });
  return total;
}

/** Quita los "picos" de ida y vuelta que dejan los muros sueltos (…a, b, a…). */
function removeSpikes(ids: Id[]): { ids: Id[]; spikes: [Id, Id][] } {
  const cur = [...ids];
  const spikes: [Id, Id][] = [];
  let changed = true;
  while (changed && cur.length > 2) {
    changed = false;
    for (let i = 0; i < cur.length; i++) {
      const prev = cur[(i - 1 + cur.length) % cur.length];
      const next = cur[(i + 1) % cur.length];
      if (prev === next) {
        spikes.push([prev, cur[i]]);
        // Quita el vértice del pico y uno de los dos repetidos.
        const j = (i + 1) % cur.length;
        if (j > i) {
          cur.splice(j, 1);
          cur.splice(i, 1);
        } else {
          cur.splice(i, 1);
          cur.splice(j, 1);
        }
        changed = true;
        break;
      }
    }
  }
  return { ids: cur, spikes };
}

// ---------------------------------------------------------------------------
// Contorno interior: cada lado se mete medio grosor de su muro

function wallMap(plan: Plan): Map<string, Wall> {
  const m = new Map<string, Wall>();
  for (const w of Object.values(plan.walls)) {
    m.set(`${w.a}|${w.b}`, w);
    m.set(`${w.b}|${w.a}`, w);
  }
  return m;
}

function insetPolygon(pts: Vec[], half: number[]): Vec[] {
  const n = pts.length;
  const out: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const v = pts[i];
    const next = pts[(i + 1) % n];
    const hp = half[(i - 1 + n) % n];
    const hn = half[i];
    const dp = norm(sub(v, prev));
    const dn = norm(sub(next, v));
    const np = perp(dp);
    const nn = perp(dn);
    const parallel = Math.abs(cross(dp, dn)) < 1e-6;
    if (parallel && dot(dp, dn) > 0) {
      out.push(add(v, mul(np, hp)));
      if (Math.abs(hp - hn) > 1e-6) out.push(add(v, mul(nn, hn)));
      continue;
    }
    const hit = lineIntersection(add(prev, mul(np, hp)), add(v, mul(np, hp)), add(v, mul(nn, hn)), add(next, mul(nn, hn)));
    out.push(hit ? hit.point : add(v, mul(np, hp)));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Punto más holgado de un polígono (algoritmo "polylabel" de Mapbox, simplificado)

function distToPolygon(p: Vec, poly: Vec[]): number {
  let min = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    const ab = sub(b, a);
    const l2 = dot(ab, ab);
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
    min = Math.min(min, dist(p, add(a, mul(ab, t))));
  }
  return (pointInPolygon(p, poly) ? 1 : -1) * min;
}

interface Cell {
  x: number;
  y: number;
  h: number;
  d: number;
  max: number;
}

export function polylabel(poly: Vec[], precision = 5): Vec {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const size = Math.min(maxX - minX, maxY - minY);
  if (!(size > 0)) return poly[0] ?? { x: 0, y: 0 };
  const cell = (x: number, y: number, h: number): Cell => {
    const d = distToPolygon({ x, y }, poly);
    return { x, y, h, d, max: d + h * Math.SQRT2 };
  };
  const heap: Cell[] = [];
  const push = (c: Cell) => {
    heap.push(c);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].max >= heap[i].max) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = (): Cell => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l].max > heap[m].max) m = l;
        if (r < heap.length && heap[r].max > heap[m].max) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const h = size / 2;
  for (let x = minX; x < maxX; x += size) for (let y = minY; y < maxY; y += size) push(cell(x + h, y + h, h));
  let best = cell((minX + maxX) / 2, (minY + maxY) / 2, 0);
  for (let guard = 0; heap.length && guard < 5000; guard++) {
    const c = pop();
    if (c.d > best.d) best = c;
    if (c.max - best.d <= precision) continue;
    const ch = c.h / 2;
    push(cell(c.x - ch, c.y - ch, ch));
    push(cell(c.x + ch, c.y - ch, ch));
    push(cell(c.x - ch, c.y + ch, ch));
    push(cell(c.x + ch, c.y + ch, ch));
  }
  return { x: best.x, y: best.y };
}

// ---------------------------------------------------------------------------

// Las estancias solo dependen de nudos, muros, nombres de estancia, estructura y acabados generales.
// Se guardan por los muros y se comprueba el resto, para que mover un mueble no las recalcule.
interface Cached {
  nodes: Plan['nodes'];
  rooms: Plan['rooms'];
  structure: Plan['structure'];
  general: Plan['general'];
  result: RoomsResult;
}
const cache = new WeakMap<Plan['walls'], Cached>();

/** Estancias del plano. El resultado se guarda, así que llamarla varias veces es barato. */
export function detectRooms(plan: Plan): RoomsResult {
  const hit = cache.get(plan.walls);
  if (hit && hit.nodes === plan.nodes && hit.rooms === plan.rooms && hit.structure === plan.structure && hit.general === plan.general) return hit.result;
  const walls = wallMap(plan);
  const pos = (id: Id): Vec => ({ x: plan.nodes[id].x, y: plan.nodes[id].y });

  interface Raw {
    key: string;
    ids: Id[];
    face: number;
    polygon: Vec[];
    inner: Vec[];
    axisArea: number;
    innerArea: number;
    perimeter: number;
  }
  const raws: Raw[] = [];
  /** Contorno de fuera de cada grupo de muros: por los ejes, su huella con el grosor y sus nudos. */
  const outers: { axis: number; foot: number; nodes: Vec[] }[] = [];
  const list = faces(plan);
  const halfOf = (ids: Id[]) => ids.map((id, i) => (walls.get(`${id}|${ids[(i + 1) % ids.length]}`)?.thickness ?? 0) / 2);
  const wallOf = (p: Id, q: Id) => walls.get(`${p}|${q}`);
  list.forEach((f, fi) => {
    const { ids, spikes } = removeSpikes(f.nodes);
    // Lo que queda de un grupo sin recintos es un solo muro (ida y vuelta): también es un pico.
    if (ids.length === 2) spikes.push([ids[0], ids[1]]);
    const polygon = ids.length >= 3 ? ids.map(pos) : [];
    const a = polygon.length ? signedArea(polygon) : 0;
    if (a <= 0) {
      // Huella: el contorno sacado medio grosor por lado, más los muros sueltos (picos).
      let foot = polygon.length && -a > 1e-6 ? -signedArea(insetPolygon(polygon, halfOf(ids))) : 0;
      const seen = new Set<string>();
      for (const [p, q] of spikes) {
        const w = wallOf(p, q);
        if (!w || seen.has(w.id)) continue;
        seen.add(w.id);
        foot += dist(pos(w.a), pos(w.b)) * w.thickness;
      }
      if (foot > 0 || -a >= MIN_FACE) outers.push({ axis: -a, foot, nodes: [...new Set(f.nodes)].map(pos) });
      return;
    }
    if (a < MIN_FACE) return;
    const inner = insetPolygon(polygon, halfOf(ids));
    let innerArea = Math.max(0, signedArea(inner));
    // Los muros sueltos que entran en la estancia ocupan su huella: desde la cara del muro del que
    // salen (no desde su eje) hasta su punta.
    const onBorder = new Map<Id, Wall[]>();
    ids.forEach((id, i) => {
      const prev = wallOf(ids[(i - 1 + ids.length) % ids.length], id);
      const next = wallOf(id, ids[(i + 1) % ids.length]);
      onBorder.set(id, [prev, next].filter((w): w is Wall => !!w));
    });
    const seen = new Set<string>();
    for (const [p, q] of spikes) {
      const w = wallOf(p, q);
      if (!w || seen.has(w.id)) continue;
      seen.add(w.id);
      const u = norm(sub(pos(w.b), pos(w.a)));
      let cut = 0;
      for (const end of [w.a, w.b]) {
        let c = 0;
        for (const bw of onBorder.get(end) ?? []) {
          const sin = Math.abs(cross(u, norm(sub(pos(bw.b), pos(bw.a)))));
          if (sin > 0.05) c = Math.max(c, bw.thickness / 2 / sin);
        }
        cut += c;
      }
      innerArea -= Math.max(0, dist(pos(w.a), pos(w.b)) - cut) * w.thickness;
    }
    raws.push({ key: [...new Set(ids)].sort().join(','), ids, face: fi, polygon, inner, axisArea: a, innerArea: Math.max(0, innerArea), perimeter: perimeterOf(inner) });
  });

  // Grupos de muros sueltos dentro de una estancia (un pilar, una isla, un baño exento) se restan
  // con su huella entera; las estancias que formen dentro cuentan aparte.
  for (const o of outers) {
    let host: Raw | null = null;
    for (const r of raws) {
      if (r.axisArea > o.axis && o.nodes.every((p) => pointInPolygon(p, r.polygon)) && (!host || r.axisArea < host.axisArea)) host = r;
    }
    if (host) {
      host.axisArea -= o.axis;
      host.innerArea = Math.max(0, host.innerArea - o.foot);
    }
  }

  // Pilares, bajantes y patinillos restan lo que asoman dentro de cada estancia. Si la estancia que
  // los tiene está metida dentro de otra, a la de fuera no se le resta otra vez.
  for (const e of Object.values(plan.structure)) {
    if (!onFloor(e)) continue;
    let holder: Raw | null = null;
    for (const r of raws) if (pointInPolygon(e, r.polygon) && (!holder || r.axisArea < holder.axisArea)) holder = r;
    for (const r of raws) {
      if (holder && r !== holder && holder.polygon.every((p) => pointInPolygon(p, r.polygon))) continue;
      const a = areaInside(e, r.inner);
      if (a > 0) r.innerArea = Math.max(0, r.innerArea - a);
    }
  }

  // Etiquetas: cada una va a la estancia más pequeña que la contiene.
  const tags = Object.values(plan.rooms);
  const byRoom = new Map<Raw, Id[]>();
  const orphanTags: Id[] = [];
  for (const t of tags) {
    let host: Raw | null = null;
    for (const r of raws) if (pointInPolygon(t, r.polygon) && (!host || r.axisArea < host.axisArea)) host = r;
    if (host) (byRoom.get(host) ?? byRoom.set(host, []).get(host)!).push(t.id);
    else orphanTags.push(t.id);
  }

  const rooms: Room[] = raws.map((r) => {
    const ids = byRoom.get(r) ?? [];
    const tag = ids.length ? plan.rooms[ids[0]] : null;
    return {
      key: r.key,
      tagId: tag?.id ?? null,
      name: tag?.name ?? '',
      use: tag?.use ?? null,
      finish: withGeneral(tag?.finish ?? null, plan.general, tag?.use ?? null),
      nodes: r.ids,
      polygon: r.polygon,
      inner: r.inner,
      area: r.innerArea / CM2_PER_M2,
      axisArea: r.axisArea / CM2_PER_M2,
      perimeter: r.perimeter,
      labelAt: tag ? { x: tag.x, y: tag.y } : polylabel(r.inner.length >= 3 && signedArea(r.inner) > 0 ? r.inner : r.polygon),
      extraTags: ids.slice(1),
    };
  });
  // Construida: la unión de las caras interiores de cada grupo de muros con sus muros. No cuentan las
  // estancias exteriores ni los grupos metidos dentro de una estancia (ya están dentro de ella).
  const comp = components(plan);
  const exteriorFace = new Set(raws.filter((_, i) => rooms[i].use === 'exterior').map((r) => r.face));
  const positive = list.map((f) => signedArea(f.nodes.map(pos)) > 1e-6);
  const hostComp = list.map((f, fi) => {
    if (!positive[fi]) return false;
    const c = comp.get(f.nodes[0]);
    const pts = f.nodes.map(pos);
    return raws.some((r) => comp.get(list[r.face].nodes[0]) !== c && pts.every((p) => pointInPolygon(p, r.polygon)));
  });
  const inside = list.map((_, fi) => positive[fi] && !exteriorFace.has(fi) && !hostComp[fi]);
  const built = unionWithWalls(list, inside, walls, pos) / CM2_PER_M2;

  const result = { rooms, orphanTags, built };
  cache.set(plan.walls, { nodes: plan.nodes, rooms: plan.rooms, structure: plan.structure, general: plan.general, result });
  return result;
}

/** Estancia que contiene un punto (la más pequeña si hay varias anidadas). */
export function roomAt(plan: Plan, p: Vec): Room | null {
  let best: Room | null = null;
  for (const r of detectRooms(plan).rooms) if (pointInPolygon(p, r.polygon) && (!best || r.axisArea < best.axisArea)) best = r;
  return best;
}

/**
 * ¿Da el muro afuera en ese punto (distancia desde su nudo a)? Sí si a un lado no hay estancia o la
 * que hay es de uso exterior (terraza, balcón). Sin estancias a ningún lado, si el muro es exterior.
 */
export function opensToOutside(plan: Plan, wallId: Id, offset: number): boolean {
  const w = plan.walls[wallId];
  const a = plan.nodes[w?.a ?? ''];
  const b = plan.nodes[w?.b ?? ''];
  if (!w || !a || !b) return false;
  const u = norm(sub(b, a));
  const n = perp(u);
  const c = add(a, mul(u, offset));
  const d = w.thickness / 2 + 5;
  const sides = [roomAt(plan, add(c, mul(n, d))), roomAt(plan, add(c, mul(n, -d)))];
  if (!sides[0] && !sides[1]) return w.kind === 'exterior';
  return sides.some((r) => !r || r.use === 'exterior');
}

/**
 * Lado del interior de una ventana: 1 si queda hacia la normal del muro, -1 si no. Es el que se le haya
 * dado («Dar la vuelta») o, si no, el de la estancia de dentro cuando al otro lado no hay estancia o es
 * exterior (terraza, balcón). Si no se sabe (estancias a los dos lados, o ninguna), su lado de apertura.
 */
export function windowInside(plan: Plan, o: Opening): 1 | -1 {
  if (o.inside) return o.inside;
  const w = plan.walls[o.wallId];
  const a = plan.nodes[w?.a ?? ''];
  const b = plan.nodes[w?.b ?? ''];
  if (!w || !a || !b) return o.side;
  const u = norm(sub(b, a));
  const n = perp(u);
  const c = add(a, mul(u, o.offset));
  const d = w.thickness / 2 + 5;
  const isIn = (r: Room | null) => !!r && r.use !== 'exterior';
  const plus = isIn(roomAt(plan, add(c, mul(n, d))));
  const minus = isIn(roomAt(plan, add(c, mul(n, -d))));
  return plus === minus ? o.side : plus ? 1 : -1;
}

export interface AreaSummary {
  byUse: Record<RoomUse | 'none', number>;
  interior: number;
  exterior: number;
  rooms: number;
}

/** Superficies útiles sumadas por uso. Lo exterior va aparte del total interior. */
export function summarize(rooms: Room[]): AreaSummary {
  const byUse: Record<RoomUse | 'none', number> = { dia: 0, noche: 0, trabajo: 0, agua: 0, paso: 0, exterior: 0, none: 0 };
  for (const r of rooms) byUse[r.use ?? 'none'] += r.area;
  const exterior = byUse.exterior;
  const interior = Object.entries(byUse).reduce((s, [k, v]) => (k === 'exterior' ? s : s + v), 0);
  return { byUse, interior, exterior, rooms: rooms.length };
}

/**
 * Acabado de una estancia con lo de General: el suelo (con su color) si ella no tiene, y el color del
 * techo si ella no lo pinta. Las de uso Exterior (terrazas, balcones) no toman nada de General.
 */
export function withGeneral(own: RoomFinish | null, general: GeneralFinish | undefined, use: RoomUse | null): RoomFinish | null {
  if (!general || use === 'exterior') return own;
  const out: RoomFinish = { ...own };
  if (!out.floor && general.floor) {
    out.floor = general.floor;
    if (general.floorColor) out.floorColor = general.floorColor;
    else delete out.floorColor;
  }
  if (!out.ceilingColor && general.ceilingColor) out.ceilingColor = general.ceilingColor;
  return Object.keys(out).length ? out : null;
}

/**
 * Altura del techo en p: la del falso techo de la estancia en la que cae, si lo tiene; si no (o fuera de
 * las estancias), la del muro más alto. Ahí se suben los ojos de buey y las lámparas de techo.
 */
export function ceilingAt(plan: Plan, p: Vec): number {
  const H = ceilingHeight(plan);
  const room = detectRooms(plan).rooms.find((r) => pointInPolygon(p, r.polygon));
  return Math.min(H, room?.finish?.ceiling ?? H);
}

// Estancias: se detectan solas como los recintos cerrados que forman los muros (y las separaciones).
//
// El plano es un grafo plano: los nudos son vértices y los muros, aristas (al dibujar se parten en
// cada cruce). Las caras interiores del grafo son las estancias. Cada cara se recorre girando
// siempre hacia el mismo lado en cada nudo; las caras interiores salen con área positiva y el
// contorno exterior de cada grupo de muros, con área negativa.

import { dist, lineIntersection, perp, sub, add, mul, norm, cross, dot } from './geometry';
import type { Id, Plan, RoomUse, Vec, Wall } from './types';

export interface Room {
  /** Clave de la cara: sus nudos ordenados. Sirve como clave de lista, no como identidad duradera. */
  key: string;
  tagId: Id | null;
  name: string;
  use: RoomUse | null;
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

const cache = new WeakMap<Plan, RoomsResult>();

/** Estancias del plano. El resultado se guarda por plano, así que llamarla varias veces es barato. */
export function detectRooms(plan: Plan): RoomsResult {
  const hit = cache.get(plan);
  if (hit) return hit;
  const walls = wallMap(plan);
  const pos = (id: Id): Vec => ({ x: plan.nodes[id].x, y: plan.nodes[id].y });

  interface Raw {
    key: string;
    polygon: Vec[];
    inner: Vec[];
    axisArea: number;
    innerArea: number;
    perimeter: number;
  }
  const raws: Raw[] = [];
  const outers: Vec[][] = [];
  for (const f of faces(plan)) {
    const { ids, spikes } = removeSpikes(f.nodes);
    if (ids.length < 3) continue;
    const polygon = ids.map(pos);
    const a = signedArea(polygon);
    if (a < 0) {
      if (-a >= MIN_FACE) outers.push(polygon);
      continue;
    }
    if (a < MIN_FACE) continue;
    const half = ids.map((id, i) => (walls.get(`${id}|${ids[(i + 1) % ids.length]}`)?.thickness ?? 0) / 2);
    const inner = insetPolygon(polygon, half);
    let innerArea = Math.max(0, signedArea(inner));
    // Los muros sueltos que entran en la estancia ocupan su huella.
    const seen = new Set<string>();
    for (const [p, q] of spikes) {
      const w = walls.get(`${p}|${q}`);
      if (!w || seen.has(w.id)) continue;
      seen.add(w.id);
      innerArea -= dist(pos(w.a), pos(w.b)) * w.thickness;
    }
    raws.push({ key: [...new Set(ids)].sort().join(','), polygon, inner, axisArea: a, innerArea: Math.max(0, innerArea), perimeter: perimeterOf(inner) });
  }

  // Grupos de muros sueltos dentro de una estancia (un pilar, una isla) se restan como huecos.
  for (const o of outers) {
    let host: Raw | null = null;
    for (const r of raws) {
      if (r.axisArea > -signedArea(o) && o.every((p) => pointInPolygon(p, r.polygon)) && (!host || r.axisArea < host.axisArea)) host = r;
    }
    if (host) {
      const hole = -signedArea(o);
      host.axisArea -= hole;
      host.innerArea = Math.max(0, host.innerArea - hole);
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
      polygon: r.polygon,
      inner: r.inner,
      area: r.innerArea / CM2_PER_M2,
      axisArea: r.axisArea / CM2_PER_M2,
      perimeter: r.perimeter,
      labelAt: tag ? { x: tag.x, y: tag.y } : polylabel(r.inner.length >= 3 && signedArea(r.inner) > 0 ? r.inner : r.polygon),
      extraTags: ids.slice(1),
    };
  });
  const result = { rooms, orphanTags };
  cache.set(plan, result);
  return result;
}

/** Estancia que contiene un punto (la más pequeña si hay varias anidadas). */
export function roomAt(plan: Plan, p: Vec): Room | null {
  let best: Room | null = null;
  for (const r of detectRooms(plan).rooms) if (pointInPolygon(p, r.polygon) && (!best || r.axisArea < best.axisArea)) best = r;
  return best;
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

// Operaciones sobre el plano. Todas son puras: reciben un plano y devuelven otro nuevo.
import { add, clamp, cross, dist, dot, mul, norm, perp, projectOnSegment, segmentIntersection, sub } from './geometry';
import { cleanDoorLook } from './doors';
import { cleanWindow } from './windows';
import { figureKind, sanitizeLook } from './figures';
import { newId } from './ids';
import type { Furniture, FurnitureGroup, GeneralFinish, Id, Opening, OpeningKind, Plan, PlanNode, RoomTag, Vec, Wall, WallKind, Fixture, RoomFinish, FloorKind, Structure } from './types';
import { DOUBLE_EXTERIOR, isSeparator, isWindowKind, OPENING_DEFAULTS, STRUCTURE_KINDS } from './types';

/** Tolerancia geométrica en cm. */
export const EPS = 0.5;

/** Sin nada dibujado: ni muros, ni muebles, ni estructura, ni instalaciones. */
export function isBlankPlan(p: Plan): boolean {
  for (const part of [p.walls, p.furniture, p.structure, p.fixtures]) for (const _ in part) return false;
  return true;
}

export function emptyPlan(): Plan {
  return { nodes: {}, walls: {}, openings: {}, rooms: {}, furniture: {}, fixtures: {}, structure: {}, groups: {} };
}

export function nodePos(plan: Plan, id: Id): Vec {
  const n = plan.nodes[id];
  return { x: n.x, y: n.y };
}

export interface WallFrame {
  a: Vec;
  b: Vec;
  /** Dirección unitaria de a a b. */
  u: Vec;
  /** Normal unitaria (lado 1 de los huecos). */
  n: Vec;
  length: number;
}

export function wallFrame(plan: Plan, wall: Wall): WallFrame {
  const a = nodePos(plan, wall.a);
  const b = nodePos(plan, wall.b);
  const u = norm(sub(b, a));
  return { a, b, u, n: perp(u), length: dist(a, b) };
}

export const wallLength = (plan: Plan, wall: Wall): number => wallFrame(plan, wall).length;

// Índices: qué muros llegan a cada nudo y qué huecos tiene cada muro. Los muros y los huecos de un
// plano no se cambian nunca en su sitio (cada cambio crea un objeto nuevo), así que el índice se
// guarda por objeto y solo se rehace cuando cambian. Las listas que devuelven no se deben tocar.
const wallsByNode = new WeakMap<Record<Id, Wall>, Map<Id, Wall[]>>();
const openingsByWall = new WeakMap<Record<Id, Opening>, Map<Id, Opening[]>>();

export function wallsAtNode(plan: Plan, nodeId: Id): Wall[] {
  let index = wallsByNode.get(plan.walls);
  if (!index) {
    index = new Map();
    for (const w of Object.values(plan.walls)) {
      for (const n of w.a === w.b ? [w.a] : [w.a, w.b]) {
        const list = index.get(n);
        if (list) list.push(w);
        else index.set(n, [w]);
      }
    }
    wallsByNode.set(plan.walls, index);
  }
  return index.get(nodeId) ?? [];
}

export const otherEnd = (wall: Wall, nodeId: Id): Id => (wall.a === nodeId ? wall.b : wall.a);

/** Huecos de un muro, por su distancia al nudo a. */
export function openingsOfWall(plan: Plan, wallId: Id): Opening[] {
  let index = openingsByWall.get(plan.openings);
  if (!index) {
    index = new Map();
    for (const o of Object.values(plan.openings)) {
      const list = index.get(o.wallId);
      if (list) list.push(o);
      else index.set(o.wallId, [o]);
    }
    for (const list of index.values()) list.sort((p, q) => p.offset - q.offset);
    openingsByWall.set(plan.openings, index);
  }
  return index.get(wallId) ?? [];
}

export const openingRange = (o: Pick<Opening, 'offset' | 'width'>): [number, number] => [o.offset - o.width / 2, o.offset + o.width / 2];

export function openingCenter(plan: Plan, o: Opening): Vec {
  const f = wallFrame(plan, plan.walls[o.wallId]);
  return add(f.a, mul(f.u, o.offset));
}

/** Coloca el centro del hueco para que quepa entero en el muro. */
export function clampOffset(length: number, width: number, offset: number): number {
  if (width >= length) return length / 2;
  return clamp(offset, width / 2, length - width / 2);
}

/** Comprueba que el hueco cabe en el muro y no pisa otro hueco. */
export function fitsOpening(plan: Plan, wallId: Id, offset: number, width: number, ignoreId?: Id): boolean {
  const wall = plan.walls[wallId];
  if (!wall) return false;
  const L = wallLength(plan, wall);
  const [s, e] = openingRange({ offset, width });
  if (s < -EPS || e > L + EPS || width <= 0) return false;
  return openingsOfWall(plan, wallId).every((o) => {
    if (o.id === ignoreId) return true;
    const [os, oe] = openingRange(o);
    return e <= os + EPS || s >= oe - EPS;
  });
}

// ---------------------------------------------------------------------------
// Nudos

function setNodes(plan: Plan, nodes: PlanNode[]): Plan {
  if (!nodes.length) return plan;
  const next = { ...plan.nodes };
  for (const n of nodes) next[n.id] = n;
  return { ...plan, nodes: next };
}

export function addNode(plan: Plan, p: Vec): [Plan, Id] {
  const node: PlanNode = { id: newId('n'), x: p.x, y: p.y };
  return [setNodes(plan, [node]), node.id];
}

export function nodeAt(plan: Plan, p: Vec, tol = EPS): Id | null {
  let best: Id | null = null;
  let bestD = tol;
  for (const n of Object.values(plan.nodes)) {
    const d = dist(n, p);
    if (d <= bestD) {
      best = n.id;
      bestD = d;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Recolocación de huecos cuando cambia la geometría de un muro

/**
 * Tras mover nudos, los huecos de los muros que han cambiado se quedan donde estaban en el plano:
 * se proyecta su antiguo centro sobre el muro nuevo. Si el muro cambia de sentido, se invierten
 * las bisagras y el lado de apertura para que la puerta siga igual.
 */
function reprojectOpenings(before: Plan, after: Plan, wallIds: Iterable<Id>): Plan {
  const ids = new Set(wallIds);
  if (!ids.size) return after;
  let changed = false;
  const openings = { ...after.openings };
  for (const o of Object.values(after.openings)) {
    if (!ids.has(o.wallId)) continue;
    const oldWall = before.walls[o.wallId];
    const newWall = after.walls[o.wallId];
    if (!newWall || !oldWall || !before.nodes[oldWall.a] || !before.nodes[oldWall.b]) continue;
    openings[o.id] = placeOnWall(before.openings[o.id] ?? o, wallFrame(before, oldWall), wallFrame(after, newWall), newWall.id);
    changed = true;
  }
  return changed ? { ...after, openings } : after;
}

/**
 * Pasa un hueco de la geometría antigua de un muro a la nueva, dejándolo donde estaba en el plano.
 * Si el muro cambia de sentido, se invierten las bisagras y el lado de apertura.
 */
function placeOnWall(o: Opening, from: WallFrame, to: WallFrame, wallId: Id): Opening {
  const center = add(from.a, mul(from.u, o.offset));
  const width = Math.min(o.width, to.length);
  const flip = dot(from.u, to.u) < 0;
  return {
    ...o,
    wallId,
    width,
    offset: clampOffset(to.length, width, dot(sub(center, to.a), to.u)),
    hinge: flip ? (o.hinge === 'a' ? 'b' : 'a') : o.hinge,
    side: flip ? ((o.side * -1) as 1 | -1) : o.side,
  };
}

// ---------------------------------------------------------------------------
// Muros y ventanas bloqueados

/** Muro que no se mueve: bloqueado, o con un hueco (puerta o ventana) bloqueado. */
export const wallPinned = (plan: Plan, w: Wall): boolean => !!w.locked || Object.values(plan.openings).some((o) => o.locked && o.wallId === w.id);

/** Lo que puede moverse un nudo: libre, nada, o deslizarse de from a to (pasando por donde está). */
export type NodeFreedom = { kind: 'free' } | { kind: 'fixed' } | { kind: 'slide'; from: Vec; to: Vec };

/**
 * Lo que puede moverse un nudo. Libre si no es de ningún muro fijo (bloqueado o con una ventana
 * bloqueada). Si une solo dos muros fijos en línea e iguales (un muro bloqueado partido en dos, o en
 * el que acaba un tabique), se desliza por ellos sin pisar sus huecos ni llegar a sus extremos: el muro
 * sigue igual. Si no, se queda donde está.
 */
export function nodeFreedom(plan: Plan, id: Id): NodeFreedom {
  const pinned = wallsAtNode(plan, id).filter((w) => wallPinned(plan, w));
  if (!pinned.length) return { kind: 'free' };
  const [w1, w2] = pinned;
  if (pinned.length !== 2 || w1.kind !== w2.kind || Math.abs(w1.thickness - w2.thickness) > 0.01 || w1.height !== w2.height) return { kind: 'fixed' };
  const n = nodePos(plan, id);
  const e1 = nodePos(plan, otherEnd(w1, id));
  const e2 = nodePos(plan, otherEnd(w2, id));
  const d1 = norm(sub(e1, n));
  const d2 = norm(sub(e2, n));
  if (Math.abs(cross(d1, d2)) > 0.001 || dot(d1, d2) > 0) return { kind: 'fixed' };
  // Hacia cada lado, hasta el primer hueco de ese muro o hasta 1 cm de su otro extremo.
  const reach = (w: Wall, length: number) => {
    let r = length - 1;
    for (const o of openingsOfWall(plan, w.id)) {
      const [s, e] = openingRange(o);
      r = Math.min(r, w.a === id ? s : length - e);
    }
    return Math.max(0, r);
  };
  return { kind: 'slide', from: add(n, mul(d1, reach(w1, dist(n, e1)))), to: add(n, mul(d2, reach(w2, dist(n, e2)))) };
}

/** Dónde queda un nudo que se quiere llevar a p: igual, sin moverse o deslizado por su muro bloqueado. */
export function constrainNode(plan: Plan, id: Id, p: Vec): Vec {
  const fr = nodeFreedom(plan, id);
  if (fr.kind === 'free') return p;
  if (fr.kind === 'fixed') return nodePos(plan, id);
  return projectOnSegment(p, fr.from, fr.to).point;
}

/**
 * Mueve nudos a posiciones nuevas; los muros unidos se estiran con ellos. Los nudos de los muros
 * bloqueados (o con una ventana bloqueada) no se mueven, o solo se deslizan por el muro (constrainNode).
 */
export function moveNodes(plan: Plan, wanted: Record<Id, Vec>): Plan {
  const positions: Record<Id, Vec> = {};
  for (const id of Object.keys(wanted)) {
    if (!plan.nodes[id]) continue;
    const p = constrainNode(plan, id, wanted[id]);
    if (dist(p, plan.nodes[id]) > 1e-9) positions[id] = p;
  }
  const moved = Object.keys(positions);
  if (!moved.length) return plan;
  const after = setNodes(
    plan,
    moved.map((id) => ({ id, x: positions[id].x, y: positions[id].y })),
  );
  const delta = (id: Id): Vec | null => (positions[id] && plan.nodes[id] ? sub(positions[id], plan.nodes[id]) : null);
  const reproject: Id[] = [];
  for (const w of Object.values(plan.walls)) {
    const da = delta(w.a);
    const db = delta(w.b);
    if (!da && !db) continue;
    const rigid = da && db && Math.abs(da.x - db.x) < 1e-9 && Math.abs(da.y - db.y) < 1e-9;
    if (!rigid) reproject.push(w.id);
  }
  return reprojectOpenings(plan, after, reproject);
}

/**
 * Desplaza un muro entero (sus dos nudos) sin romper las uniones. Un extremo que está en un muro
 * bloqueado se desliza por él para que el muro siga con la misma dirección; si no cabe todo el
 * desplazamiento (se toparía con un hueco o con el final), llega hasta donde puede. Un extremo que no
 * se puede mover deja el muro donde está.
 */
export function moveWall(plan: Plan, wallId: Id, delta: Vec): Plan {
  const w = plan.walls[wallId];
  if (!w) return plan;
  const u = wallFrame(plan, w).u;
  const ends = [w.a, w.b].map((id) => ({ id, p: nodePos(plan, id), fr: nodeFreedom(plan, id) }));
  // Dónde va cada extremo si el muro se mueve k veces delta (null: no puede).
  const at = (k: number): Vec[] | null => {
    const out: Vec[] = [];
    for (const { p, fr } of ends) {
      const want = add(p, mul(delta, k));
      if (fr.kind === 'free') out.push(want);
      else if (k === 0) out.push(p);
      else if (fr.kind === 'fixed') return null;
      else {
        // El cruce de la recta del muro movido con el tramo por el que se puede deslizar.
        const l = sub(fr.to, fr.from);
        const c = cross(l, u);
        if (Math.abs(c) < 1e-9) return null;
        const s = cross(sub(want, fr.from), u) / c;
        if (s < -1e-9 || s > 1 + 1e-9) return null;
        out.push(add(fr.from, mul(l, clamp(s, 0, 1))));
      }
    }
    return out;
  };
  let to = at(1);
  if (!to) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (at(mid)) lo = mid;
      else hi = mid;
    }
    to = at(lo)!;
  }
  return moveNodes(plan, { [w.a]: to[0], [w.b]: to[1] });
}

/**
 * Qué extremo se mueve al cambiar la longitud de un muro: el final, o el inicio si el final es de un
 * muro bloqueado; null si no se puede (el muro está bloqueado o lo están los dos extremos).
 */
export function lengthEnd(plan: Plan, w: Wall): 'a' | 'b' | null {
  if (wallPinned(plan, w)) return null;
  if (nodeFreedom(plan, w.b).kind === 'free') return 'b';
  return nodeFreedom(plan, w.a).kind === 'free' ? 'a' : null;
}

/** Cambia la longitud de un muro moviendo su nudo final (o el de inicio: lengthEnd). */
export function setWallLength(plan: Plan, wallId: Id, length: number): Plan {
  const w = plan.walls[wallId];
  if (!w || length < 1) return plan;
  const f = wallFrame(plan, w);
  const end = lengthEnd(plan, w);
  if (!end) return plan;
  return moveNodes(plan, end === 'b' ? { [w.b]: add(f.a, mul(f.u, length)) } : { [w.a]: add(f.b, mul(f.u, -length)) });
}

/** Une dos nudos en uno. Los muros que quedan sin longitud o repetidos desaparecen. */
export function mergeNodes(plan: Plan, keepId: Id, dropId: Id): Plan {
  if (keepId === dropId || !plan.nodes[keepId] || !plan.nodes[dropId]) return plan;
  const walls: Record<Id, Wall> = {};
  const touched: Id[] = [];
  const removed = new Set<Id>();
  const pairs = new Set<string>();
  const pairKey = (w: Wall) => [w.a, w.b].sort().join('|');
  // Primero los muros que no tocan el nudo que desaparece, para conservarlos si hay repetidos.
  const ordered = Object.values(plan.walls).sort((p, q) => {
    const tp = p.a === dropId || p.b === dropId ? 1 : 0;
    const tq = q.a === dropId || q.b === dropId ? 1 : 0;
    return tp - tq;
  });
  for (const w of ordered) {
    let next = w;
    if (w.a === dropId || w.b === dropId) {
      next = { ...w, a: w.a === dropId ? keepId : w.a, b: w.b === dropId ? keepId : w.b };
      touched.push(w.id);
    }
    const key = pairKey(next);
    if (next.a === next.b || pairs.has(key)) {
      removed.add(w.id);
      continue;
    }
    pairs.add(key);
    walls[next.id] = next;
  }
  const nodes = { ...plan.nodes };
  delete nodes[dropId];
  const openings: Record<Id, Opening> = {};
  for (const o of Object.values(plan.openings)) if (!removed.has(o.wallId)) openings[o.id] = o;
  const after: Plan = { ...plan, nodes, walls, openings };
  return reprojectOpenings(plan, after, touched);
}

// ---------------------------------------------------------------------------
// Muros

export interface WallProps {
  thickness: number;
  height: number;
  kind: WallKind;
}

/**
 * Parte un muro en el punto indicado (proyectado sobre él). Si el punto cae dentro de un hueco,
 * se parte en el borde del hueco más cercano. Devuelve el nudo del corte, que puede ser un extremo.
 */
export function splitWall(plan: Plan, wallId: Id, point: Vec): [Plan, Id] {
  const wall = plan.walls[wallId];
  const f = wallFrame(plan, wall);
  let d = projectOnSegment(point, f.a, f.b).tc * f.length;
  const ops = openingsOfWall(plan, wallId);
  for (const o of ops) {
    const [s, e] = openingRange(o);
    if (d > s + EPS && d < e - EPS) d = d - s < e - d ? s : e;
  }
  if (d < EPS) return [plan, wall.a];
  if (d > f.length - EPS) return [plan, wall.b];
  const [p1, nodeId] = addNode(plan, add(f.a, mul(f.u, d)));
  const first: Wall = { ...wall, b: nodeId };
  const second: Wall = { ...wall, id: newId('w'), a: nodeId };
  const openings = { ...p1.openings };
  for (const o of ops) {
    if (o.offset >= d) openings[o.id] = { ...o, wallId: second.id, offset: o.offset - d };
  }
  return [{ ...p1, walls: { ...p1.walls, [first.id]: first, [second.id]: second }, openings }, nodeId];
}

export type Target = { kind: 'node'; id: Id } | { kind: 'wall'; id: Id; point: Vec } | { kind: 'free'; point: Vec };

export function targetPoint(plan: Plan, t: Target): Vec {
  if (t.kind === 'node') return nodePos(plan, t.id);
  return t.point;
}

/** Devuelve el nudo para un destino, creándolo si hace falta (partiendo el muro si cae sobre uno). */
export function resolveTarget(plan: Plan, t: Target): [Plan, Id] {
  if (t.kind === 'node' && plan.nodes[t.id]) return [plan, t.id];
  const p = targetPoint(plan, t);
  const existing = nodeAt(plan, p);
  if (existing) return [plan, existing];
  // El muro puede haberse partido antes en esta misma operación: busca el tramo que contiene el punto.
  // Un punto libre que cae justo sobre un muro (por ejemplo, al escribir la longitud exacta) también lo
  // parte, para que el plano siga cerrando estancias.
  const tol = t.kind === 'wall' ? 1 : EPS;
  const candidates = (t.kind === 'wall' ? [plan.walls[t.id], ...Object.values(plan.walls)] : Object.values(plan.walls)).filter(Boolean) as Wall[];
  for (const w of candidates) {
    const f = wallFrame(plan, w);
    if (projectOnSegment(p, f.a, f.b).dist < tol) return splitWall(plan, w.id, p);
  }
  return addNode(plan, p);
}

function wallBetween(plan: Plan, p: Id, q: Id): Wall | undefined {
  return Object.values(plan.walls).find((w) => (w.a === p && w.b === q) || (w.a === q && w.b === p));
}

export interface AddWallResult {
  plan: Plan;
  wallIds: Id[];
  startNode: Id;
  endNode: Id;
}

/**
 * Añade un muro entre dos destinos. Si cruza otros muros o pasa por nudos existentes, se parte
 * en esos puntos y se parten también los muros cruzados, para que todas las uniones sean nudos.
 */
export function addWall(plan: Plan, from: Target, to: Target, props: WallProps): AddWallResult {
  let p = plan;
  let startNode: Id;
  let endNode: Id;
  [p, startNode] = resolveTarget(p, from);
  [p, endNode] = resolveTarget(p, to);
  if (startNode === endNode) return { plan, wallIds: [], startNode, endNode };
  const A = nodePos(p, startNode);
  const B = nodePos(p, endNode);
  const L = dist(A, B);
  if (L < 1) return { plan, wallIds: [], startNode, endNode };
  const tEps = EPS / L;
  const stops: { t: number; id: Id }[] = [];
  // Nudos existentes por los que pasa el muro.
  for (const n of Object.values(p.nodes)) {
    if (n.id === startNode || n.id === endNode) continue;
    const pr = projectOnSegment(n, A, B);
    if (pr.dist < EPS && pr.t > tEps && pr.t < 1 - tEps) stops.push({ t: pr.t, id: n.id });
  }
  // Muros que cruza.
  for (const w of Object.values(p.walls)) {
    if (w.a === startNode || w.b === startNode || w.a === endNode || w.b === endNode) continue;
    const f = wallFrame(p, w);
    const hit = segmentIntersection(A, B, f.a, f.b);
    if (!hit) continue;
    const uEps = EPS / f.length;
    if (hit.t <= tEps || hit.t >= 1 - tEps || hit.u <= uEps || hit.u >= 1 - uEps) continue;
    let nodeId: Id;
    [p, nodeId] = splitWall(p, w.id, hit.point);
    stops.push({ t: hit.t, id: nodeId });
  }
  stops.sort((s, q) => s.t - q.t);
  const chain = [startNode, ...stops.map((s) => s.id), endNode].filter((id, i, arr) => i === 0 || arr[i - 1] !== id);
  const walls = { ...p.walls };
  const wallIds: Id[] = [];
  for (let i = 0; i < chain.length - 1; i++) {
    const [s, e] = [chain[i], chain[i + 1]];
    if (wallBetween({ ...p, walls }, s, e)) continue;
    const w: Wall = { id: newId('w'), a: s, b: e, thickness: props.thickness, height: props.height, kind: props.kind };
    walls[w.id] = w;
    wallIds.push(w.id);
  }
  return { plan: { ...p, walls }, wallIds, startNode, endNode };
}

export function updateWalls(plan: Plan, ids: Id[], patch: Partial<Omit<Wall, 'id' | 'a' | 'b'>>): Plan {
  const walls = { ...plan.walls };
  for (const id of ids) if (walls[id]) walls[id] = { ...walls[id], ...patch };
  return { ...plan, walls };
}

/** Si un nudo une solo dos muros alineados e iguales, los convierte en uno. */
export function canJoinAtNode(plan: Plan, nodeId: Id): boolean {
  const ws = wallsAtNode(plan, nodeId);
  if (ws.length !== 2) return false;
  const [w1, w2] = ws;
  if (w1.kind !== w2.kind || Math.abs(w1.thickness - w2.thickness) > 0.01 || !!w1.locked !== !!w2.locked) return false;
  const n = nodePos(plan, nodeId);
  const d1 = norm(sub(nodePos(plan, otherEnd(w1, nodeId)), n));
  const d2 = norm(sub(nodePos(plan, otherEnd(w2, nodeId)), n));
  return Math.abs(cross(d1, d2)) < 0.01 && dot(d1, d2) < 0;
}

export function joinAtNode(plan: Plan, nodeId: Id): Plan {
  if (!canJoinAtNode(plan, nodeId)) return plan;
  const [w1, w2] = wallsAtNode(plan, nodeId);
  const merged: Wall = { ...w1, a: otherEnd(w1, nodeId), b: otherEnd(w2, nodeId) };
  const walls = { ...plan.walls, [w1.id]: merged };
  delete walls[w2.id];
  const nodes = { ...plan.nodes };
  delete nodes[nodeId];
  const f = wallFrame({ ...plan, nodes, walls }, merged);
  const openings = { ...plan.openings };
  for (const o of Object.values(plan.openings)) {
    if (o.wallId !== w1.id && o.wallId !== w2.id) continue;
    openings[o.id] = placeOnWall(o, wallFrame(plan, plan.walls[o.wallId]), f, w1.id);
  }
  return { ...plan, nodes, walls, openings };
}

// ---------------------------------------------------------------------------
// Huecos

export interface OpeningProps {
  wallId: Id;
  kind: OpeningKind;
  offset: number;
  width: number;
  side?: 1 | -1;
  hinge?: 'a' | 'b';
  /** Solo en la puerta doble: exterior (acristalada, a terraza o balcón). */
  exterior?: boolean;
}

export function addOpening(plan: Plan, props: OpeningProps): [Plan, Id] {
  const d = OPENING_DEFAULTS[props.kind];
  const o: Opening = {
    id: newId('o'),
    wallId: props.wallId,
    kind: props.kind,
    offset: props.offset,
    width: props.width,
    sill: d.sill,
    head: d.head,
    hinge: props.hinge ?? 'a',
    side: props.side ?? 1,
    ...(props.kind === 'doble' && props.exterior ? { exterior: true, head: DOUBLE_EXTERIOR.head } : {}),
  };
  return [{ ...plan, openings: { ...plan.openings, [o.id]: o } }, o.id];
}

/** Cambia los acabados generales (pestaña Acabados); sin nada, los quita. */
export function setGeneral(plan: Plan, general: GeneralFinish | undefined): Plan {
  const clean = cleanGeneral(general);
  if (!clean) {
    if (!plan.general) return plan;
    const { general: _drop, ...rest } = plan;
    return rest;
  }
  return { ...plan, general: clean };
}

export function updateOpening(plan: Plan, id: Id, patch: Partial<Omit<Opening, 'id'>>): Plan {
  const o = plan.openings[id];
  if (!o) return plan;
  return { ...plan, openings: { ...plan.openings, [id]: { ...o, ...patch } } };
}

// ---------------------------------------------------------------------------
// Etiquetas de estancias

/** Crea o cambia la etiqueta de una estancia. Al crearla hay que dar su posición. */
export function upsertRoomTag(plan: Plan, tag: Partial<RoomTag>): [Plan, Id] {
  const id = tag.id ?? newId('r');
  const base: RoomTag = plan.rooms[id] ?? { id, x: 0, y: 0, name: '', use: null };
  const next: RoomTag = { ...base, ...tag, id };
  return [{ ...plan, rooms: { ...plan.rooms, [id]: next } }, id];
}

export function removeRoomTags(plan: Plan, ids: Id[]): Plan {
  if (!ids.some((id) => plan.rooms[id])) return plan;
  const rooms = { ...plan.rooms };
  for (const id of ids) delete rooms[id];
  return { ...plan, rooms };
}

// ---------------------------------------------------------------------------
// Selección

export interface Selection {
  walls: Id[];
  openings: Id[];
  nodes: Id[];
  furniture: Id[];
  fixtures: Id[];
  structure: Id[];
  /** Punto dentro de la estancia seleccionada (las estancias se calculan, no tienen id fijo). */
  room: Vec | null;
}

export const emptySelection = (): Selection => ({ walls: [], openings: [], nodes: [], furniture: [], fixtures: [], structure: [], room: null });

// ---------------------------------------------------------------------------
// Borrado

export function deleteItems(plan: Plan, sel: Partial<Selection>): Plan {
  // Lo bloqueado no se borra: ni los muros fijos (bloqueados o con un hueco bloqueado), ni sus nudos
  // (se llevarían el muro), ni los huecos, los muebles, las instalaciones o la estructura bloqueados.
  const keep = kept(plan, sel);
  const wallSet = new Set((sel.walls ?? []).filter((id) => !keep.walls.includes(id)));
  const nodeSet = new Set((sel.nodes ?? []).filter((id) => !keep.nodes.includes(id)));
  for (const w of Object.values(plan.walls)) if (nodeSet.has(w.a) || nodeSet.has(w.b)) wallSet.add(w.id);
  const walls: Record<Id, Wall> = {};
  for (const w of Object.values(plan.walls)) if (!wallSet.has(w.id)) walls[w.id] = w;
  const openSet = new Set((sel.openings ?? []).filter((id) => !keep.openings.includes(id)));
  const openings: Record<Id, Opening> = {};
  for (const o of Object.values(plan.openings)) if (!openSet.has(o.id) && walls[o.wallId]) openings[o.id] = o;
  const used = new Set<Id>();
  for (const w of Object.values(walls)) used.add(w.a).add(w.b);
  const nodes: Record<Id, PlanNode> = {};
  for (const n of Object.values(plan.nodes)) if (used.has(n.id)) nodes[n.id] = n;
  let furniture = plan.furniture;
  if (sel.furniture?.length) {
    furniture = { ...plan.furniture };
    for (const id of sel.furniture) if (!furniture[id]?.locked) delete furniture[id];
  }
  let fixtures = plan.fixtures;
  if (sel.fixtures?.length) {
    fixtures = { ...plan.fixtures };
    for (const id of sel.fixtures) if (!fixtures[id]?.locked) delete fixtures[id];
  }
  // La estructura bloqueada no se borra.
  let structure = plan.structure;
  if (sel.structure?.length) {
    structure = { ...plan.structure };
    for (const id of sel.structure) if (!structure[id]?.locked) delete structure[id];
  }
  // Un grupo que se queda con un solo elemento deja de serlo.
  return normalizeGroups({ ...plan, nodes, walls, openings, furniture, fixtures, structure });
}

/** De lo que se quiere borrar, lo que se queda por estar bloqueado (o por llevarse algo bloqueado). */
export function kept(plan: Plan, sel: Partial<Selection>): Kept {
  return {
    walls: (sel.walls ?? []).filter((id) => plan.walls[id] && wallPinned(plan, plan.walls[id])),
    nodes: (sel.nodes ?? []).filter((id) => plan.nodes[id] && nodeFreedom(plan, id).kind !== 'free'),
    openings: (sel.openings ?? []).filter((id) => plan.openings[id]?.locked),
    structure: (sel.structure ?? []).filter((id) => plan.structure[id]?.locked),
    furniture: (sel.furniture ?? []).filter((id) => plan.furniture[id]?.locked),
    fixtures: (sel.fixtures ?? []).filter((id) => plan.fixtures[id]?.locked),
  };
}

export type Kept = Pick<Selection, 'walls' | 'nodes' | 'openings' | 'structure' | 'furniture' | 'fixtures'>;

/** Cuántas cosas hay en una selección (sin contar la estancia). */
export const selectionCount = (s: Partial<Kept>): number =>
  (s.walls?.length ?? 0) + (s.nodes?.length ?? 0) + (s.openings?.length ?? 0) + (s.structure?.length ?? 0) + (s.furniture?.length ?? 0) + (s.fixtures?.length ?? 0);

/**
 * Deja los grupos en orden: un grupo con menos de dos elementos se deshace, se quitan los que no tienen
 * ninguno y se crean los que faltan. Devuelve el mismo plano si no hay nada que cambiar.
 */
export function normalizeGroups(plan: Plan): Plan {
  const count = new Map<Id, number>();
  for (const f of Object.values(plan.furniture)) if (f.group) count.set(f.group, (count.get(f.group) ?? 0) + 1);
  let furniture = plan.furniture;
  for (const f of Object.values(plan.furniture)) {
    if (!f.group || (count.get(f.group) ?? 0) >= 2) continue;
    if (furniture === plan.furniture) furniture = { ...plan.furniture };
    const { group: _drop, ...rest } = f;
    furniture[f.id] = rest;
  }
  const old = plan.groups ?? {};
  const groups: Record<Id, FurnitureGroup> = {};
  for (const [gid, n] of count) if (n >= 2) groups[gid] = old[gid] ?? { id: gid, name: '', rotation: 0 };
  const same = plan.groups && Object.keys(groups).length === Object.keys(old).length && Object.keys(groups).every((k) => groups[k] === old[k]);
  return furniture === plan.furniture && same ? plan : { ...plan, furniture, groups };
}

// ---------------------------------------------------------------------------
// Escala

/** Escala lo dibujado alrededor de un punto (al recalibrar). Los grosores no cambian. */
export function scalePlan(plan: Plan, center: Vec, k: number): Plan {
  const nodes: Record<Id, PlanNode> = {};
  for (const n of Object.values(plan.nodes)) {
    const p = add(center, mul(sub(n, center), k));
    nodes[n.id] = { ...n, x: p.x, y: p.y };
  }
  const openings: Record<Id, Opening> = {};
  for (const o of Object.values(plan.openings)) openings[o.id] = { ...o, offset: o.offset * k, width: o.width * k };
  const rooms: Record<Id, RoomTag> = {};
  for (const r of Object.values(plan.rooms)) {
    const p = add(center, mul(sub(r, center), k));
    rooms[r.id] = { ...r, x: p.x, y: p.y };
  }
  // Los muebles se mueven con el plano, pero sus medidas son reales y no se escalan.
  const furniture: Record<Id, Furniture> = {};
  for (const m of Object.values(plan.furniture)) {
    const p = add(center, mul(sub(m, center), k));
    furniture[m.id] = { ...m, x: p.x, y: p.y };
  }
  const fixtures: Record<Id, Fixture> = {};
  for (const f of Object.values(plan.fixtures)) {
    const p = add(center, mul(sub(f, center), k));
    fixtures[f.id] = { ...f, x: p.x, y: p.y };
  }
  // La estructura también se mueve; las vigas van de muro a muro y se alargan con el plano.
  const structure: Record<Id, Structure> = {};
  for (const e of Object.values(plan.structure)) {
    const p = add(center, mul(sub(e, center), k));
    structure[e.id] = { ...e, x: p.x, y: p.y, ...(e.kind === 'viga' ? { width: e.width * k } : {}) };
  }
  return { ...plan, nodes, openings, rooms, furniture, fixtures, structure };
}

// ---------------------------------------------------------------------------
// Dibujo

/**
 * Tramos macizos de un muro, como pares [inicio, fin] medidos desde el nudo a. Los extremos que
 * hacen esquina se alargan medio grosor del otro muro para cerrar la esquina.
 */
export function wallPieces(plan: Plan, wall: Wall): [number, number][] {
  const f = wallFrame(plan, wall);
  const ext = (nodeId: Id, dir: Vec): number => {
    let best = 0;
    for (const o of wallsAtNode(plan, nodeId)) {
      if (o.id === wall.id || isSeparator(o)) continue; // las separaciones no tienen grosor
      const od = norm(sub(nodePos(plan, otherEnd(o, nodeId)), nodePos(plan, nodeId)));
      const colinear = Math.abs(cross(od, dir)) < 0.02;
      if (colinear && dot(od, dir) > 0) return 0; // el muro sigue recto: sin alargar
      if (!colinear) best = Math.max(best, o.thickness / 2);
    }
    return best;
  };
  const extA = ext(wall.a, mul(f.u, -1));
  const extB = ext(wall.b, f.u);
  const pieces: [number, number][] = [];
  let cur = extA ? -extA : 0;
  for (const o of openingsOfWall(plan, wall.id)) {
    const [s, e] = openingRange(o);
    const cs = clamp(s, 0, f.length);
    const ce = clamp(e, 0, f.length);
    if (cs > cur) pieces.push([cur, cs]);
    cur = Math.max(cur, ce);
  }
  if (f.length + extB > cur) pieces.push([cur, f.length + extB]);
  return pieces;
}

/** Polígono de un tramo de muro. */
export function piecePolygon(f: WallFrame, s: number, e: number, thickness: number): Vec[] {
  const h = thickness / 2;
  const p0 = add(f.a, mul(f.u, s));
  const p1 = add(f.a, mul(f.u, e));
  return [add(p0, mul(f.n, h)), add(p1, mul(f.n, h)), add(p1, mul(f.n, -h)), add(p0, mul(f.n, -h))];
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Contorno de lo dibujado, guardado por muros y nudos (las cotas lo piden en cada zum). */
const boundsCache = new WeakMap<Record<Id, Wall>, { nodes: Record<Id, PlanNode>; bounds: Bounds | null }>();

export function planBounds(plan: Plan): Bounds | null {
  const hit = boundsCache.get(plan.walls);
  if (hit && hit.nodes === plan.nodes) return hit.bounds && { ...hit.bounds };
  const bounds = computeBounds(plan);
  boundsCache.set(plan.walls, { nodes: plan.nodes, bounds });
  return bounds && { ...bounds };
}

function computeBounds(plan: Plan): Bounds | null {
  const ws = Object.values(plan.walls);
  if (!ws.length) return null;
  let b: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const w of ws) {
    const f = wallFrame(plan, w);
    for (const [s, e] of wallPieces(plan, w)) {
      for (const p of piecePolygon(f, s, e, w.thickness)) {
        b = { minX: Math.min(b.minX, p.x), minY: Math.min(b.minY, p.y), maxX: Math.max(b.maxX, p.x), maxY: Math.max(b.maxY, p.y) };
      }
    }
  }
  return b;
}

// ---------------------------------------------------------------------------
// Búsqueda bajo el cursor

export function nearestNode(plan: Plan, p: Vec, maxDist: number, exclude?: Set<Id>): PlanNode | null {
  let best: PlanNode | null = null;
  let bestD = maxDist;
  for (const n of Object.values(plan.nodes)) {
    if (exclude?.has(n.id)) continue;
    const d = dist(n, p);
    if (d <= bestD) {
      best = n;
      bestD = d;
    }
  }
  return best;
}

export function nearestWall(plan: Plan, p: Vec, maxDist: number, exclude?: Set<Id>): { wall: Wall; point: Vec; offset: number; dist: number } | null {
  let best: { wall: Wall; point: Vec; offset: number; dist: number } | null = null;
  for (const w of Object.values(plan.walls)) {
    if (exclude?.has(w.id)) continue;
    const f = wallFrame(plan, w);
    const pr = projectOnSegment(p, f.a, f.b);
    const limit = Math.max(maxDist, w.thickness / 2);
    if (pr.dist <= limit && (!best || pr.dist < best.dist)) best = { wall: w, point: pr.point, offset: pr.tc * f.length, dist: pr.dist };
  }
  return best;
}

export function openingAt(plan: Plan, p: Vec, tol: number): Opening | null {
  let best: Opening | null = null;
  let bestD = Infinity;
  for (const o of Object.values(plan.openings)) {
    const w = plan.walls[o.wallId];
    if (!w) continue;
    const f = wallFrame(plan, w);
    const [s, e] = openingRange(o);
    const pr = projectOnSegment(p, add(f.a, mul(f.u, s)), add(f.a, mul(f.u, e)));
    const d = pr.dist;
    if (d <= w.thickness / 2 + tol && d < bestD) {
      best = o;
      bestD = d;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Carga segura

/** Limpia un plano leído de disco: quita referencias rotas y valores no numéricos. */
export function sanitizePlan(input: unknown): Plan {
  const src = (input ?? {}) as Partial<Plan>;
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const nodes: Record<Id, PlanNode> = {};
  for (const n of Object.values(src.nodes ?? {})) if (n && typeof n.id === 'string') nodes[n.id] = { id: n.id, x: num(n.x, 0), y: num(n.y, 0) };
  const walls: Record<Id, Wall> = {};
  for (const w of Object.values(src.walls ?? {})) {
    if (!w || !nodes[w.a] || !nodes[w.b] || w.a === w.b) continue;
    const { locked, ...wall } = w;
    walls[w.id] = { ...wall, thickness: num(w.thickness, 10), height: num(w.height, 260), ...(locked === true ? { locked } : {}) };
  }
  const openings: Record<Id, Opening> = {};
  for (const o of Object.values(src.openings ?? {})) {
    if (!o || !walls[o.wallId]) continue;
    const { look: rawLook, position: rawPosition, locked, windowType: _t, leaves: _l, shutter: _s, inside: _i, ...rest } = o;
    const look = cleanDoorLook(rawLook);
    openings[o.id] = {
      ...rest,
      offset: num(o.offset, 0),
      width: num(o.width, 80),
      sill: num(o.sill, 0),
      head: num(o.head, 210),
      ...(look ? { look } : {}),
      ...(rawPosition === 'cerrada' || rawPosition === 'entreabierta' ? { position: rawPosition } : {}),
      // Solo las ventanas tienen hojas de ventana y persiana.
      ...(locked === true ? { locked } : {}),
      ...(isWindowKind(o.kind) ? cleanWindow(o as unknown as Record<string, unknown>) : {}),
    };
  }
  const used = new Set<Id>();
  for (const w of Object.values(walls)) used.add(w.a).add(w.b);
  for (const id of Object.keys(nodes)) if (!used.has(id)) delete nodes[id];
  const rooms: Record<Id, RoomTag> = {};
  for (const r of Object.values(src.rooms ?? {})) {
    if (!r || typeof r.id !== 'string') continue;
    const finish = cleanFinish(r.finish);
    rooms[r.id] = { id: r.id, x: num(r.x, 0), y: num(r.y, 0), name: typeof r.name === 'string' ? r.name : '', use: r.use ?? null, ...(finish ? { finish } : {}) };
  }
  const furniture: Record<Id, Furniture> = {};
  for (const m of Object.values(src.furniture ?? {})) {
    if (!m || typeof m.id !== 'string' || typeof m.type !== 'string') continue;
    furniture[m.id] = {
      id: m.id,
      type: m.type,
      label: typeof m.label === 'string' ? m.label : '',
      x: num(m.x, 0),
      y: num(m.y, 0),
      rotation: num(m.rotation, 0),
      width: Math.max(1, num(m.width, 60)),
      depth: Math.max(1, num(m.depth, 60)),
      height: Math.max(1, num(m.height, 80)),
      elevation: Math.max(0, num(m.elevation, 0)),
      mirror: !!m.mirror,
    };
    const kind = figureKind(m.type);
    if (kind) furniture[m.id].figure = sanitizeLook(m.figure, kind);
    if (typeof m.group === 'string' && m.group) furniture[m.id].group = m.group;
    const options = cleanOptions(m.options);
    if (options) furniture[m.id].options = options;
    if (m.locked === true) furniture[m.id].locked = true;
  }
  const groups: Record<Id, FurnitureGroup> = {};
  for (const g of Object.values(src.groups ?? {})) {
    if (!g || typeof g.id !== 'string') continue;
    groups[g.id] = { id: g.id, name: typeof g.name === 'string' ? g.name : '', rotation: num(g.rotation, 0) };
  }
  const fixtures: Record<Id, Fixture> = {};
  for (const f of Object.values(src.fixtures ?? {})) {
    if (!f || typeof f.id !== 'string' || typeof f.kind !== 'string') continue;
    fixtures[f.id] = { id: f.id, kind: f.kind, x: num(f.x, 0), y: num(f.y, 0), rotation: num(f.rotation, 0), height: Math.max(0, num(f.height, 30)) };
    if (f.locked === true) fixtures[f.id].locked = true;
  }
  const structure: Record<Id, Structure> = {};
  for (const e of Object.values(src.structure ?? {})) {
    if (!e || typeof e.id !== 'string' || !STRUCTURE_KINDS.includes(e.kind)) continue;
    const item: Structure = {
      id: e.id,
      kind: e.kind,
      x: num(e.x, 0),
      y: num(e.y, 0),
      rotation: num(e.rotation, 0),
      width: Math.max(1, num(e.width, 30)),
      depth: Math.max(1, num(e.depth, 30)),
    };
    if (e.kind === 'viga') item.drop = Math.max(1, num(e.drop, 30));
    if (e.kind === 'bajante') {
      item.use = e.use === 'pluviales' ? 'pluviales' : 'fecales';
      const box = num(e.box, 0);
      if (box > 0) item.box = Math.max(item.width, box);
    }
    if (e.locked === true) item.locked = true;
    structure[e.id] = item;
  }
  const general = cleanGeneral(src.general);
  return normalizeGroups({ nodes, walls, openings, rooms, furniture, fixtures, structure, groups, ...(general ? { general } : {}) });
}

const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

/** Opciones elegidas de un mueble: solo textos cortos (las que no conozca el catálogo se ignoran al dibujarlo). */
export function cleanOptions(input: unknown): Record<string, string> | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) if (k.length <= 20 && typeof v === 'string' && v && v.length <= 40) out[k] = v;
  return Object.keys(out).length ? out : undefined;
}

/** Acabados generales leídos de un fichero: suelo, techo y puertas. */
export function cleanGeneral(input: unknown): GeneralFinish | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const s = input as Record<string, unknown>;
  const out: GeneralFinish = {};
  if (typeof s.floor === 'string' && s.floor) out.floor = s.floor as FloorKind;
  if (out.floor && isColor(s.floorColor)) out.floorColor = s.floorColor;
  if (isColor(s.ceilingColor)) out.ceilingColor = s.ceilingColor;
  const door = cleanDoorLook(s.door);
  if (door) out.door = door;
  return Object.keys(out).length ? out : undefined;
}

/** Acabados leídos de un fichero: solo lo que tiene sentido. */
function cleanFinish(f: unknown): RoomFinish | null {
  if (!f || typeof f !== 'object') return null;
  const s = f as Record<string, unknown>;
  const out: RoomFinish = {};
  if (typeof s.floor === 'string') out.floor = s.floor as FloorKind;
  if (isColor(s.floorColor)) out.floorColor = s.floorColor;
  if (isColor(s.paint)) out.paint = s.paint;
  if (typeof s.tile === 'number' && Number.isFinite(s.tile) && s.tile > 0) out.tile = s.tile;
  if (isColor(s.tileColor)) out.tileColor = s.tileColor;
  if (typeof s.ceiling === 'number' && Number.isFinite(s.ceiling) && s.ceiling > 0) out.ceiling = s.ceiling;
  if (isColor(s.ceilingColor)) out.ceilingColor = s.ceilingColor;
  return Object.keys(out).length ? out : null;
}


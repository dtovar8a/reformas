// Muebles en el plano: operaciones puras e imán a las paredes.
//
// Cada mueble tiene sus propios ejes: x a lo ancho y, a lo hondo, de la trasera al frente. Girado
// θ grados (en el sentido de las agujas del reloj en pantalla, con y hacia abajo):
//   ux = (cos θ, sin θ)   uy = (−sin θ, cos θ)

import { figureKind, isFigureType, sanitizeLook } from './figures';
import { add, dot, mul, sub } from './geometry';
import { newId } from './ids';
import { cleanOptions, wallFrame } from './plan';
import type { Furniture, Id, Plan, Vec } from './types';
import { isSeparator } from './types';

export const normDeg = (d: number): number => {
  const r = ((d % 360) + 360) % 360;
  return Math.abs(r - 360) < 1e-9 ? 0 : r;
};

export function furnitureAxes(rotation: number): { ux: Vec; uy: Vec } {
  const t = (rotation * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  return { ux: { x: c, y: s }, uy: { x: -s, y: c } };
}

type Footprint = Pick<Furniture, 'x' | 'y' | 'rotation' | 'width' | 'depth'>;

/** Esquinas en planta: trasera izquierda, trasera derecha, frente derecha, frente izquierda. */
export function furnitureCorners(f: Footprint): Vec[] {
  const { ux, uy } = furnitureAxes(f.rotation);
  const c = { x: f.x, y: f.y };
  const hw = f.width / 2;
  const hd = f.depth / 2;
  const at = (a: number, b: number) => add(c, add(mul(ux, a), mul(uy, b)));
  return [at(-hw, -hd), at(hw, -hd), at(hw, hd), at(-hw, hd)];
}

/** Punto del plano en los ejes del mueble (desde su centro). */
export function toLocal(f: Footprint, p: Vec): Vec {
  const { ux, uy } = furnitureAxes(f.rotation);
  const d = sub(p, { x: f.x, y: f.y });
  return { x: dot(d, ux), y: dot(d, uy) };
}

export function pointInFurniture(f: Footprint, p: Vec, tol = 0): boolean {
  const l = toLocal(f, p);
  return Math.abs(l.x) <= f.width / 2 + tol && Math.abs(l.y) <= f.depth / 2 + tol;
}

/** Mueble bajo el punto; si hay varios, el más pequeño (una mesilla sobre una alfombra). */
export function furnitureAt(plan: Plan, p: Vec, tol = 0): Furniture | null {
  let best: Furniture | null = null;
  for (const f of Object.values(plan.furniture)) {
    if (!pointInFurniture(f, p, tol)) continue;
    if (!best || f.width * f.depth < best.width * best.depth) best = f;
  }
  return best;
}

/**
 * Altura a la que queda algo puesto en p encima de los muebles: la superficie más alta de los que
 * tiene debajo (`surface` da la de cada uno, o null si no sirve de apoyo), o 0, el suelo.
 */
export function restElevation(plan: Plan, p: Vec, surface: (f: Furniture) => number | null, exclude?: Id): number {
  let z = 0;
  for (const f of Object.values(plan.furniture)) {
    if (f.id === exclude || !pointInFurniture(f, p)) continue;
    const top = surface(f);
    if (top !== null) z = Math.max(z, f.elevation + top);
  }
  return Math.round(z * 10) / 10;
}

export type FurnitureInput = Omit<Furniture, 'id' | 'label' | 'elevation' | 'mirror' | 'rotation'> & Partial<Pick<Furniture, 'label' | 'elevation' | 'mirror' | 'rotation'>>;

export function addFurniture(plan: Plan, input: FurnitureInput): [Plan, Id] {
  const id = newId('m');
  const f: Furniture = { label: '', elevation: 0, mirror: false, rotation: 0, ...input, id };
  f.rotation = normDeg(f.rotation);
  return [{ ...plan, furniture: { ...plan.furniture, [id]: f } }, id];
}

/** Cambia varios muebles a la vez, con un parche fijo o calculado para cada uno. */
export function updateFurniture(plan: Plan, ids: Id[], patch: Partial<Furniture> | ((f: Furniture) => Partial<Furniture>)): Plan {
  const furniture = { ...plan.furniture };
  let changed = false;
  for (const id of ids) {
    const f = furniture[id];
    if (!f) continue;
    const p = typeof patch === 'function' ? patch(f) : patch;
    const next = { ...f, ...p, id };
    next.rotation = normDeg(next.rotation);
    furniture[id] = next;
    changed = true;
  }
  return changed ? { ...plan, furniture } : plan;
}

export function moveFurniture(plan: Plan, origins: Record<Id, Vec>, delta: Vec): Plan {
  return updateFurniture(plan, Object.keys(origins), (f) => ({ x: origins[f.id].x + delta.x, y: origins[f.id].y + delta.y }));
}

/** Gira los muebles alrededor de su propio centro. */
export function rotateFurniture(plan: Plan, ids: Id[], degrees: number): Plan {
  return updateFurniture(plan, ids, (f) => ({ rotation: f.rotation + degrees }));
}

/**
 * Duplica los muebles. Un grupo duplicado entero da un grupo nuevo; la copia de un elemento suelto de un
 * grupo se queda en ese grupo (otra silla en el comedor).
 */
export function duplicateFurniture(plan: Plan, ids: Id[], offset: Vec): [Plan, Id[]] {
  const furniture = { ...plan.furniture };
  const groups = { ...plan.groups };
  const chosen = new Set(ids);
  const renamed = new Map<Id, Id>();
  for (const id of ids) {
    const gid = plan.furniture[id]?.group;
    if (!gid || renamed.has(gid) || !plan.groups[gid]) continue;
    const whole = Object.values(plan.furniture).every((m) => m.group !== gid || chosen.has(m.id));
    if (!whole) continue;
    const ng = newId('g');
    renamed.set(gid, ng);
    groups[ng] = { ...plan.groups[gid], id: ng };
  }
  const out: Id[] = [];
  for (const id of ids) {
    const f = plan.furniture[id];
    if (!f) continue;
    const nid = newId('m');
    furniture[nid] = { ...f, id: nid, x: f.x + offset.x, y: f.y + offset.y };
    // La copia sale sin bloquear.
    delete furniture[nid].locked;
    if (f.group) furniture[nid].group = renamed.get(f.group) ?? f.group;
    out.push(nid);
  }
  return [{ ...plan, furniture, groups }, out];
}

// ---------------------------------------------------------------------------
// Imán

export interface FurnitureSnap {
  x: number;
  y: number;
  rotation: number;
  /** Muro contra el que queda, si se ha pegado a uno. */
  wall: Id | null;
  /**
   * Con la trasera contra la pared y encajado en una esquina: a qué lado del mueble (izquierda, x = 0,
   * o derecha, x = ancho) queda el muro perpendicular. Para reflejar los muebles de rincón.
   */
  corner?: 'left' | 'right';
}

export interface SnapOptions {
  /** Distancia de imán, en cm. */
  tol: number;
  /** Ponerlo siempre de espaldas a la pared (al colocarlo desde el catálogo). */
  backToWall?: boolean;
  /** Muebles que no cuentan (los que se están moviendo). */
  exclude?: Set<Id>;
  /**
   * Centrarlo en el muro, atravesándolo, en vez de apoyarlo en una cara (chimeneas de doble cara).
   * Así también se pega a las separaciones, que no tienen cara.
   */
  center?: boolean;
  /**
   * Alturas que ocupa (desde, hasta). Un vecino a otra altura no lo empuja a un lado: se alinea con él,
   * centrado o por un borde (un cuadro sobre el sofá, un mueble alto sobre los bajos). Sin ellas, todos
   * los vecinos cuentan como a la misma altura.
   */
  z?: [number, number];
}

/**
 * Pega un mueble a la pared más cercana: lo alinea con ella, lo apoya en su cara y, a lo largo de la
 * pared, lo encaja contra un muro perpendicular (una esquina) o junto a otro mueble alineado (o
 * encima o debajo de él, si se dan las alturas: ver SnapOptions.z).
 * Conserva el lado que da a la pared (la trasera, un costado…) salvo con backToWall.
 */
export function snapFurniture(plan: Plan, f: Footprint, opts: SnapOptions): FurnitureSnap {
  const c = { x: f.x, y: f.y };
  const free: FurnitureSnap = { x: Math.round(f.x), y: Math.round(f.y), rotation: normDeg(f.rotation), wall: null };
  /** even: la trasera (o el frente) da a la pared; si no, un costado. */
  type Best = { wallId: Id; gap: number; a: Vec; u: Vec; n: Vec; s: number; along: number; rot: number; even: boolean; half: number; along2: number; want: number; t: number };
  let best: Best | null = null;

  for (const w of Object.values(plan.walls)) {
    if (isSeparator(w) && !opts.center) continue;
    const fr = wallFrame(plan, w);
    const rel = sub(c, fr.a);
    const along = dot(rel, fr.u);
    if (along < 0 || along > fr.length) continue;
    const off = dot(rel, fr.n);
    const s = off >= 0 ? 1 : -1;
    // Giro con el frente mirando hacia fuera de la pared.
    const facing = normDeg((Math.atan2(-(s * fr.n.x), s * fr.n.y) * 180) / Math.PI);
    let k = opts.backToWall ? 0 : Math.round(normDeg(f.rotation - facing) / 90) % 4;
    // Centrado, va a lo largo del muro: de cara a un lado o al otro, nunca de costado.
    if (opts.center && k % 2) k = (k + 1) % 4;
    const half = (k % 2 === 0 ? f.depth : f.width) / 2;
    const along2 = (k % 2 === 0 ? f.width : f.depth) / 2;
    const want = opts.center ? 0 : w.thickness / 2 + half;
    const gap = Math.abs(Math.abs(off) - want);
    if (gap <= opts.tol && (!best || gap < best.gap)) best = { wallId: w.id, gap, a: fr.a, u: fr.u, n: fr.n, s, along, rot: normDeg(facing + 90 * k), even: k % 2 === 0, half, along2, want, t: w.thickness };
  }
  if (!best) return free;

  // A lo largo de la pared: esquinas y muebles vecinos.
  const b = best;
  const nLo = b.s * b.want - b.half;
  const nHi = b.s * b.want + b.half;
  let shift = 0;
  let bestShift = Infinity;
  /** Lado (a lo largo de la pared) del muro perpendicular que da el encaje; 0 si es un mueble. */
  let cornerSide = 0;
  const consider = (target: number, side = 0) => {
    const d = target - b.along;
    if (Math.abs(d) <= opts.tol && Math.abs(d) < Math.abs(bestShift)) {
      bestShift = d;
      cornerSide = side;
    }
  };
  for (const w of Object.values(plan.walls)) {
    if (w.id === b.wallId || isSeparator(w)) continue;
    const fr = wallFrame(plan, w);
    if (Math.abs(dot(fr.u, b.u)) > 0.02) continue; // solo muros perpendiculares
    const q = dot(sub(fr.a, b.a), b.u);
    const n1 = dot(sub(fr.a, b.a), b.n);
    const n2 = dot(sub(fr.b, b.a), b.n);
    if (Math.max(n1, n2) < Math.min(nLo, nHi) || Math.min(n1, n2) > Math.max(nLo, nHi)) continue;
    consider(q > b.along ? q - w.thickness / 2 - b.along2 : q + w.thickness / 2 + b.along2, q > b.along ? 1 : -1);
  }
  for (const o of opts.center ? [] : Object.values(plan.furniture)) {
    if (opts.exclude?.has(o.id) || isFigureType(o.type) || Math.abs(normDeg(o.rotation - b.rot)) > 0.5) continue;
    const rel = sub({ x: o.x, y: o.y }, b.a);
    const oOff = dot(rel, b.n);
    if (Math.sign(oOff) !== b.s) continue;
    const oHalf = (b.even ? o.depth : o.width) / 2;
    if (Math.abs(Math.abs(oOff) - oHalf - b.t / 2) > 2) continue; // no está contra la misma pared
    const oAlong = dot(rel, b.u);
    const oAlong2 = (b.even ? o.width : o.depth) / 2;
    const z = opts.z;
    if (z && (z[1] <= o.elevation + 0.5 || z[0] >= o.elevation + o.height - 0.5)) {
      // Encima o debajo: centrado, o con un borde a ras del suyo.
      consider(oAlong);
      consider(oAlong - oAlong2 + b.along2);
      consider(oAlong + oAlong2 - b.along2);
    } else consider(oAlong > b.along ? oAlong - oAlong2 - b.along2 : oAlong + oAlong2 + b.along2);
  }
  if (Number.isFinite(bestShift)) shift = bestShift;

  const p = add(add(b.a, mul(b.u, b.along + shift)), mul(b.n, b.s * b.want));
  const out: FurnitureSnap = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, rotation: b.rot, wall: b.wallId };
  // El eje x del mueble va hacia su derecha: si apunta hacia el muro de la esquina, la esquina queda a la derecha.
  if (cornerSide && b.even && Math.abs(dot(furnitureAxes(b.rot).ux, b.u)) > 0.99) {
    const backToWall = dot(furnitureAxes(b.rot).uy, mul(b.n, b.s)) > 0;
    if (backToWall) out.corner = dot(furnitureAxes(b.rot).ux, b.u) * cornerSide > 0 ? 'right' : 'left';
  }
  return out;
}

// ---------------------------------------------------------------------------
// Plantillas: lo que se coloca desde el catálogo o desde «mis muebles»

export type FurnitureTemplate = Pick<Furniture, 'type' | 'label' | 'width' | 'depth' | 'height' | 'elevation' | 'mirror' | 'figure' | 'options'>;

/** Mueble guardado por el usuario para reutilizarlo en cualquier proyecto. */
export interface MyFurniture extends FurnitureTemplate {
  id: Id;
}

export const templateOf = (f: Furniture): FurnitureTemplate => ({
  type: f.type,
  label: f.label,
  width: f.width,
  depth: f.depth,
  height: f.height,
  elevation: f.elevation,
  mirror: f.mirror,
  ...(f.figure ? { figure: f.figure } : {}),
  ...(f.options ? { options: { ...f.options } } : {}),
});

export function sanitizeMyFurniture(input: unknown): MyFurniture[] {
  if (!Array.isArray(input)) return [];
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
  return input
    .filter((m): m is MyFurniture => !!m && typeof m === 'object' && typeof (m as MyFurniture).id === 'string' && typeof (m as MyFurniture).type === 'string')
    .map((m) => {
      const kind = figureKind(m.type);
      const options = cleanOptions(m.options);
      return {
        id: m.id,
        type: m.type,
        label: typeof m.label === 'string' ? m.label : '',
        width: Math.max(1, num(m.width, 60)),
        depth: Math.max(1, num(m.depth, 60)),
        height: Math.max(1, num(m.height, 80)),
        elevation: num(m.elevation, 0),
        mirror: !!m.mirror,
        ...(kind ? { figure: sanitizeLook(m.figure, kind) } : {}),
        ...(options ? { options } : {}),
      };
    });
}

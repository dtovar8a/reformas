// Estructura y elementos fijos del edificio: pilares, vigas y descuelgues, bajantes y patinillos.
// No se tocan en una reforma: se dibujan para tenerlos en cuenta (restan superficie útil, cuelgan
// del techo en 3D, estorban al paso…). Todos son un rectángulo o un círculo en planta.

import { add, dist, dot, mul, perp, projectOnSegment, sub } from './geometry';
import { furnitureAxes, furnitureCorners, normDeg } from './furniture';
import { newId } from './ids';
import { wallFrame } from './plan';
import type { DownpipeUse, Id, Plan, Structure, StructureKind, Vec, Wall } from './types';
import { isSeparator, WALL_HEIGHT } from './types';

export interface StructureSpec {
  label: string;
  width: number;
  depth: number;
  drop?: number;
}

export const STRUCTURES: Record<StructureKind, StructureSpec> = {
  pilar: { label: 'Pilar', width: 30, depth: 30 },
  'pilar-redondo': { label: 'Pilar redondo', width: 30, depth: 30 },
  viga: { label: 'Viga o descuelgue', width: 300, depth: 30, drop: 30 },
  bajante: { label: 'Bajante', width: 11, depth: 11 },
  patinillo: { label: 'Patinillo o shunt', width: 40, depth: 30 },
};

export const DOWNPIPE_USES: Record<DownpipeUse, { label: string; code: string }> = {
  fecales: { label: 'Fecales', code: 'BF' },
  pluviales: { label: 'Pluviales', code: 'BP' },
};

/** Lado de la caja de una bajante forrada, si no se dice otro. */
export const DOWNPIPE_BOX = 25;

/** Lo que se elige en la barra de opciones antes de ponerlo. */
export interface StructureDraft {
  width: number;
  depth: number;
  drop: number;
  use: DownpipeUse;
  /** Bajante forrada. */
  boxed: boolean;
  box: number;
}

export const defaultDrafts = (): Record<StructureKind, StructureDraft> =>
  Object.fromEntries(
    (Object.keys(STRUCTURES) as StructureKind[]).map((k) => [
      k,
      { width: STRUCTURES[k].width, depth: STRUCTURES[k].depth, drop: STRUCTURES[k].drop ?? 30, use: 'fecales', boxed: false, box: DOWNPIPE_BOX },
    ]),
  ) as Record<StructureKind, StructureDraft>;

/** Elemento listo para poner, sin posición. */
export function fromDraft(kind: StructureKind, d: StructureDraft): Omit<Structure, 'id' | 'x' | 'y' | 'rotation'> {
  const round = kind === 'pilar-redondo' || kind === 'bajante';
  const out: Omit<Structure, 'id' | 'x' | 'y' | 'rotation'> = { kind, width: d.width, depth: round ? d.width : d.depth };
  if (kind === 'viga') out.drop = d.drop;
  if (kind === 'bajante') {
    out.use = d.use;
    if (d.boxed) out.box = Math.max(d.box, d.width);
  }
  return out;
}

/** En planta es un círculo: el pilar redondo y la bajante vista. */
export const isRound = (e: Pick<Structure, 'kind' | 'box'>): boolean => e.kind === 'pilar-redondo' || (e.kind === 'bajante' && !e.box);

/** Ocupa suelo (todo menos las vigas, que cuelgan del techo). */
export const onFloor = (e: Pick<Structure, 'kind'>): boolean => e.kind !== 'viga';

/** Ancho y fondo de la huella: la bajante forrada ocupa su caja. */
export function footprintSize(e: Pick<Structure, 'kind' | 'width' | 'depth' | 'box'>): { width: number; depth: number } {
  if (e.kind === 'bajante' && e.box) return { width: e.box, depth: e.box };
  if (isRound(e)) return { width: e.width, depth: e.width };
  return { width: e.width, depth: e.depth };
}

const CIRCLE_SIDES = 32;

/** Huella en planta, convexa y en el sentido de las esquinas de los muebles. */
export function structureFootprint(e: Pick<Structure, 'kind' | 'x' | 'y' | 'rotation' | 'width' | 'depth' | 'box'>): Vec[] {
  if (isRound(e)) {
    const r = e.width / 2;
    return Array.from({ length: CIRCLE_SIDES }, (_, i) => {
      const t = (i / CIRCLE_SIDES) * Math.PI * 2;
      return { x: e.x + Math.cos(t) * r, y: e.y + Math.sin(t) * r };
    });
  }
  const s = footprintSize(e);
  return furnitureCorners({ x: e.x, y: e.y, rotation: e.rotation, width: s.width, depth: s.depth });
}

export function addStructure(plan: Plan, e: Omit<Structure, 'id'>): [Plan, Id] {
  const id = newId('s');
  return [{ ...plan, structure: { ...plan.structure, [id]: { ...e, id } } }, id];
}

/** Distancia de p a la huella (0 si está dentro). */
export function distanceToFootprint(e: Structure, p: Vec): number {
  if (isRound(e)) return Math.max(0, dist(p, e) - e.width / 2);
  const { ux, uy } = furnitureAxes(e.rotation);
  const s = footprintSize(e);
  const d = sub(p, e);
  const dx = Math.max(0, Math.abs(dot(d, ux)) - s.width / 2);
  const dy = Math.max(0, Math.abs(dot(d, uy)) - s.depth / 2);
  return Math.hypot(dx, dy);
}

/**
 * Elemento bajo el punto, con un margen. Los que están en el suelo van antes que las vigas (que
 * cruzan las estancias por encima); `beams` dice si las vigas cuentan.
 */
export function structureAt(plan: Plan, p: Vec, tol: number, beams = true, pick?: (e: Structure) => boolean): Structure | null {
  let best: Structure | null = null;
  let bestScore = Infinity;
  for (const e of Object.values(plan.structure)) {
    if (!beams && !onFloor(e)) continue;
    if (pick && !pick(e)) continue;
    const d = distanceToFootprint(e, p);
    if (d > tol) continue;
    const score = d + (onFloor(e) ? 0 : 1000);
    if (score < bestScore) {
      best = e;
      bestScore = score;
    }
  }
  return best;
}

/** Aviso al intentar mover, girar o borrar algo bloqueado. */
export const LOCKED_NOTICE = 'Elemento bloqueado: quítale «Bloquear» en el panel (o pulsa Ctrl+Mayús+L) para moverlo.';

/** De estos elementos, los que se pueden mover: los que existen y no están bloqueados. */
export const unlockedIds = (plan: Plan, ids: readonly Id[]): Id[] => ids.filter((id) => plan.structure[id] && !plan.structure[id].locked);

/** Bloquea o desbloquea estos elementos. Si no cambia nada, devuelve el mismo plano. */
export function lockStructure(plan: Plan, ids: readonly Id[], locked: boolean): Plan {
  let structure = plan.structure;
  for (const id of ids) {
    const e = structure[id];
    if (!e || !!e.locked === locked) continue;
    if (structure === plan.structure) structure = { ...structure };
    const next = { ...e };
    if (locked) next.locked = true;
    else delete next.locked;
    structure[id] = next;
  }
  return structure === plan.structure ? plan : { ...plan, structure };
}

/** Grados de un vector, como el giro de los muebles. */
const angleOf = (v: Vec) => normDeg(Math.round(((Math.atan2(v.y, v.x) * 180) / Math.PI) * 10) / 10);

/**
 * Dónde queda un pilar, una bajante o un patinillo puesto en p. El pilar cuadrado se centra en un
 * nudo cercano (los pilares suelen ir en los cruces de muros); si no, todo se arrima a la cara del
 * muro más cercano, alineado con él, y si cerca hay otro muro que lo corta, se mete en el rincón.
 */
export function snapStructure(
  plan: Plan,
  e: Pick<Structure, 'kind' | 'width' | 'depth' | 'box'>,
  p: Vec,
  tol: number,
  rotation = 0,
): { x: number; y: number; rotation: number; snap: 'nudo' | 'muro' | 'rincón' | null } {
  const walls = Object.values(plan.walls).filter((w) => !isSeparator(w));
  const free = { x: Math.round(p.x), y: Math.round(p.y), rotation, snap: null };
  if (e.kind === 'pilar' || e.kind === 'pilar-redondo') {
    let node: { id: Id; d: number } | null = null;
    for (const n of Object.values(plan.nodes)) {
      const d = dist(n, p);
      if (d <= tol && (!node || d < node.d)) node = { id: n.id, d };
    }
    if (node) {
      const n = plan.nodes[node.id];
      const w = walls.find((x) => x.a === n.id || x.b === n.id);
      return { x: n.x, y: n.y, rotation: w ? angleOf(wallFrame(plan, w).u) % 180 : rotation, snap: 'nudo' };
    }
  }
  const s = footprintSize(e);
  // La distancia cuenta desde la cara del muro y desde el borde del elemento.
  let hit: { wall: Wall; point: Vec; n: Vec; d: number } | null = null;
  for (const w of walls) {
    const fr = wallFrame(plan, w);
    const pr = projectOnSegment(p, fr.a, fr.b);
    const d = Math.max(0, pr.dist - w.thickness / 2 - s.depth / 2);
    if (d <= tol && (!hit || d < hit.d)) hit = { wall: w, point: pr.point, n: fr.n, d };
  }
  if (!hit) return free;
  const fr = wallFrame(plan, hit.wall);
  const n = mul(hit.n, dot(sub(p, hit.point), hit.n) >= 0 ? 1 : -1);
  let c = add(hit.point, mul(n, hit.wall.thickness / 2 + s.depth / 2));
  // Ejes del elemento: x a lo largo del muro e y hacia fuera de él.
  const ux = dot(perp(fr.u), n) >= 0 ? fr.u : mul(fr.u, -1);
  let snap: 'muro' | 'rincón' = 'muro';
  let best = tol;
  for (const w of walls) {
    if (w.id === hit.wall.id) continue;
    const f2 = wallFrame(plan, w);
    if (Math.abs(dot(f2.u, fr.u)) > 0.2) continue;
    // Lado del elemento que mira a este muro y hueco entre los dos.
    const side = dot(sub(c, f2.a), f2.n);
    const reach = Math.abs(dot(ux, f2.n)) * (s.width / 2) + Math.abs(dot(perp(ux), f2.n)) * (s.depth / 2);
    const gap = Math.abs(side) - w.thickness / 2 - reach;
    if (Math.abs(gap) > best) continue;
    const along = projectOnSegment(c, f2.a, f2.b);
    if (along.t <= 0 || along.t >= 1) {
      // Solo vale el rincón si el elemento queda frente al muro (hasta su punta).
      const end = along.t <= 0 ? f2.a : f2.b;
      if (dist(end, add(c, mul(f2.n, -side))) > w.thickness / 2 + 1) continue;
    }
    best = Math.abs(gap);
    snap = 'rincón';
    c = add(c, mul(f2.n, side >= 0 ? -gap : gap));
  }
  return { x: Math.round(c.x * 10) / 10, y: Math.round(c.y * 10) / 10, rotation: angleOf(ux), snap };
}

/** Altura del techo para la estructura: la del muro más alto (o la de siempre, sin muros). */
export function ceilingHeight(plan: Plan): number {
  let top = 0;
  for (const w of Object.values(plan.walls)) if (!isSeparator(w)) top = Math.max(top, w.height);
  return top || WALL_HEIGHT;
}

/** Cara de abajo de una viga. */
export const beamBottom = (plan: Plan, e: Pick<Structure, 'drop'>): number => ceilingHeight(plan) - (e.drop ?? 30);

/** Viga de a a b: centro, giro y largo. */
export function beamBetween(a: Vec, b: Vec): { x: number; y: number; rotation: number; width: number } {
  const d = sub(b, a);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, rotation: angleOf(d), width: Math.max(1, Math.round(Math.hypot(d.x, d.y) * 10) / 10) };
}

/** Extremos de una viga (en el eje de su largo). */
export function beamEnds(e: Pick<Structure, 'x' | 'y' | 'rotation' | 'width'>): [Vec, Vec] {
  const { ux } = furnitureAxes(e.rotation);
  return [add(e, mul(ux, -e.width / 2)), add(e, mul(ux, e.width / 2))];
}

function signed(poly: Vec[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
}

/** Recorta un polígono cualquiera con uno convexo (Sutherland–Hodgman). */
export function clipConvex(subject: Vec[], clip: Vec[]): Vec[] {
  const orient = signed(clip) >= 0 ? 1 : -1;
  let out = subject;
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i];
    const b = clip[(i + 1) % clip.length];
    const e = sub(b, a);
    const side = (p: Vec) => orient * (e.x * (p.y - a.y) - e.y * (p.x - a.x));
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j];
      const q = input[(j + 1) % input.length];
      const sp = side(p);
      const sq = side(q);
      if (sp >= 0) out.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      }
    }
  }
  return out;
}

/** cm² de la huella que caen dentro de un polígono. */
export function areaInside(e: Structure, poly: Vec[]): number {
  if (poly.length < 3) return 0;
  const part = clipConvex(poly, structureFootprint(e));
  return part.length >= 3 ? Math.abs(signed(part)) : 0;
}

/** Nombre con medidas, para las listas y los avisos. */
export function structureName(e: Structure): string {
  const n0 = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
  switch (e.kind) {
    case 'pilar':
    case 'patinillo':
      return `${STRUCTURES[e.kind].label} ${n0(e.width)} × ${n0(e.depth)} cm`;
    case 'pilar-redondo':
      return `Pilar redondo Ø${n0(e.width)} cm`;
    case 'viga':
      return `Viga de ${n0(e.depth)} × ${n0(e.drop ?? 30)} cm`;
    case 'bajante':
      return `Bajante de ${DOWNPIPE_USES[e.use ?? 'fecales'].label.toLowerCase()} Ø${n0(e.width)} cm${e.box ? ', forrada' : ''}`;
  }
}

const NOUNS: Record<StructureKind, { noun: string; fem: boolean }> = {
  pilar: { noun: 'pilar', fem: false },
  'pilar-redondo': { noun: 'pilar', fem: false },
  viga: { noun: 'viga', fem: true },
  bajante: { noun: 'bajante', fem: true },
  patinillo: { noun: 'patinillo', fem: false },
};

/** Palabras para las frases: «pilar», «el pilar», «un pilar» y un participio concordado. */
export function structureWords(e: Pick<Structure, 'kind'>): { noun: string; the: string; a: string; done: (masc: string) => string } {
  const { noun, fem } = NOUNS[e.kind];
  return { noun, the: `${fem ? 'la' : 'el'} ${noun}`, a: `${fem ? 'una' : 'un'} ${noun}`, done: (masc) => (fem ? masc.replace(/o$/, 'a') : masc) };
}

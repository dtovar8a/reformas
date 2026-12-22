// Grupos de muebles: varios muebles (y habitantes) que se seleccionan, se mueven y se giran como uno.
//
// Un grupo tiene su propia orientación (la del mueble más grande al agruparlo). Su recuadro es el
// rectángulo más pequeño, con esa orientación, que contiene a todos sus elementos; gira alrededor del
// centro de ese recuadro.

import { furnitureAxes, furnitureCorners, normDeg } from './furniture';
import { dot } from './geometry';
import { newId } from './ids';
import { normalizeGroups } from './plan';
import type { Furniture, FurnitureGroup, Id, Plan, Vec } from './types';

/** Recuadro de un grupo: centro, giro y medidas, como la planta de un mueble. */
export interface GroupFrame {
  x: number;
  y: number;
  rotation: number;
  width: number;
  depth: number;
}

export const groupOf = (plan: Plan, id: Id): FurnitureGroup | null => {
  const gid = plan.furniture[id]?.group;
  return gid ? (plan.groups[gid] ?? null) : null;
};

export const groupMembers = (plan: Plan, gid: Id): Id[] => Object.values(plan.furniture).filter((f) => f.group === gid).map((f) => f.id);

/** Los muebles y, de los que están en un grupo, todo su grupo. */
export function expandGroups(plan: Plan, ids: Id[]): Id[] {
  const gids = new Set(ids.map((id) => plan.furniture[id]?.group).filter((g): g is Id => !!g));
  if (!gids.size) return ids;
  const out = new Set(ids);
  for (const f of Object.values(plan.furniture)) if (f.group && gids.has(f.group)) out.add(f.id);
  return [...out];
}

/** Los grupos que tienen algún elemento entre estos muebles. */
export const groupsIn = (plan: Plan, ids: Id[]): Id[] => [...new Set(ids.map((id) => plan.furniture[id]?.group).filter((g): g is Id => !!g && !!plan.groups[g]))];

/** El grupo, si los muebles son exactamente sus elementos (ni uno más ni uno menos). */
export function selectedGroup(plan: Plan, ids: Id[]): FurnitureGroup | null {
  if (ids.length < 2) return null;
  const gid = plan.furniture[ids[0]]?.group;
  if (!gid || !plan.groups[gid] || !ids.every((id) => plan.furniture[id]?.group === gid)) return null;
  return groupMembers(plan, gid).length === new Set(ids).size ? plan.groups[gid] : null;
}

/** Recuadro de unos muebles con un giro dado. */
export function framePieces(pieces: Furniture[], rotation: number): GroupFrame | null {
  if (!pieces.length) return null;
  const { ux, uy } = furnitureAxes(rotation);
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const f of pieces) {
    for (const c of furnitureCorners(f)) {
      const a = dot(c, ux);
      const b = dot(c, uy);
      x0 = Math.min(x0, a);
      x1 = Math.max(x1, a);
      y0 = Math.min(y0, b);
      y1 = Math.max(y1, b);
    }
  }
  const a = (x0 + x1) / 2;
  const b = (y0 + y1) / 2;
  return { x: ux.x * a + uy.x * b, y: ux.y * a + uy.y * b, rotation: normDeg(rotation), width: x1 - x0, depth: y1 - y0 };
}

export function groupFrame(plan: Plan, gid: Id): GroupFrame | null {
  const g = plan.groups[gid];
  if (!g) return null;
  return framePieces(
    groupMembers(plan, gid).map((id) => plan.furniture[id]),
    g.rotation,
  );
}

/**
 * Agrupa los muebles. Los que ya estaban en un grupo llevan consigo a todo su grupo, y esos grupos se
 * funden en el nuevo. Hacen falta al menos dos.
 */
export function groupFurniture(plan: Plan, ids: Id[], name = ''): [Plan, Id | null] {
  const members = expandGroups(plan, ids).filter((id) => plan.furniture[id]);
  if (members.length < 2) return [plan, null];
  const gid = newId('g');
  // La orientación del grupo es la del mueble más grande (la cama, el sofá…): así su recuadro se ajusta.
  const pieces = members.map((id) => plan.furniture[id]);
  const big = pieces.reduce((a, b) => (b.width * b.depth > a.width * a.depth ? b : a));
  const furniture = { ...plan.furniture };
  for (const f of pieces) furniture[f.id] = { ...f, group: gid };
  const groups = { ...plan.groups, [gid]: { id: gid, name: name.trim(), rotation: normDeg(big.rotation) } };
  return [normalizeGroups({ ...plan, furniture, groups }), gid];
}

/** Deshace los grupos: sus elementos quedan sueltos, donde están. */
export function ungroupFurniture(plan: Plan, gids: Id[]): Plan {
  const set = new Set(gids);
  if (!set.size) return plan;
  const furniture = { ...plan.furniture };
  for (const f of Object.values(plan.furniture)) {
    if (!f.group || !set.has(f.group)) continue;
    const { group: _drop, ...rest } = f;
    furniture[f.id] = rest;
  }
  return normalizeGroups({ ...plan, furniture });
}

/** Saca unos elementos de su grupo (si el grupo se queda con uno solo, se deshace). */
export function removeFromGroup(plan: Plan, ids: Id[]): Plan {
  const furniture = { ...plan.furniture };
  for (const id of ids) {
    const f = plan.furniture[id];
    if (!f?.group) continue;
    const { group: _drop, ...rest } = f;
    furniture[id] = rest;
  }
  return normalizeGroups({ ...plan, furniture });
}

export function renameGroup(plan: Plan, gid: Id, name: string): Plan {
  const g = plan.groups[gid];
  return g ? { ...plan, groups: { ...plan.groups, [gid]: { ...g, name: name.trim() } } } : plan;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Pone el grupo con su centro en `center` y con el giro `rotation`: sus elementos giran alrededor del
 * centro del recuadro lo que cambia el giro del grupo, y se trasladan con él.
 */
export function placeGroup(plan: Plan, gid: Id, center: Vec, rotation: number): Plan {
  const g = plan.groups[gid];
  const fr = groupFrame(plan, gid);
  if (!g || !fr) return plan;
  const deg = rotation - g.rotation;
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const furniture = { ...plan.furniture };
  for (const id of groupMembers(plan, gid)) {
    const f = plan.furniture[id];
    const dx = f.x - fr.x;
    const dy = f.y - fr.y;
    furniture[id] = {
      ...f,
      x: round2(center.x + dx * cos - dy * sin),
      y: round2(center.y + dx * sin + dy * cos),
      rotation: normDeg(f.rotation + deg),
    };
  }
  return { ...plan, furniture, groups: { ...plan.groups, [gid]: { ...g, rotation: normDeg(rotation) } } };
}

/** Gira el grupo entero alrededor del centro de su recuadro. */
export function rotateGroup(plan: Plan, gid: Id, degrees: number): Plan {
  const g = plan.groups[gid];
  const fr = groupFrame(plan, gid);
  return g && fr ? placeGroup(plan, gid, fr, g.rotation + degrees) : plan;
}

/**
 * Refleja el grupo de izquierda a derecha (respecto a su eje de fondo): el baño al otro lado, la cama
 * con la mesilla al otro lado… Cada elemento se refleja también.
 */
export function mirrorGroup(plan: Plan, gid: Id): Plan {
  const g = plan.groups[gid];
  const fr = groupFrame(plan, gid);
  if (!g || !fr) return plan;
  const { ux } = furnitureAxes(g.rotation);
  const furniture = { ...plan.furniture };
  for (const id of groupMembers(plan, gid)) {
    const f = plan.furniture[id];
    // Lo que se aparta del centro a lo ancho del grupo pasa al otro lado.
    const a = (f.x - fr.x) * ux.x + (f.y - fr.y) * ux.y;
    furniture[id] = {
      ...f,
      x: round2(f.x - 2 * a * ux.x),
      y: round2(f.y - 2 * a * ux.y),
      rotation: normDeg(2 * g.rotation - f.rotation),
      mirror: !f.mirror,
    };
  }
  return { ...plan, furniture };
}

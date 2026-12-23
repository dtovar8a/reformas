// Bloquear lo que no se debe mover sin querer: cualquier cosa del plano (muros, tabiques y
// separaciones, puertas y ventanas, estructura, muebles, habitantes e instalaciones). Lo bloqueado no
// se mueve, ni gira, ni cambia de medidas, ni se borra hasta desbloquearlo. Lo que hace cumplirlo está
// en el plano (moveNodes, deleteItems), en las acciones (actions.ts) y en el lienzo.

import { nodeFreedom, wallPinned, type Selection } from './plan';
import { LOCKED_NOTICE, lockStructure } from './structure';
import type { Id, Plan } from './types';
import { isWindowKind } from './types';

/** Lo que se puede bloquear de una selección. */
export interface Lockable {
  structure: Id[];
  walls: Id[];
  openings: Id[];
  furniture: Id[];
  fixtures: Id[];
}

/** Nada que bloquear; con lo que se pase, solo eso. */
export const lockable = (l: Partial<Lockable> = {}): Lockable => ({ structure: [], walls: [], openings: [], furniture: [], fixtures: [], ...l });

/** De la selección, lo que se puede bloquear: todo menos los nudos y las estancias (salen de sus muros). */
export function lockableOf(plan: Plan, sel: Partial<Selection>): Lockable {
  return {
    structure: (sel.structure ?? []).filter((id) => plan.structure[id]),
    walls: (sel.walls ?? []).filter((id) => plan.walls[id]),
    openings: (sel.openings ?? []).filter((id) => plan.openings[id]),
    furniture: (sel.furniture ?? []).filter((id) => plan.furniture[id]),
    fixtures: (sel.fixtures ?? []).filter((id) => plan.fixtures[id]),
  };
}

export const lockCount = (l: Lockable): number => l.structure.length + l.walls.length + l.openings.length + l.furniture.length + l.fixtures.length;

/** Si hay algo y está todo bloqueado. */
export function allLocked(plan: Plan, l: Lockable): boolean {
  return (
    lockCount(l) > 0 &&
    l.structure.every((id) => plan.structure[id]?.locked) &&
    l.walls.every((id) => plan.walls[id]?.locked) &&
    l.openings.every((id) => plan.openings[id]?.locked) &&
    l.furniture.every((id) => plan.furniture[id]?.locked) &&
    l.fixtures.every((id) => plan.fixtures[id]?.locked)
  );
}

/** Si hay algo bloqueado. */
export function anyLocked(plan: Plan, l: Lockable): boolean {
  return (
    l.structure.some((id) => plan.structure[id]?.locked) ||
    l.walls.some((id) => plan.walls[id]?.locked) ||
    l.openings.some((id) => plan.openings[id]?.locked) ||
    l.furniture.some((id) => plan.furniture[id]?.locked) ||
    l.fixtures.some((id) => plan.fixtures[id]?.locked)
  );
}

/** Bloquea o desbloquea. Si no cambia nada, devuelve el mismo plano. */
export function setLocked(plan: Plan, l: Lockable, locked: boolean): Plan {
  let p = lockStructure(plan, l.structure, locked);
  p = lockIn(p, 'walls', l.walls, locked);
  p = lockIn(p, 'openings', l.openings, locked);
  p = lockIn(p, 'furniture', l.furniture, locked);
  return lockIn(p, 'fixtures', l.fixtures, locked);
}

function lockIn(plan: Plan, key: 'walls' | 'openings' | 'furniture' | 'fixtures', ids: readonly Id[], locked: boolean): Plan {
  const items = plan[key] as Record<Id, { locked?: boolean }>;
  let next: Record<Id, { locked?: boolean }> | null = null;
  for (const id of ids) {
    const it = items[id];
    if (!it || !!it.locked === locked) continue;
    next ??= { ...items };
    const copy = { ...it };
    if (locked) copy.locked = true;
    else delete copy.locked;
    next[id] = copy;
  }
  return next ? { ...plan, [key]: next } : plan;
}

/** «2 muros y 1 ventana»: lo que se bloquea (o se desbloquea). */
export function lockWords(plan: Plan, l: Lockable): string {
  const n = (k: number, one: string, many: string) => (k ? `${k} ${k === 1 ? one : many}` : '');
  const windows = l.openings.filter((id) => plan.openings[id] && isWindowKind(plan.openings[id].kind)).length;
  const parts = [
    n(l.walls.length, 'muro', 'muros'),
    n(l.openings.length - windows, 'puerta', 'puertas'),
    n(windows, 'ventana', 'ventanas'),
    n(l.structure.length, 'elemento de estructura', 'elementos de estructura'),
    n(l.furniture.length, 'mueble', 'muebles'),
    n(l.fixtures.length, 'punto de instalación', 'puntos de instalación'),
  ].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : (parts[0] ?? '');
}

/** «Bloquear 2 muros y 1 ventana». */
export const lockLabel = (plan: Plan, l: Lockable): string => `Bloquear ${lockWords(plan, l)}`;

/** Aviso al intentar mover, girar o cambiar algo bloqueado. */
export const LOCKED_ITEM = 'Está bloqueado: quítale «Bloquear» (o pulsa Ctrl+Mayús+L) para cambiarlo.';

/** Aviso al arrastrar un nudo de un muro bloqueado. */
export const NODE_NOTICE = 'Nudo de un muro bloqueado: quítale «Bloquear» al muro (o pulsa Ctrl+Mayús+L) para moverlo.';

/** Por qué no se puede arrastrar este muro, o null si se puede. */
export function wallDragBlock(plan: Plan, id: Id): string | null {
  const w = plan.walls[id];
  if (!w) return null;
  if (w.locked) return LOCKED_NOTICE;
  if (wallPinned(plan, w)) return 'Tiene una ventana bloqueada: desbloquéala para mover el muro.';
  if (nodeFreedom(plan, w.a).kind === 'fixed' || nodeFreedom(plan, w.b).kind === 'fixed') return 'Está unido a la punta de un muro bloqueado: desbloquéalo para mover este.';
  return null;
}

/** Por qué no se puede arrastrar este nudo, o null si se puede (aunque sea solo deslizándolo). */
export const nodeDragBlock = (plan: Plan, id: Id): string | null => (plan.nodes[id] && nodeFreedom(plan, id).kind === 'fixed' ? NODE_NOTICE : null);

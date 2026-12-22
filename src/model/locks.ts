// Bloquear lo que no se debe mover sin querer: la estructura, los muros (también tabiques y
// separaciones) y las ventanas. Lo bloqueado no se mueve, ni cambia de medidas, ni se borra hasta
// desbloquearlo. Lo que hace cumplirlo está en el plano (moveNodes, deleteItems) y en la estructura.

import { nodeFreedom, wallPinned, type Selection } from './plan';
import { LOCKED_NOTICE, lockStructure } from './structure';
import type { Id, Plan } from './types';
import { isWindowKind } from './types';

/** Lo que se puede bloquear de una selección. */
export interface Lockable {
  structure: Id[];
  walls: Id[];
  openings: Id[];
}

/** De la selección, lo que se puede bloquear: la estructura, los muros y las ventanas (no las puertas). */
export function lockableOf(plan: Plan, sel: Partial<Selection>): Lockable {
  return {
    structure: (sel.structure ?? []).filter((id) => plan.structure[id]),
    walls: (sel.walls ?? []).filter((id) => plan.walls[id]),
    openings: (sel.openings ?? []).filter((id) => plan.openings[id] && isWindowKind(plan.openings[id].kind)),
  };
}

export const lockCount = (l: Lockable): number => l.structure.length + l.walls.length + l.openings.length;

/** Si hay algo y está todo bloqueado. */
export function allLocked(plan: Plan, l: Lockable): boolean {
  return (
    lockCount(l) > 0 &&
    l.structure.every((id) => plan.structure[id]?.locked) &&
    l.walls.every((id) => plan.walls[id]?.locked) &&
    l.openings.every((id) => plan.openings[id]?.locked)
  );
}

/** Bloquea o desbloquea. Si no cambia nada, devuelve el mismo plano. */
export function setLocked(plan: Plan, l: Lockable, locked: boolean): Plan {
  let p = lockStructure(plan, l.structure, locked);
  p = lockIn(p, 'walls', l.walls, locked);
  return lockIn(p, 'openings', l.openings, locked);
}

function lockIn(plan: Plan, key: 'walls' | 'openings', ids: readonly Id[], locked: boolean): Plan {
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

/** «Bloquear 2 muros y 1 ventana». */
export function lockLabel(l: Lockable): string {
  const n = (k: number, one: string, many: string) => (k ? `${k} ${k === 1 ? one : many}` : '');
  const parts = [n(l.walls.length, 'muro', 'muros'), n(l.openings.length, 'ventana', 'ventanas'), n(l.structure.length, 'elemento de estructura', 'elementos de estructura')].filter(Boolean);
  return `Bloquear ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : parts[0]}`;
}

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

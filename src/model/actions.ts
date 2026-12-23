// Acciones comunes sobre lo seleccionado: girar, reflejar, duplicar, bloquear y eliminar. Las usan la
// barra de Propiedades, el menú contextual y el teclado, para que hagan lo mismo en todas partes. Cada
// una dice si se puede y, si no, por qué; lo bloqueado no gira, no se refleja ni se borra.

import { FIXTURES } from './fixtures';
import { duplicateFurniture, normDeg, rotateFurniture } from './furniture';
import { mirrorGroup, rotateGroup, selectedGroup } from './groups';
import { newId } from './ids';
import { allLocked, LOCKED_ITEM, lockableOf, lockCount, lockWords } from './locks';
import { fitsOpening, kept, selectionCount, type Selection } from './plan';
import { roomAt, windowInside } from './rooms';
import { isWindowKind, type Opening, type Plan } from './types';
import { windowLeaves } from './windows';

export type ActionKey = 'rotate' | 'mirror' | 'duplicate' | 'lock' | 'remove';

export interface ActionInfo {
  enabled: boolean;
  /** Qué hace con esto (o por qué no se puede). */
  title: string;
  /** Bloquear: si ya está todo bloqueado. */
  pressed?: boolean;
}

export type Actions = Record<ActionKey, ActionInfo>;

const on = (title: string): ActionInfo => ({ enabled: true, title });
const off = (title: string): ActionInfo => ({ enabled: false, title });

/** Lo que gira de la selección (lo bloqueado se queda), y si algo bloqueado se ha quedado sin girar. */
function rotatable(plan: Plan, sel: Partial<Selection>) {
  const furniture = (sel.furniture ?? []).filter((id) => plan.furniture[id]);
  const structure = (sel.structure ?? []).filter((id) => plan.structure[id]);
  const fixtures = (sel.fixtures ?? []).filter((id) => plan.fixtures[id]);
  // Un grupo gira entero alrededor de su centro: con algo bloqueado, no gira.
  const group = structure.length || fixtures.length ? null : selectedGroup(plan, furniture);
  const groupLocked = !!group && furniture.some((id) => plan.furniture[id].locked);
  const free = {
    group: group && !groupLocked ? group : null,
    furniture: group ? [] : furniture.filter((id) => !plan.furniture[id].locked),
    structure: structure.filter((id) => !plan.structure[id].locked),
    // Las de pared miran a la estancia: no se giran.
    fixtures: fixtures.filter((id) => !plan.fixtures[id].locked && FIXTURES[plan.fixtures[id].kind].mount !== 'pared'),
  };
  const lockedOut =
    groupLocked ||
    (!group && furniture.some((id) => plan.furniture[id].locked)) ||
    structure.some((id) => plan.structure[id].locked) ||
    fixtures.some((id) => plan.fixtures[id].locked);
  return { ...free, lockedOut, count: (free.group ? 1 : 0) + free.furniture.length + free.structure.length + free.fixtures.length };
}

/** El hueco, si es lo único seleccionado. */
function onlyOpening(plan: Plan, sel: Partial<Selection>): Opening | null {
  const id = sel.openings?.length === 1 && selectionCount(sel) === 1 ? sel.openings[0] : null;
  return id ? (plan.openings[id] ?? null) : null;
}

/** «Girar» en un hueco: dar la vuelta (abrir hacia el otro lado). Null si no tiene lado. */
function flipTitle(o: Opening): string | null {
  if (isWindowKind(o.kind)) return 'Dar la vuelta: las hojas abren hacia el otro lado y la persiana pasa al otro';
  if (o.kind === 'corredera') return 'Dar la vuelta: la hoja pasa al otro lado del muro';
  if (o.kind === 'abatible' || o.kind === 'doble') return 'Dar la vuelta: abre hacia el otro lado';
  return null;
}

/** «Reflejar» en un hueco: las bisagras (o hacia dónde se recoge) al otro lado. Null si no cambia nada. */
function hingeTitle(o: Opening): string | null {
  if (isWindowKind(o.kind)) {
    const other: Opening = { ...o, hinge: o.hinge === 'a' ? 'b' : 'a' };
    return JSON.stringify(windowLeaves(o)) === JSON.stringify(windowLeaves(other)) ? null : 'Cambiar de lado las bisagras de la hoja';
  }
  if (o.kind === 'abatible') return 'Cambiar las bisagras de lado';
  if (o.kind === 'corredera' || o.kind === 'empotrada') return 'Recoger hacia el otro lado';
  return null;
}

/** Dónde cabe una copia del hueco en su muro, al lado (o null si no cabe). */
function copySlot(plan: Plan, o: Opening): number | null {
  const gap = 20;
  for (const off of [o.offset + o.width + gap, o.offset - o.width - gap]) if (fitsOpening(plan, o.wallId, off, o.width)) return off;
  return null;
}

/** Qué se puede hacer con lo seleccionado; null si no hay nada. */
export function selectionActions(plan: Plan, sel: Partial<Selection>): Actions | null {
  const n = selectionCount(sel);
  if (n === 0) {
    const room = sel.room ? roomAt(plan, sel.room) : null;
    if (!room) return null;
    const why = 'Una estancia sale de sus muros: se cambia con ellos';
    return {
      rotate: off(why),
      mirror: off(why),
      duplicate: off(why),
      lock: off('Una estancia sale de sus muros: bloquea los muros'),
      remove: room.tagId ? on('Eliminar el nombre y el uso (Supr); los muros se quedan') : off('No tiene nombre ni uso que quitar'),
    };
  }
  const walls = sel.walls?.length ?? 0;
  const nodes = sel.nodes?.length ?? 0;
  const o = onlyOpening(plan, sel);
  const locked = !!o?.locked;

  // Girar
  let rotate: ActionInfo;
  if (o) {
    const t = flipTitle(o);
    rotate = locked ? off(LOCKED_ITEM) : t ? on(t) : off('No tiene hoja que dar la vuelta');
  } else {
    const r = rotatable(plan, sel);
    rotate = r.count
      ? on('Girar 90° (G; Mayús+G, al revés)')
      : off(
          r.lockedOut
            ? LOCKED_ITEM
            : (sel.fixtures?.length ?? 0) > 0 && n === sel.fixtures!.length
              ? 'Las de pared miran a la estancia: se orientan solas al pegarlas a una pared'
              : walls || nodes
                ? 'Un muro no gira: arrastra sus nudos'
                : 'No se puede girar',
        );
  }

  // Reflejar
  let mirror: ActionInfo;
  const furniture = (sel.furniture ?? []).filter((id) => plan.furniture[id]);
  if (o) {
    const t = hingeTitle(o);
    mirror = locked ? off(LOCKED_ITEM) : t ? on(t) : off('Es igual por los dos lados');
  } else if (furniture.length === n && n === 1) {
    mirror = plan.furniture[furniture[0]].locked ? off(LOCKED_ITEM) : on('Reflejar de izquierda a derecha');
  } else if (furniture.length === n && selectedGroup(plan, furniture)) {
    mirror = furniture.some((id) => plan.furniture[id].locked) ? off(LOCKED_ITEM) : on('Reflejar el grupo de izquierda a derecha');
  } else if (furniture.length === n) {
    mirror = off('Agrúpalos (Ctrl+G) para reflejarlos juntos');
  } else {
    mirror = off(walls || nodes ? 'Un muro no se refleja' : 'Es igual por los dos lados');
  }

  // Duplicar
  let duplicate: ActionInfo;
  const copies = furniture.length + (sel.fixtures?.length ?? 0) + (sel.structure?.length ?? 0);
  if (o) duplicate = copySlot(plan, o) === null ? off('No cabe otro igual a su lado en este muro') : on('Duplicar: otro igual al lado, en el mismo muro (Ctrl+D)');
  else if (copies) duplicate = on(walls || nodes || sel.openings?.length ? 'Duplicar (Ctrl+D): los muros y los huecos no se copian' : 'Duplicar (Ctrl+D)');
  else duplicate = off(walls || nodes ? 'Los muros se dibujan con la herramienta Muro (T)' : 'No se puede duplicar');

  // Bloquear
  const l = lockableOf(plan, sel);
  const all = allLocked(plan, l);
  const lock: ActionInfo = lockCount(l)
    ? { enabled: true, pressed: all, title: all ? `Desbloquear ${lockWords(plan, l)} (Ctrl+Mayús+L)` : 'Bloquear: no se mueve, ni gira, ni cambia de medidas, ni se borra (Ctrl+Mayús+L)' }
    : off('Un nudo es de sus muros: bloquea los muros');

  // Eliminar
  const k = kept(plan, sel);
  const stuck = selectionCount(k);
  const remove =
    stuck === n
      ? off(nodes && n === 1 ? 'Es de un muro bloqueado: no se borra' : 'Está bloqueado: quítale «Bloquear» (o pulsa Ctrl+Mayús+L) para borrarlo.')
      : on(nodes && n === 1 ? 'Eliminar el nudo y sus muros (Supr)' : stuck ? 'Eliminar (Supr): lo bloqueado se queda' : 'Eliminar (Supr)');

  return { rotate, mirror, duplicate, lock, remove };
}

/** Gira lo seleccionado 90° (o lo que diga step); en un hueco solo, le da la vuelta. lockedOut: algo bloqueado se ha quedado. */
export function rotateSelected(plan: Plan, sel: Partial<Selection>, step: number): { plan: Plan; lockedOut: boolean } {
  const o = onlyOpening(plan, sel);
  if (o) {
    if (o.locked) return { plan, lockedOut: true };
    if (!flipTitle(o)) return { plan, lockedOut: false };
    const patch: Partial<Opening> = isWindowKind(o.kind) ? { inside: windowInside(plan, o) === 1 ? -1 : 1 } : { side: o.side === 1 ? -1 : 1 };
    return { plan: { ...plan, openings: { ...plan.openings, [o.id]: { ...o, ...patch } } }, lockedOut: false };
  }
  const r = rotatable(plan, sel);
  let p = plan;
  if (r.group) p = rotateGroup(p, r.group.id, step);
  if (r.furniture.length) p = rotateFurniture(p, r.furniture, step);
  if (r.structure.length) {
    const structure = { ...p.structure };
    for (const id of r.structure) structure[id] = { ...structure[id], rotation: normDeg(structure[id].rotation + step) };
    p = { ...p, structure };
  }
  if (r.fixtures.length) {
    const fixtures = { ...p.fixtures };
    for (const id of r.fixtures) fixtures[id] = { ...fixtures[id], rotation: normDeg(fixtures[id].rotation + step) };
    p = { ...p, fixtures };
  }
  return { plan: p, lockedOut: r.lockedOut };
}

/** Refleja lo seleccionado: un mueble o un grupo de izquierda a derecha; un hueco, sus bisagras. */
export function mirrorSelected(plan: Plan, sel: Partial<Selection>): Plan {
  const a = selectionActions(plan, sel);
  if (!a?.mirror.enabled) return plan;
  const o = onlyOpening(plan, sel);
  if (o) return { ...plan, openings: { ...plan.openings, [o.id]: { ...o, hinge: o.hinge === 'a' ? 'b' : 'a' } } };
  const ids = sel.furniture ?? [];
  if (ids.length === 1) {
    const f = plan.furniture[ids[0]];
    return { ...plan, furniture: { ...plan.furniture, [f.id]: { ...f, mirror: !f.mirror } } };
  }
  const g = selectedGroup(plan, ids);
  return g ? mirrorGroup(plan, g.id) : plan;
}

/**
 * Duplica lo seleccionado (las copias, sin bloquear): los muebles, la estructura y los techos o suelos,
 * un poco desplazados; lo de pared, a lo largo de la pared; un hueco solo, al lado en su muro. Devuelve
 * el plano y la selección de las copias, o null si no hay nada que copiar.
 */
export function duplicateSelected(plan: Plan, sel: Partial<Selection>): [Plan, Partial<Selection>] | null {
  const o = onlyOpening(plan, sel);
  if (o) {
    const offset = copySlot(plan, o);
    if (offset === null) return null;
    const id = newId('o');
    const copy: Opening = { ...o, id, offset };
    delete copy.locked;
    // Puerta de entrada solo hay una.
    delete copy.entry;
    return [{ ...plan, openings: { ...plan.openings, [id]: copy } }, { openings: [id] }];
  }
  const step = { x: 20, y: 20 };
  let p = plan;
  const out: Partial<Selection> = {};
  const fids = (sel.furniture ?? []).filter((id) => plan.furniture[id]);
  if (fids.length) {
    const [np, ids] = duplicateFurniture(p, fids, step);
    p = np;
    out.furniture = ids;
  }
  const fx = (sel.fixtures ?? []).filter((id) => plan.fixtures[id]);
  if (fx.length) {
    const fixtures = { ...p.fixtures };
    out.fixtures = fx.map((id) => {
      const f = plan.fixtures[id];
      const r = (f.rotation * Math.PI) / 180;
      // Las de pared, a su lado en la misma pared (perpendicular a hacia donde miran).
      const d = FIXTURES[f.kind].mount === 'pared' ? { x: -Math.sin(r) * 20, y: Math.cos(r) * 20 } : step;
      const nid = newId('i');
      const copy = { ...f, id: nid, x: f.x + d.x, y: f.y + d.y };
      delete copy.locked;
      fixtures[nid] = copy;
      return nid;
    });
    p = { ...p, fixtures };
  }
  const st = (sel.structure ?? []).filter((id) => plan.structure[id]);
  if (st.length) {
    const structure = { ...p.structure };
    out.structure = st.map((id) => {
      const e = plan.structure[id];
      const nid = newId('s');
      const copy = { ...e, id: nid, x: e.x + step.x, y: e.y + step.y };
      delete copy.locked;
      structure[nid] = copy;
      return nid;
    });
    p = { ...p, structure };
  }
  return p === plan ? null : [p, out];
}

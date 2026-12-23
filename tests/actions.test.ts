// Acciones comunes sobre lo seleccionado (la barra de Propiedades y el menú contextual): girar,
// reflejar, duplicar, bloquear y eliminar valen para todo, y lo bloqueado no se mueve ni se borra.

import { beforeEach, describe, expect, it } from 'vitest';
import { duplicateSelected, mirrorSelected, rotateSelected, selectionActions } from '../src/model/actions';
import { addFixture } from '../src/model/fixtures';
import { addFurniture } from '../src/model/furniture';
import { groupFurniture } from '../src/model/groups';
import { allLocked, lockable, lockableOf, lockLabel, setLocked } from '../src/model/locks';
import { addOpening, addWall, deleteItems, emptyPlan, emptySelection, sanitizePlan, type Target } from '../src/model/plan';
import { addStructure } from '../src/model/structure';
import type { Id, Plan } from '../src/model/types';
import { useEditor } from '../src/state/editor';

const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });
const EXT = { thickness: 20, height: 260, kind: 'exterior' as const };

/** Un muro de 0 a 500 con una puerta y una ventana; un mueble, una persona, dos instalaciones y un pilar. */
function sample() {
  let plan: Plan = addWall(emptyPlan(), free(0, 0), free(500, 0), EXT).plan;
  const wall = Object.keys(plan.walls)[0];
  let door: Id, win: Id, sofa: Id, man: Id, plug: Id, lamp: Id, pillar: Id;
  [plan, door] = addOpening(plan, { wallId: wall, kind: 'abatible', offset: 80, width: 80 });
  [plan, win] = addOpening(plan, { wallId: wall, kind: 'ventana', offset: 300, width: 100 });
  [plan, sofa] = addFurniture(plan, { type: 'sofa-3', x: 200, y: 200, width: 210, depth: 90, height: 85 });
  [plan, man] = addFurniture(plan, { type: 'persona-hombre', x: 400, y: 250, width: 50, depth: 30, height: 175 });
  [plan, plug] = addFixture(plan, { kind: 'enchufe', x: 150, y: 10, rotation: 90, height: 30 });
  [plan, lamp] = addFixture(plan, { kind: 'luz-techo', x: 250, y: 150, rotation: 0, height: 260 });
  [plan, pillar] = addStructure(plan, { kind: 'pilar', x: 100, y: 300, rotation: 0, width: 30, depth: 40 });
  return { plan, wall, door, win, sofa, man, plug, lamp, pillar };
}

describe('bloquear cualquier cosa', () => {
  it('muebles, habitantes, instalaciones y puertas se bloquean y desbloquean', () => {
    const { plan, door, sofa, man, plug } = sample();
    const sel = { furniture: [sofa, man], fixtures: [plug], openings: [door] };
    const l = lockableOf(plan, sel);
    expect(l).toEqual(lockable({ furniture: [sofa, man], fixtures: [plug], openings: [door] }));
    expect(lockLabel(plan, l)).toBe('Bloquear 1 puerta, 2 muebles y 1 punto de instalación');
    const locked = setLocked(plan, l, true);
    expect(allLocked(locked, l)).toBe(true);
    expect(locked.furniture[sofa].locked).toBe(true);
    expect(locked.fixtures[plug].locked).toBe(true);
    expect(locked.openings[door].locked).toBe(true);
    const open = setLocked(locked, l, false);
    expect(allLocked(open, l)).toBe(false);
    expect('locked' in open.furniture[sofa]).toBe(false);
  });

  it('lo bloqueado no se borra y se conserva al guardar', () => {
    const { plan, sofa, man, plug, lamp } = sample();
    const locked = setLocked(plan, lockable({ furniture: [sofa], fixtures: [plug] }), true);
    const after = deleteItems(locked, { ...emptySelection(), furniture: [sofa, man], fixtures: [plug, lamp] });
    expect(after.furniture[sofa]).toBeDefined();
    expect(after.furniture[man]).toBeUndefined();
    expect(after.fixtures[plug]).toBeDefined();
    expect(after.fixtures[lamp]).toBeUndefined();
    const again = sanitizePlan(JSON.parse(JSON.stringify(locked)));
    expect(again.furniture[sofa].locked).toBe(true);
    expect(again.fixtures[plug].locked).toBe(true);
  });

  it('la barra dice si está bloqueado y por qué no se puede', () => {
    const { plan, sofa } = sample();
    const locked = setLocked(plan, lockable({ furniture: [sofa] }), true);
    const a = selectionActions(locked, { furniture: [sofa] })!;
    expect(a.lock).toMatchObject({ enabled: true, pressed: true });
    expect(a.rotate.enabled).toBe(false);
    expect(a.mirror.enabled).toBe(false);
    expect(a.remove.enabled).toBe(false);
    expect(a.rotate.title).toMatch(/bloqueado/i);
    // Duplicar sí: la copia sale sin bloquear.
    expect(a.duplicate.enabled).toBe(true);
    const [p, copy] = duplicateSelected(locked, { furniture: [sofa] })!;
    expect(p.furniture[copy.furniture![0]].locked).toBeUndefined();
  });
});

describe('girar', () => {
  it('gira 90° muebles, estructura e instalaciones de techo; las de pared no', () => {
    const { plan, sofa, plug, lamp, pillar } = sample();
    const sel = { furniture: [sofa], fixtures: [plug, lamp], structure: [pillar] };
    expect(selectionActions(plan, sel)!.rotate.enabled).toBe(true);
    const { plan: p, lockedOut } = rotateSelected(plan, sel, 90);
    expect(lockedOut).toBe(false);
    expect(p.furniture[sofa].rotation).toBe(90);
    expect(p.structure[pillar].rotation).toBe(90);
    expect(p.fixtures[lamp].rotation).toBe(90);
    expect(p.fixtures[plug].rotation).toBe(90 /* la de pared se queda como estaba */);
    expect(selectionActions(plan, { fixtures: [plug] })!.rotate.enabled).toBe(false);
  });

  it('lo bloqueado se queda sin girar y lo avisa', () => {
    const { plan, sofa, pillar } = sample();
    const locked = setLocked(plan, lockable({ structure: [pillar] }), true);
    const { plan: p, lockedOut } = rotateSelected(locked, { furniture: [sofa], structure: [pillar] }, 90);
    expect(lockedOut).toBe(true);
    expect(p.furniture[sofa].rotation).toBe(90);
    expect(p.structure[pillar].rotation).toBe(0);
  });

  it('en una puerta, girar le da la vuelta y reflejar cambia las bisagras', () => {
    const { plan, door } = sample();
    const sel = { openings: [door] };
    const before = plan.openings[door];
    const turned = rotateSelected(plan, sel, 90).plan.openings[door];
    expect(turned.side).not.toBe(before.side ?? 1);
    const mirrored = mirrorSelected(plan, sel).openings[door];
    expect(mirrored.hinge).not.toBe(before.hinge);
  });

  it('un grupo con algo bloqueado no gira', () => {
    const { plan: p0, sofa, man } = sample();
    const [p1] = groupFurniture(p0, [sofa, man], 'Salón');
    const plan = setLocked(p1, lockable({ furniture: [man] }), true);
    const a = selectionActions(plan, { furniture: [sofa, man] })!;
    expect(a.rotate.enabled).toBe(false);
    expect(a.mirror.enabled).toBe(false);
  });
});

describe('reflejar y duplicar', () => {
  it('refleja también un habitante', () => {
    const { plan, man } = sample();
    expect(selectionActions(plan, { furniture: [man] })!.mirror.enabled).toBe(true);
    expect(mirrorSelected(plan, { furniture: [man] }).furniture[man].mirror).toBe(true);
  });

  it('varios muebles sueltos no se reflejan: hay que agruparlos', () => {
    const { plan, sofa, man } = sample();
    const a = selectionActions(plan, { furniture: [sofa, man] })!;
    expect(a.mirror.enabled).toBe(false);
    expect(a.mirror.title).toMatch(/Agrúpalos/);
  });

  it('duplica instalaciones y estructura; la de pared, a lo largo de la pared', () => {
    const { plan, plug, lamp, pillar } = sample();
    const [p, out] = duplicateSelected(plan, { fixtures: [plug, lamp], structure: [pillar] })!;
    expect(out.fixtures).toHaveLength(2);
    expect(out.structure).toHaveLength(1);
    const plugCopy = p.fixtures[out.fixtures![0]];
    // El enchufe mira hacia y (giro 90°): la copia se aparta en x, sin despegarse de la pared.
    expect(plugCopy.x).toBeCloseTo(plan.fixtures[plug].x - 20, 6);
    expect(plugCopy.y).toBeCloseTo(plan.fixtures[plug].y, 6);
    expect(p.structure[out.structure![0]]).toMatchObject({ kind: 'pilar', x: 120, y: 320 });
    expect(out.fixtures![0].startsWith('i')).toBe(true);
  });

  it('una ventana se duplica al lado, en el mismo muro, si cabe', () => {
    const { plan, win, wall } = sample();
    const [p, out] = duplicateSelected(plan, { openings: [win] })!;
    const copy = p.openings[out.openings![0]];
    expect(copy).toMatchObject({ wallId: wall, kind: 'ventana', width: 100, offset: 420 });
    // Ya no cabe otra a la derecha ni entre la puerta y la primera.
    const busy = selectionActions(p, { openings: [out.openings![0]] })!;
    expect(busy.duplicate.enabled).toBe(false);
  });

  it('los muros no se duplican ni giran', () => {
    const { plan, wall } = sample();
    const a = selectionActions(plan, { walls: [wall] })!;
    expect(a.duplicate.enabled).toBe(false);
    expect(a.rotate.enabled).toBe(false);
    expect(a.lock.enabled).toBe(true);
    expect(a.remove.enabled).toBe(true);
  });

  it('sin nada seleccionado no hay acciones', () => {
    expect(selectionActions(sample().plan, {})).toBeNull();
  });
});

describe('acciones del editor', () => {
  beforeEach(() => {
    const { plan } = sample();
    useEditor.setState((s) => ({ doc: { ...s.doc, plan } }));
  });

  it('duplicar selecciona las copias; girar y reflejar se deshacen', () => {
    const s = useEditor.getState();
    const lamp = Object.values(s.doc.plan.fixtures).find((f) => f.kind === 'luz-techo')!.id;
    s.select({ fixtures: [lamp] });
    s.duplicateSelection();
    const copies = useEditor.getState().selection.fixtures;
    expect(copies).toHaveLength(1);
    expect(copies[0]).not.toBe(lamp);
    useEditor.getState().rotateSelection(90);
    expect(useEditor.getState().doc.plan.fixtures[copies[0]].rotation).toBe(90);
    useEditor.getState().undo();
    expect(useEditor.getState().doc.plan.fixtures[copies[0]].rotation).toBe(0);
  });
});

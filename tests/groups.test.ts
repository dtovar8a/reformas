// Grupos de muebles: agrupar, desagrupar, mover, girar, reflejar, duplicar y borrar.

import { describe, expect, it } from 'vitest';
import { addFurniture, duplicateFurniture, furnitureCorners } from '../src/model/furniture';
import {
  expandGroups,
  groupFrame,
  groupFurniture,
  groupMembers,
  groupOf,
  mirrorGroup,
  placeGroup,
  removeFromGroup,
  renameGroup,
  rotateGroup,
  selectedGroup,
  ungroupFurniture,
} from '../src/model/groups';
import { deleteItems, emptyPlan, sanitizePlan } from '../src/model/plan';
import type { Id, Plan } from '../src/model/types';

/** Cama de 160 × 200 con dos mesillas, y una silla suelta. */
function bedroom(): { plan: Plan; bed: Id; left: Id; right: Id; chair: Id } {
  let p = emptyPlan();
  let bed: Id, left: Id, right: Id, chair: Id;
  [p, bed] = addFurniture(p, { type: 'cama-150', x: 0, y: 0, width: 160, depth: 200, height: 50 });
  [p, left] = addFurniture(p, { type: 'mesilla', x: -110, y: -80, width: 50, depth: 40, height: 50 });
  [p, right] = addFurniture(p, { type: 'mesilla', x: 110, y: -80, width: 50, depth: 40, height: 50 });
  [p, chair] = addFurniture(p, { type: 'silla', x: 300, y: 300, width: 45, depth: 50, height: 90 });
  return { plan: p, bed, left, right, chair };
}

const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 1);

describe('grupos de muebles', () => {
  it('agrupa, se reconoce entero y se desagrupa', () => {
    const { plan, bed, left, right, chair } = bedroom();
    const [p, gid] = groupFurniture(plan, [bed, left, right], ' Dormitorio ');
    expect(gid).toBeTruthy();
    expect(p.groups[gid!]).toMatchObject({ name: 'Dormitorio', rotation: 0 });
    expect(groupMembers(p, gid!).sort()).toEqual([bed, left, right].sort());
    expect(groupOf(p, left)?.id).toBe(gid);
    expect(groupOf(p, chair)).toBeNull();
    // Un elemento trae a todo su grupo.
    expect(expandGroups(p, [left]).sort()).toEqual([bed, left, right].sort());
    expect(expandGroups(p, [chair])).toEqual([chair]);
    expect(selectedGroup(p, [bed, left, right])?.id).toBe(gid);
    expect(selectedGroup(p, [bed, left])).toBeNull();
    expect(selectedGroup(p, [bed, left, right, chair])).toBeNull();
    const q = ungroupFurniture(p, [gid!]);
    expect(Object.keys(q.groups)).toHaveLength(0);
    expect(Object.values(q.furniture).every((f) => !f.group)).toBe(true);
    // Los muebles no se mueven.
    expect(q.furniture[left]).toMatchObject({ x: -110, y: -80 });
  });

  it('hacen falta dos; agrupar grupos los funde en uno', () => {
    const { plan, bed, left, right, chair } = bedroom();
    expect(groupFurniture(plan, [bed])[1]).toBeNull();
    const [p1, g1] = groupFurniture(plan, [bed, left]);
    const [p2, g2] = groupFurniture(p1, [right, chair]);
    // Basta un elemento de cada grupo.
    const [p3, g3] = groupFurniture(p2, [left, chair]);
    expect(groupMembers(p3, g3!)).toHaveLength(4);
    expect(p3.groups[g1!]).toBeUndefined();
    expect(p3.groups[g2!]).toBeUndefined();
    expect(Object.keys(p3.groups)).toEqual([g3]);
  });

  it('el recuadro contiene a todos sus elementos, con el giro del mueble más grande', () => {
    let { plan, bed, left, right } = bedroom();
    plan = { ...plan, furniture: { ...plan.furniture, [bed]: { ...plan.furniture[bed], rotation: 90 } } };
    const [p, gid] = groupFurniture(plan, [left, bed, right]);
    expect(p.groups[gid!].rotation).toBe(90);
    const fr = groupFrame(p, gid!)!;
    // Girado 90°, el ancho del recuadro va en vertical (de y = -100, las mesillas, a 80, la cama) y el
    // fondo en horizontal (de mesilla a mesilla).
    near(fr.width, 180);
    near(fr.depth, 270);
    near(fr.x, 0);
    near(fr.y, -10);
  });

  it('gira alrededor del centro del recuadro, sin deformarse', () => {
    const { plan, bed, left, right } = bedroom();
    const [p, gid] = groupFurniture(plan, [bed, left, right]);
    const fr = groupFrame(p, gid!)!;
    const q = rotateGroup(p, gid!, 90);
    const fr2 = groupFrame(q, gid!)!;
    expect(q.groups[gid!].rotation).toBe(90);
    near(fr2.x, fr.x);
    near(fr2.y, fr.y);
    near(fr2.width, fr.width);
    near(fr2.depth, fr.depth);
    // Cada mueble gira con el grupo: la cama, 90°; la mesilla izquierda pasa arriba a la derecha.
    expect(q.furniture[bed].rotation).toBe(90);
    expect(q.furniture[left].rotation).toBe(90);
    const dx = p.furniture[left].x - fr.x;
    const dy = p.furniture[left].y - fr.y;
    near(q.furniture[left].x, fr.x - dy);
    near(q.furniture[left].y, fr.y + dx);
    // La distancia entre las mesillas no cambia.
    const d = (r: Plan) => Math.hypot(r.furniture[left].x - r.furniture[right].x, r.furniture[left].y - r.furniture[right].y);
    near(d(q), d(p));
    // Cuatro giros de 90° lo dejan como estaba.
    let r = q;
    for (let i = 0; i < 3; i++) r = rotateGroup(r, gid!, 90);
    near(r.furniture[left].x, p.furniture[left].x);
    near(r.furniture[left].y, p.furniture[left].y);
    expect(r.groups[gid!].rotation).toBe(0);
  });

  it('se coloca en otro sitio con otro giro', () => {
    const { plan, bed, left, right } = bedroom();
    const [p, gid] = groupFurniture(plan, [bed, left, right]);
    const q = placeGroup(p, gid!, { x: 500, y: 400 }, 180);
    const fr = groupFrame(q, gid!)!;
    near(fr.x, 500);
    near(fr.y, 400);
    expect(q.furniture[bed].rotation).toBe(180);
    // Las mesillas siguen en la cabecera: girada 180°, la cabecera queda abajo.
    expect(q.furniture[left].y).toBeGreaterThan(q.furniture[bed].y);
  });

  it('refleja de izquierda a derecha', () => {
    let p = emptyPlan();
    let sofa: Id, lamp: Id;
    [p, sofa] = addFurniture(p, { type: 'sofa-chaise', x: 0, y: 0, width: 250, depth: 160, height: 85 });
    [p, lamp] = addFurniture(p, { type: 'lampara-pie', x: 160, y: -50, width: 40, depth: 40, height: 160 });
    const [g, gid] = groupFurniture(p, [sofa, lamp]);
    const fr = groupFrame(g, gid!)!;
    const q = mirrorGroup(g, gid!);
    // La lámpara pasa al otro lado y el sofá se refleja (la chaise cambia de lado).
    near(q.furniture[lamp].x - fr.x, -(g.furniture[lamp].x - fr.x));
    near(q.furniture[lamp].y, g.furniture[lamp].y);
    expect(q.furniture[sofa].mirror).toBe(true);
    expect(q.furniture[sofa].rotation).toBe(0);
    // Dos veces, como estaba.
    const r = mirrorGroup(q, gid!);
    near(r.furniture[lamp].x, g.furniture[lamp].x);
    expect(r.furniture[sofa].mirror).toBe(false);
  });

  it('refleja un grupo girado respecto a su propio eje', () => {
    const { plan, bed, left, right } = bedroom();
    const [p0, gid] = groupFurniture(plan, [bed, left, right]);
    const p = rotateGroup(p0, gid!, 90);
    const q = mirrorGroup(p, gid!);
    // Las mesillas son simétricas respecto al eje del grupo: se cambian de sitio.
    near(q.furniture[left].x, p.furniture[right].x);
    near(q.furniture[left].y, p.furniture[right].y);
    expect(q.furniture[bed].rotation).toBe(90);
  });

  it('duplicar un grupo entero da otro grupo; una pieza suelta se queda en el suyo', () => {
    const { plan, bed, left, right } = bedroom();
    const [p, gid] = groupFurniture(plan, [bed, left, right], 'Dormitorio');
    const [q, copies] = duplicateFurniture(p, [bed, left, right], { x: 20, y: 20 });
    const ng = q.furniture[copies[0]].group!;
    expect(ng).not.toBe(gid);
    expect(q.groups[ng].name).toBe('Dormitorio');
    expect(groupMembers(q, ng)).toHaveLength(3);
    expect(groupMembers(q, gid!)).toHaveLength(3);
    const [r, one] = duplicateFurniture(p, [left], { x: 20, y: 20 });
    expect(r.furniture[one[0]].group).toBe(gid);
    expect(groupMembers(r, gid!)).toHaveLength(4);
  });

  it('un grupo que se queda con un elemento deja de serlo', () => {
    const { plan, bed, left, right } = bedroom();
    const [p, gid] = groupFurniture(plan, [bed, left]);
    const q = deleteItems(p, { furniture: [left] });
    expect(q.groups[gid!]).toBeUndefined();
    expect(q.furniture[bed].group).toBeUndefined();
    const [p2, g2] = groupFurniture(plan, [bed, left, right]);
    const r = removeFromGroup(p2, [left]);
    expect(r.furniture[left].group).toBeUndefined();
    expect(groupMembers(r, g2!)).toHaveLength(2);
    const t = removeFromGroup(r, [right]);
    expect(Object.keys(t.groups)).toHaveLength(0);
  });

  it('se renombra y sobrevive a guardar y leer', () => {
    const { plan, bed, left, right } = bedroom();
    const [p0, gid] = groupFurniture(plan, [bed, left, right]);
    const p = rotateGroup(renameGroup(p0, gid!, 'Suite'), gid!, 30);
    const back = sanitizePlan(JSON.parse(JSON.stringify(p)));
    expect(back.groups[gid!]).toEqual({ id: gid, name: 'Suite', rotation: 30 });
    expect(groupMembers(back, gid!)).toHaveLength(3);
    // Un plano antiguo, sin grupos, se lee con la lista vacía.
    const old = JSON.parse(JSON.stringify(plan));
    delete old.groups;
    expect(sanitizePlan(old).groups).toEqual({});
    // Referencias rotas: un grupo de uno se deshace y el que falta se crea.
    const broken = JSON.parse(JSON.stringify(p));
    broken.groups = {};
    broken.furniture[bed].group = 'otro';
    const fixed = sanitizePlan(broken);
    expect(fixed.furniture[bed].group).toBeUndefined();
    expect(fixed.groups[gid!]).toMatchObject({ name: '', rotation: 0 });
  });

  it('el recuadro de un elemento coincide con sus esquinas', () => {
    const { plan, bed, left } = bedroom();
    const [p, gid] = groupFurniture(plan, [bed, left]);
    const fr = groupFrame(p, gid!)!;
    const xs = [...furnitureCorners(p.furniture[bed]), ...furnitureCorners(p.furniture[left])].map((c) => c.x);
    near(fr.x - fr.width / 2, Math.min(...xs));
    near(fr.x + fr.width / 2, Math.max(...xs));
  });
});

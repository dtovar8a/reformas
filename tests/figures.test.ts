import { describe, expect, it } from 'vitest';
import { catalogItem, CATALOG, planOrder } from '../src/furniture/catalog';
import { berthsOf, figureModel, figurePlan, seatsOf, snapFigure } from '../src/furniture/figures';
import { DEFAULT_RULES, runChecks } from '../src/model/checks';
import { FIGURE_DEFAULTS, FIGURE_KINDS, FIGURE_TYPES, figureKind, garments, poseLabel, sanitizeLook, type FigureKind } from '../src/model/figures';
import { addFurniture, furnitureAxes, sanitizeMyFurniture, templateOf } from '../src/model/furniture';
import { addOpening, addWall, emptyPlan, sanitizePlan, type Target } from '../src/model/plan';
import type { FigureLook, Furniture, Plan } from '../src/model/types';
import { buildModel } from '../src/three/model3d';

const look = (k: FigureKind, patch: Partial<FigureLook> = {}): FigureLook => ({ ...FIGURE_DEFAULTS[k], ...patch });

/** Pone un mueble del catálogo con sus medidas. */
function put(plan: Plan, type: string, x: number, y: number, rotation = 0, extra: Partial<Furniture> = {}): [Plan, string] {
  const i = catalogItem(type);
  return addFurniture(plan, { type, x, y, rotation, width: i.w, depth: i.d, height: i.h, ...extra });
}

/** Coloca un habitante encajado donde caiga p. */
function figure(plan: Plan, k: FigureKind, l: FigureLook, x: number, y: number, rotation = 0): [Plan, string] {
  const sn = snapFigure(plan, { type: FIGURE_TYPES[k], rotation, figure: l }, { x, y }, { tol: 60 });
  return addFurniture(plan, { type: FIGURE_TYPES[k], label: '', mirror: false, ...sn });
}

describe('habitantes: catálogo y medidas', () => {
  it('salen en el catálogo, en su categoría, con medidas a escala', () => {
    const items = CATALOG.filter((i) => i.cat === 'habitantes');
    expect(items.map((i) => i.name)).toEqual(['Hombre', 'Mujer', 'Niño', 'Niña', 'Perro', 'Gato']);
    expect(catalogItem('persona-hombre').h).toBeCloseTo(179, 0);
    expect(catalogItem('persona-mujer').h).toBeLessThan(catalogItem('persona-hombre').h);
    expect(catalogItem('persona-nina').h).toBeLessThan(130);
    expect(catalogItem('persona-hombre').w).toBeLessThan(60);
    expect(catalogItem('mascota-gato').h).toBeLessThan(catalogItem('mascota-perro').h);
    for (const k of FIGURE_KINDS) expect(figureKind(FIGURE_TYPES[k])).toBe(k);
    expect(figureKind('sofa-3')).toBeNull();
  });

  it('cada postura tiene su caja, y todas las piezas caben en ella', () => {
    for (const k of FIGURE_KINDS) {
      for (const pose of ['pie', 'sentado', 'tumbado'] as const) {
        const m = figureModel(k, look(k, { pose }), 42);
        expect(m.width).toBeGreaterThan(5);
        expect(m.depth).toBeGreaterThan(5);
        for (const p of m.parts) {
          const [x0, x1, y0, y1] = p.k === 'box' ? [p.x, p.x + p.w, p.y, p.y + p.d] : p.k === 'disc' ? [p.cx - p.rx, p.cx + p.rx, p.y, p.y + p.d] : p.k === 'rod' ? [p.x, p.x + p.w, p.cy - p.ry, p.cy + p.ry] : [p.cx - p.rx * Math.max(1, p.k === 'cyl' ? p.taper ?? 1 : 1), p.cx + p.rx * Math.max(1, p.k === 'cyl' ? p.taper ?? 1 : 1), p.cy - p.ry, p.cy + p.ry];
          expect(x0).toBeGreaterThanOrEqual(-0.01);
          expect(y0).toBeGreaterThanOrEqual(-0.01);
          expect(x1).toBeLessThanOrEqual(m.width + 0.06);
          expect(y1).toBeLessThanOrEqual(m.depth + 0.06);
        }
      }
    }
    // Tumbada, a lo largo es su estatura; sentada, es más baja que de pie.
    const man = (pose: FigureLook['pose']) => figureModel('hombre', look('hombre', { pose }), 42);
    expect(man('tumbado').depth).toBeGreaterThan(175);
    expect(man('tumbado').height).toBeLessThan(35);
    expect(man('sentado').height).toBeLessThan(man('pie').height - 60);
    // Sentada, las piernas bajan hasta el suelo: las piezas empiezan 42 cm por debajo del asiento.
    expect(Math.min(...man('sentado').parts.map((p) => p.z0))).toBeCloseTo(-42, 0);
    // En el suelo, con las piernas estiradas: más larga y nada por debajo.
    const floor = figureModel('hombre', look('hombre', { pose: 'sentado' }), 0);
    expect(floor.depth).toBeGreaterThan(man('sentado').depth);
    expect(Math.min(...floor.parts.map((p) => p.z0))).toBeGreaterThan(-5);
  });

  it('la ropa cambia los colores de las piezas', () => {
    const colors = (l: FigureLook) => new Set(figureModel('hombre', l).parts.map((p) => p.color));
    const casual = colors(look('hombre', { outfit: 'casual', top: '#b8383a', bottom: '#4a6a92' }));
    expect(casual.has('#b8383a') && casual.has('#4a6a92')).toBe(true);
    // El pijama es de un color entero; el traje lleva camisa blanca y corbata.
    const pj = colors(look('hombre', { outfit: 'pijama', top: '#9cc3dc', bottom: '#4a6a92' }));
    expect(pj.has('#9cc3dc') && !pj.has('#4a6a92')).toBe(true);
    const suit = colors(look('hombre', { outfit: 'elegante', top: '#25272a', bottom: '#25272a' }));
    expect(suit.has('#f4f2ec')).toBe(true);
    // Deportiva: pantalón corto en los hombres (se ve la piel de las piernas), mallas en las mujeres.
    const sporty = (k: FigureKind) => figureModel(k, look(k, { outfit: 'deporte', skin: '#c99268' })).parts.filter((p) => p.color === '#c99268').length;
    expect(sporty('hombre')).toBeGreaterThan(sporty('mujer'));
    // El pelo, del color elegido; en las mascotas, el pelaje.
    expect(colors(look('hombre', { hair: '#d6b36e' })).has('#d6b36e')).toBe(true);
    expect(new Set(figureModel('perro', look('perro', { hair: '#2a2725' })).parts.map((p) => p.color)).has('#2a2725')).toBe(true);
  });

  it('nombres de las prendas y de las posturas', () => {
    expect(garments('mujer', 'elegante')).toEqual({ top: 'Vestido', bottom: null });
    expect(garments('hombre', 'elegante')).toEqual({ top: 'Chaqueta', bottom: 'Pantalón' });
    expect(garments('nina', 'deporte').bottom).toBe('Mallas');
    expect(garments('nino', 'pijama').bottom).toBeNull();
    expect(poseLabel('sentado', 'mujer')).toBe('Sentada');
    expect(poseLabel('tumbado', 'perro')).toBe('Tumbado');
  });

  it('el símbolo del plano sale de las piezas, de colores y con el pelo encima', () => {
    const m = figureModel('mujer', look('mujer', { hair: '#a24a24' }));
    const prims = figurePlan(m.parts);
    expect(prims.length).toBeGreaterThan(8);
    expect(prims.at(-1)).toMatchObject({ color: '#a24a24' });
    // Encima de todo en el plano, también de la cama.
    const [p] = put(emptyPlan(), 'cama-150', 0, 0);
    const [q, id] = figure(p, 'mujer', look('mujer', { pose: 'tumbado' }), 0, 0);
    expect(planOrder(Object.values(q.furniture)).at(-1)!.id).toBe(id);
  });
});

describe('habitantes: sentarse y tumbarse', () => {
  it('sentado en un sofá: en la plaza más cercana, de cara al frente y a la altura del asiento', () => {
    const [p, sofa] = put(emptyPlan(), 'sofa-3', 300, 200, 90);
    const seats = seatsOf(p.furniture[sofa]);
    expect(seats).toHaveLength(3);
    // Girado 90°, el frente del sofá mira hacia -x.
    expect(seats[0].dir.x).toBeCloseTo(-1);
    const [q, id] = figure(p, 'hombre', look('hombre', { pose: 'sentado' }), 290, 270);
    const f = q.furniture[id];
    expect(f.elevation).toBe(42);
    expect(f.rotation).toBe(90);
    // La espalda queda en la plaza de abajo (la más cercana), junto al respaldo: el sofá es algo más
    // hondo que el muslo y se sienta un poco más adelante, con las rodillas en el borde.
    const near = seats.reduce((a, b) => (Math.hypot(b.at.x - 290, b.at.y - 270) < Math.hypot(a.at.x - 290, a.at.y - 270) ? b : a));
    const ahead = (k: FigureKind, fig: Furniture) => {
      const { ux, uy } = furnitureAxes(fig.rotation);
      const m = figureModel(k, fig.figure!, fig.elevation);
      const back = { x: fig.x - ux.x * m.cx - uy.x * m.cy, y: fig.y - ux.y * m.cx - uy.y * m.cy };
      expect(back.y).toBeCloseTo(near.at.y, 0);
      return (back.x - near.at.x) * near.dir.x;
    };
    const man = ahead('hombre', f);
    expect(man).toBeGreaterThan(0);
    expect(man).toBeLessThan(10);
    // Un niño, con el muslo más corto, se sienta más adelante.
    const [r, kid] = figure(p, 'nino', look('nino', { pose: 'sentado' }), 290, 270);
    expect(ahead('nino', r.furniture[kid])).toBeGreaterThan(man + 10);
  });

  it('sentado en una silla del comedor, de cara a la mesa por los dos lados', () => {
    const [p, table] = put(emptyPlan(), 'comedor-4', 0, 0);
    const seats = seatsOf(p.furniture[table]);
    expect(seats).toHaveLength(4);
    const [q, id] = figure(p, 'nina', look('nina', { pose: 'sentado' }), 0, 70);
    expect(q.furniture[id].rotation).toBe(180);
    expect(q.furniture[id].elevation).toBe(45);
  });

  it('tumbado en la cama: en una almohada, con la cabeza en el cabecero y la cabeza levantada', () => {
    const [p, bed] = put(emptyPlan(), 'cama-150', 0, 0);
    expect(berthsOf(p.furniture[bed])).toHaveLength(2);
    const [q, id] = figure(p, 'mujer', look('mujer', { pose: 'tumbado' }), 30, 20);
    const f = q.furniture[id];
    expect(f.rotation).toBe(0);
    expect(f.elevation).toBeCloseTo(51.5, 1);
    expect(f.figure!.lift).toBeGreaterThan(5);
    // En la mitad derecha de la cama, y sin salirse por los pies.
    expect(f.x).toBeGreaterThan(0);
    expect(f.y + f.depth / 2).toBeLessThan(100);
  });

  it('tumbado en un sofá, a lo largo; y en el suelo si no hay dónde', () => {
    const [p] = put(emptyPlan(), 'sofa-3', 0, 0);
    const [q, id] = figure(p, 'hombre', look('hombre', { pose: 'tumbado' }), -40, 10);
    expect([90, 270]).toContain(q.furniture[id].rotation);
    expect(q.furniture[id].elevation).toBe(42);
    const [r, id2] = figure(emptyPlan(), 'hombre', look('hombre', { pose: 'tumbado' }), 500, 500, 30);
    expect(r.furniture[id2]).toMatchObject({ x: 500, y: 500, rotation: 30, elevation: 0 });
    expect(r.furniture[id2].figure!.lift).toBeUndefined();
  });

  it('las mascotas se suben al sofá o a la cama donde se sueltan, sin girarse', () => {
    const [p] = put(emptyPlan(), 'cama-90', 0, 0);
    const [q, cat] = figure(p, 'gato', look('gato', { pose: 'tumbado' }), 10, 40, 45);
    expect(q.furniture[cat]).toMatchObject({ x: 10, y: 40, rotation: 45, elevation: 51.5 });
    const [r, dog] = figure(p, 'perro', look('perro'), 300, 0);
    expect(r.furniture[dog].elevation).toBe(0);
    // Mayús: en el suelo.
    const free = snapFigure(p, { type: 'mascota-gato', rotation: 0, figure: look('gato') }, { x: 10, y: 40 }, { free: true });
    expect(free.elevation).toBe(0);
  });
});

describe('habitantes: guardar, avisos y 3D', () => {
  it('el aspecto se guarda con el plano y se limpia al leerlo', () => {
    const [p, id] = figure(emptyPlan(), 'nino', look('nino', { outfit: 'pijama', top: '#9cc3dc' }), 0, 0);
    const back = sanitizePlan(JSON.parse(JSON.stringify(p)));
    expect(back.furniture[id].figure).toEqual(p.furniture[id].figure);
    const raw = JSON.parse(JSON.stringify(p));
    raw.furniture[id].figure = { pose: 'volando', hair: 'rojo', outfit: 'disfraz', top: '#ABCDEF', lift: 99 };
    expect(sanitizePlan(raw).furniture[id].figure).toEqual({ ...FIGURE_DEFAULTS.nino, top: '#abcdef' });
    // Sin aspecto (un fichero a mano), el del catálogo; los muebles no llevan.
    delete raw.furniture[id].figure;
    expect(sanitizePlan(raw).furniture[id].figure).toEqual(FIGURE_DEFAULTS.nino);
    const [s, sofa] = put(emptyPlan(), 'sofa-2', 0, 0);
    expect(sanitizePlan(s).furniture[sofa].figure).toBeUndefined();
    expect(sanitizeLook({ pose: 'tumbado', lift: 8 }, 'hombre').lift).toBe(8);
  });

  it('en «mis muebles» se guarda con su aspecto', () => {
    const [p, id] = figure(emptyPlan(), 'gato', look('gato', { hair: '#d07f36' }), 0, 0);
    const [m] = sanitizeMyFurniture([{ id: 'x', ...templateOf(p.furniture[id]) }]);
    expect(m.figure!.hair).toBe('#d07f36');
  });

  it('no avisan de que tapan una puerta, se meten en un muro o en un mueble', () => {
    const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });
    const w = addWall(emptyPlan(), free(0, 0), free(400, 0), { thickness: 10, height: 260, kind: 'tabique' });
    const [withDoor] = addOpening(w.plan, { wallId: Object.keys(w.plan.walls)[0], kind: 'abatible', offset: 200, width: 80 });
    // A los dos lados de la puerta (barra por uno de ellos) y en medio del muro.
    let p = withDoor;
    for (const [x, y] of [[200, 30], [200, -30], [100, 0]]) [p] = figure(p, 'hombre', look('hombre'), x, y);
    [p] = figure(p, 'perro', look('perro'), 200, 0);
    expect(runChecks(p, DEFAULT_RULES).filter((i) => i.kind.startsWith('mueble'))).toHaveLength(0);
    let r = withDoor;
    for (const [x, y] of [[200, 30], [200, -30]]) [r] = put(r, 'silla', x, y);
    expect(runChecks(r, DEFAULT_RULES).filter((i) => i.kind === 'mueble-puerta').length).toBeGreaterThan(0);
  });

  it('en 3D: de pie hasta su estatura; sentado, de los pies en el suelo a la cabeza', () => {
    const [p] = figure(emptyPlan(), 'hombre', look('hombre'), 0, 0);
    const parts = buildModel(p, { cut: null }).furniture;
    const top = (ps: typeof parts) => Math.max(...ps.map((x) => (x.shape === 'box' ? x.box.z1 : x.z1)));
    const bottom = (ps: typeof parts) => Math.min(...ps.map((x) => (x.shape === 'box' ? x.box.z0 : x.z0)));
    expect(top(parts)).toBeCloseTo(179, 0);
    expect(bottom(parts)).toBeCloseTo(0, 1);
    // Colores siempre (también sin acabados), como los complementos.
    expect(parts.every((x) => x.color)).toBe(true);
    const [s] = put(emptyPlan(), 'sofa-3', 0, 0);
    const [q] = figure(s, 'hombre', look('hombre', { pose: 'sentado' }), 0, 0);
    const seated = buildModel(q, { cut: null }).furniture.filter((x) => x.color);
    expect(bottom(seated)).toBeCloseTo(0, 0);
    expect(top(seated)).toBeGreaterThan(120);
    expect(top(seated)).toBeLessThan(140);
  });
});

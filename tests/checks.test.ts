import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, doorClearance, narrowestWidth, roomType, runChecks, sanitizeRules } from '../src/model/checks';
import { addFurniture } from '../src/model/furniture';
import { addOpening, addWall, deleteItems, emptyPlan, nearestWall, upsertRoomTag, type Target, type WallProps } from '../src/model/plan';
import type { Plan } from '../src/model/types';

const EXT: WallProps = { thickness: 20, height: 250, kind: 'exterior' };
const TAB: WallProps = { thickness: 10, height: 250, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

/** Recinto de 600 × 400 por los ejes, con un tabique en x = 300: izquierda y derecha. */
function flat(): { plan: Plan; walls: string[]; tab: string } {
  let plan = emptyPlan();
  const walls: string[] = [];
  const pts = [free(0, 0), free(600, 0), free(600, 400), free(0, 400)];
  for (let i = 0; i < 4; i++) {
    const end = i === 3 ? { kind: 'node' as const, id: Object.values(plan.nodes).find((n) => n.x === 0 && n.y === 0)!.id } : pts[i + 1];
    const r = addWall(plan, pts[i], end, EXT);
    plan = r.plan;
    walls.push(...r.wallIds);
  }
  const r = addWall(plan, free(300, 0), free(300, 400), TAB);
  return { plan: r.plan, walls, tab: r.wallIds[0] };
}
/** Tramo de muro que pasa por un punto y distancia a lo largo desde su nudo a. */
function wallAtPoint(p: Plan, x: number, y: number): { wallId: string; offset: number } {
  const hit = nearestWall(p, { x, y }, 5)!;
  return { wallId: hit.wall.id, offset: hit.offset };
}
const kinds = (p: Plan, rules = DEFAULT_RULES) => runChecks(p, rules).map((i) => `${i.kind}:${i.level}`);

describe('comprobaciones', () => {
  it('el ancho libre más estrecho, también en un pasillo en L', () => {
    // L: brazo horizontal de 300 × 80 y brazo vertical de 90 de ancho hasta y = 300.
    const L = [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      { x: 300, y: 80 },
      { x: 90, y: 80 },
      { x: 90, y: 300 },
      { x: 0, y: 300 },
    ];
    expect(narrowestWidth(L)?.width).toBeCloseTo(80);
    expect(narrowestWidth([...L].reverse())?.width).toBeCloseTo(80);
    expect(narrowestWidth([{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }])?.width).toBeCloseTo(300);
  });

  it('estancias vivideras sin ventana o con poca luz, y pequeñas para su uso', () => {
    let { plan: p } = flat();
    [p] = upsertRoomTag(p, { x: 150, y: 200, name: 'Dormitorio', use: 'noche' });
    [p] = upsertRoomTag(p, { x: 450, y: 200, name: 'Salón', use: 'dia' });
    // Ventana de 120 × 125 (1,5 m²) en la fachada de arriba del salón: 13,8 % de 10,83 m².
    [p] = addOpening(p, { ...wallAtPoint(p, 450, 0), kind: 'ventana', width: 120 });
    const res = runChecks(p);
    expect(res.map((i) => i.key.split('-')[0] + ':' + i.title)).toEqual(['ventana:Dormitorio: sin ventana', 'superficie:Salón: pequeña']);
    // Con un mínimo de luz del 15 %, el salón tiene poca; con un salón de 10 m² ya no es pequeño.
    expect(kinds(p, { ...DEFAULT_RULES, lightPct: 15, livingMin: 10 })).toEqual(['ventana:aviso', 'luz:nota']);
  });

  it('no avisa de las chimeneas de doble cara metidas en un muro o en un paso', () => {
    let { plan: p, tab } = flat();
    const fire = (q: Plan) => runChecks(q, DEFAULT_RULES, () => 'Chimenea', (t) => t === 'chimenea-doble').filter((i) => i.kind.startsWith('mueble'));
    const plain = (q: Plan) => runChecks(q).filter((i) => i.kind.startsWith('mueble')).map((i) => i.kind);
    // Centrada en el tabique de x = 300.
    [p] = addFurniture(p, { type: 'chimenea-doble', x: 300, y: 100, width: 120, depth: 60, height: 260, rotation: 90 });
    expect(plain(p)).toEqual(['mueble-muro']);
    expect(fire(p)).toEqual([]);
    // En un paso abierto en el tabique.
    [p] = addOpening(p, { wallId: tab, kind: 'paso', offset: 300, width: 120 });
    [p] = addFurniture(p, { type: 'chimenea-doble', x: 300, y: 300, width: 120, depth: 60, height: 260, rotation: 90 });
    expect(plain(p)).toContain('mueble-puerta');
    expect(fire(p)).toEqual([]);
  });

  it('puertas estrechas, muebles en el barrido de la hoja y dentro de los muros', () => {
    let { plan: p, tab } = flat();
    let door: string;
    [p, door] = addOpening(p, { wallId: tab, kind: 'abatible', offset: 200, width: 60 });
    // La hoja abre hacia la izquierda (x < 300) con la bisagra en y = 170.
    const zones = doorClearance(p, p.openings[door]);
    expect(zones).toHaveLength(2);
    expect(kinds(p, { ...DEFAULT_RULES, furniture: true })).toEqual(['puerta:aviso']);
    let box: string;
    [p, box] = addFurniture(p, { type: 'caja', x: 265, y: 190, width: 40, depth: 40, height: 80 });
    expect(runChecks(p).map((i) => i.key)).toEqual([expect.stringMatching(/^puerta-/), `mueble-puerta-${door}-${box}`]);
    // Colgado por encima del dintel, no estorba.
    p = { ...p, furniture: { ...p.furniture, [box]: { ...p.furniture[box], elevation: 220 } } };
    expect(kinds(p)).toEqual(['puerta:aviso']);
    // Un armario que se mete en la fachada de abajo.
    [p] = addFurniture(p, { type: 'caja', x: 100, y: 385, width: 100, depth: 60, height: 200 });
    expect(kinds(p)).toEqual(['puerta:aviso', 'mueble-muro:nota']);
    // Contra la pared, sin meterse, no avisa.
    [p] = addFurniture(p, { type: 'caja', x: 450, y: 360, width: 100, depth: 60, height: 200 });
    expect(kinds(p)).toEqual(['puerta:aviso', 'mueble-muro:nota']);
    expect(kinds(p, { ...DEFAULT_RULES, furniture: false, doorMin: 60 })).toEqual([]);
  });

  it('pasillos estrechos por el nombre o el uso', () => {
    let { plan: p } = flat();
    // Izquierda: 285 de ancho libre. Con un mínimo de 290 avisa.
    [p] = upsertRoomTag(p, { x: 150, y: 200, name: 'Pasillo', use: 'paso' });
    const res = runChecks(p, { ...DEFAULT_RULES, corridorMin: 290 });
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ kind: 'pasillo', detail: expect.stringContaining('285 cm') });
  });

  it('las estancias se reconocen por el nombre y, sin él, por el uso', () => {
    const t = (name: string, use: 'dia' | 'noche' | 'agua' | 'paso' | null = null) => roomType({ name, use });
    expect([t('Cuarto de baño'), t('Baño suite'), t('Dormitorio suite'), t('Aseo'), t('Salón-cocina'), t('Cocina'), t('Vestidor', 'noche'), t('Hall')]).toEqual([
      'baño',
      'baño',
      'dormitorio',
      'auxiliar',
      'estar',
      'cocina',
      'auxiliar',
      'pasillo',
    ]);
    expect([t('', 'noche'), t('', 'paso'), t('', 'dia'), t('Despacho', 'dia')]).toEqual(['dormitorio', 'pasillo', null, null]);
  });

  it('una cocina abierta al salón (con una separación) comparte sus ventanas', () => {
    let { plan: p, tab } = flat();
    // El tabique pasa a ser una separación: salón a la izquierda, cocina a la derecha.
    p = { ...p, walls: { ...p.walls, [tab]: { ...p.walls[tab], kind: 'separacion', thickness: 0 } } };
    [p] = upsertRoomTag(p, { x: 150, y: 200, name: 'Salón', use: 'dia' });
    [p] = upsertRoomTag(p, { x: 450, y: 200, name: 'Cocina', use: 'dia' });
    // Balconera de 200 × 215 (4,3 m²) en el salón.
    [p] = addOpening(p, { ...wallAtPoint(p, 150, 0), kind: 'balconera', width: 200 });
    const res = runChecks(p, { ...DEFAULT_RULES, livingMin: 0, kitchenMin: 0 });
    expect(res).toEqual([]);
    // Sin la balconera, las dos sin ventana.
    const bare = runChecks(deleteItems(p, { openings: Object.keys(p.openings) }), { ...DEFAULT_RULES, livingMin: 0, kitchenMin: 0 });
    expect(bare.map((i) => i.title)).toEqual(['Salón: sin ventana', 'Cocina: sin ventana']);
  });

  it('las reglas guardadas se leen con los valores por defecto para lo que falte o no valga', () => {
    expect(sanitizeRules({ doorMin: 75, bathMin: -1, furniture: false, otra: 3 })).toEqual({ ...DEFAULT_RULES, doorMin: 75, furniture: false });
    expect(sanitizeRules('x')).toEqual(DEFAULT_RULES);
  });
});

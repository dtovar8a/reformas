import { describe, expect, it } from 'vitest';
import { CATALOG, catalogItem, planOrder, refit, restHeight, snapPlaced, type CatalogItem, type Part, type Placed } from '../src/furniture/catalog';
import { addFurniture, duplicateFurniture, furnitureAt, furnitureAxes, rotateFurniture, sanitizeMyFurniture, snapFurniture, templateOf, updateFurniture } from '../src/model/furniture';
import type { Furniture } from '../src/model/types';
import { addWall, deleteItems, emptyPlan, sanitizePlan, scalePlan, type Target, type WallProps } from '../src/model/plan';

/** Caja que ocupa una pieza de un mueble: [x0, x1, y0, y1, z0, z1]. */
const extent = (p: Part): number[] =>
  p.k === 'box'
    ? [p.x, p.x + p.w, p.y, p.y + p.d, p.z0, p.z0 + p.h]
    : p.k === 'disc'
      ? [p.cx - p.rx, p.cx + p.rx, p.y, p.y + p.d, p.z0, p.z0 + p.h]
      : p.k === 'rod'
        ? [p.x, p.x + p.w, p.cy - p.ry, p.cy + p.ry, p.z0, p.z0 + p.h]
        : [p.cx - p.rx, p.cx + p.rx, p.cy - p.ry, p.cy + p.ry, p.z0, p.z0 + p.h];

/** Cada mueble tal cual y con cada valor de sus opciones (la mampara del plato de ducha…). */
const looks = (i: CatalogItem): (Placed | undefined)[] => [undefined, ...(i.options ?? []).flatMap((o) => o.values.map((v) => ({ elevation: 0, options: { [o.key]: v.id } })))];

const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

/** Recinto de 400 × 300 a ejes; las caras interiores van de 5 a 395 y de 5 a 295. */
function room() {
  let p = emptyPlan();
  const pts = [free(0, 0), free(400, 0), free(400, 300), free(0, 300), free(0, 0)];
  for (let i = 0; i < 4; i++) p = addWall(p, pts[i], pts[i + 1], T).plan;
  return p;
}

const bed = { width: 150, depth: 200, rotation: 0 };

describe('snapFurniture', () => {
  it('pega la trasera a la pared y deja el frente mirando hacia dentro', () => {
    const s = snapFurniture(room(), { ...bed, x: 200, y: 110 }, { tol: 20 });
    expect(s).toMatchObject({ x: 200, y: 105, rotation: 0 });
    expect(s.wall).not.toBeNull();
  });

  it('en la pared de enfrente lo gira 180°', () => {
    const s = snapFurniture(room(), { ...bed, x: 200, y: 300 - 108 }, { tol: 20, backToWall: true });
    expect(s).toMatchObject({ x: 200, y: 195, rotation: 180 });
  });

  it('lo encaja en la esquina', () => {
    const s = snapFurniture(room(), { ...bed, x: 84, y: 108 }, { tol: 20 });
    expect(s).toMatchObject({ x: 80, y: 105, rotation: 0 });
  });

  it('centra en el muro las chimeneas de doble cara, también en las separaciones', () => {
    // Tabique suelto en x = 200, de y = 50 a 250.
    let p = addWall(room(), free(200, 50), free(200, 250), T).plan;
    const fire = { width: 120, depth: 60, rotation: 0 };
    const right = snapFurniture(p, { ...fire, x: 215, y: 150 }, { tol: 20, backToWall: true, center: true });
    const left = snapFurniture(p, { ...fire, x: 185, y: 150 }, { tol: 20, backToWall: true, center: true });
    expect(right).toMatchObject({ x: 200, y: 150 });
    expect(left).toMatchObject({ x: 200, y: 150 });
    // A lo largo del muro, de cara al lado del cursor.
    expect(right.rotation % 180).toBe(90);
    expect(Math.abs(right.rotation - left.rotation)).toBe(180);
    // Arrastrándolo de costado, se queda a lo largo del muro.
    expect(snapFurniture(p, { ...fire, x: 215, y: 150, rotation: 0 }, { tol: 20, center: true }).rotation % 180).toBe(90);
    // En una separación (sin grosor) también se centra; un mueble normal no se pega a ella.
    const sep = Object.values(p.walls).find((w) => w.thickness === 10 && p.nodes[w.a].x === 200 && p.nodes[w.b].x === 200)!;
    p = { ...p, walls: { ...p.walls, [sep.id]: { ...sep, kind: 'separacion', thickness: 0 } } };
    expect(snapFurniture(p, { ...fire, x: 215, y: 150 }, { tol: 20, backToWall: true, center: true })).toMatchObject({ x: 200, y: 150, wall: sep.id });
    expect(snapFurniture(p, { ...fire, x: 215, y: 150 }, { tol: 20, backToWall: true }).wall).toBeNull();
  });

  it('dice a qué lado queda la esquina, para reflejar los muebles de rincón', () => {
    const corner = { width: 90, depth: 90, rotation: 0 };
    // Pared de arriba (y = 5): esquina izquierda en x = 5, derecha en x = 395.
    expect(snapFurniture(room(), { ...corner, x: 52, y: 52 }, { tol: 20, backToWall: true })).toMatchObject({ x: 50, y: 50, rotation: 0, corner: 'left' });
    expect(snapFurniture(room(), { ...corner, x: 348, y: 52 }, { tol: 20, backToWall: true })).toMatchObject({ x: 350, y: 50, rotation: 0, corner: 'right' });
    // Pared de abajo, girado 180°: su derecha mira hacia x pequeñas.
    expect(snapFurniture(room(), { ...corner, x: 52, y: 248 }, { tol: 20, backToWall: true })).toMatchObject({ x: 50, y: 250, rotation: 180, corner: 'right' });
    // En medio de la pared no hay esquina.
    expect(snapFurniture(room(), { ...corner, x: 200, y: 52 }, { tol: 20, backToWall: true }).corner).toBeUndefined();
    // Los muebles de esquina de cocina son de rincón y dibujan una L: brazos de 60 (el bajo) y 35 cm
    // (el alto), con frentes y tiradores, y nada en el hueco de la L.
    for (const [id, t] of [['esquina-baja', 60], ['esquina-alta', 35]] as const) {
      const item = catalogItem(id);
      expect(item.id).toBe(id);
      expect(item.corner).toBe(true);
      expect(item.plan(item.w, item.d)[0].k).toBe('poly');
      const parts = item.body(item.w, item.d, item.h);
      expect(parts.length).toBeGreaterThan(4);
      for (const p of parts) {
        const [x0, , y0] = extent(p);
        expect(x0 >= t && y0 >= t, `${id}: ${JSON.stringify(p)}`).toBe(false);
      }
    }
  });

  it('respeta el costado contra la pared si ya estaba girado así', () => {
    const s = snapFurniture(room(), { ...bed, rotation: 92, x: 200, y: 82 }, { tol: 20 });
    expect(s).toMatchObject({ y: 80, rotation: 90 });
  });

  it('pone un mueble junto a otro contra la misma pared', () => {
    const [p] = addFurniture(room(), { type: 'mueble-bajo', x: 35, y: 35, width: 60, depth: 60, height: 90 });
    const s = snapFurniture(p, { x: 97, y: 38, width: 60, depth: 60, rotation: 0 }, { tol: 20 });
    expect(s).toMatchObject({ x: 95, y: 35 });
  });

  it('lejos de las paredes no hace nada', () => {
    const s = snapFurniture(room(), { ...bed, x: 200.4, y: 150 }, { tol: 20 });
    expect(s).toEqual({ x: 200, y: 150, rotation: 0, wall: null });
  });
});

describe('operaciones con muebles', () => {
  it('acierta con el ratón en un mueble girado', () => {
    const [p] = addFurniture(emptyPlan(), { type: 'caja', x: 200, y: 150, width: 100, depth: 50, height: 80, rotation: 90 });
    expect(furnitureAt(p, { x: 200, y: 190 })).not.toBeNull();
    expect(furnitureAt(p, { x: 240, y: 150 })).toBeNull();
  });

  it('elige el más pequeño si hay varios uno sobre otro', () => {
    let [p] = addFurniture(emptyPlan(), { type: 'alfombra', x: 0, y: 0, width: 200, depth: 140, height: 1 });
    let small: string;
    [p, small] = addFurniture(p, { type: 'mesa-centro', x: 0, y: 0, width: 110, depth: 60, height: 40 });
    expect(furnitureAt(p, { x: 0, y: 0 })?.id).toBe(small);
  });

  it('gira, cambia medidas, duplica y borra', () => {
    let [p, id] = addFurniture(emptyPlan(), { type: 'sofa-3', x: 0, y: 0, width: 210, depth: 90, height: 80 });
    p = rotateFurniture(p, [id], -90);
    expect(p.furniture[id].rotation).toBe(270);
    p = updateFurniture(p, [id], { width: 230 });
    expect(p.furniture[id].width).toBe(230);
    let copies: string[];
    [p, copies] = duplicateFurniture(p, [id], { x: 20, y: 20 });
    expect(p.furniture[copies[0]]).toMatchObject({ x: 20, y: 20, width: 230, rotation: 270 });
    p = deleteItems(p, { furniture: [id] });
    expect(Object.keys(p.furniture)).toEqual(copies);
  });

  it('al fijar la escala se mueven pero no cambian de tamaño', () => {
    const [p, id] = addFurniture(emptyPlan(), { type: 'cama-150', x: 100, y: 100, width: 150, depth: 200, height: 105 });
    const q = scalePlan(p, { x: 0, y: 0 }, 2);
    expect(q.furniture[id]).toMatchObject({ x: 200, y: 200, width: 150, depth: 200 });
  });

  it('se guardan y se leen con el plano; un plano antiguo sin muebles se abre bien', () => {
    const [p, id] = addFurniture(emptyPlan(), { type: 'silla', x: 1, y: 2, width: 45, depth: 50, height: 85, mirror: true });
    const back = sanitizePlan(JSON.parse(JSON.stringify(p)));
    expect(back.furniture[id]).toEqual(p.furniture[id]);
    const old = sanitizePlan({ nodes: {}, walls: {}, openings: {}, rooms: {} });
    expect(old.furniture).toEqual({});
  });
});

describe('catálogo', () => {
  it('cada mueble tiene símbolo y volumen con números válidos', () => {
    const ids = new Set<string>();
    for (const item of CATALOG) {
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      const prims = item.plan(item.w, item.d);
      const parts = item.body(item.w, item.d, item.h);
      expect(prims.length).toBeGreaterThan(0);
      expect(parts.length).toBeGreaterThan(0);
      const nums = [...prims, ...parts].flatMap((x) => Object.values(x).filter((v) => typeof v === 'number'));
      expect(nums.every(Number.isFinite)).toBe(true);
    }
  });

  // Los complementos van de color; los habitantes, también, y con sus propias medidas, que no se
  // estiran (y sentados, las piernas bajan de su base hasta el suelo): ver figures.test.ts.
  const furnitureOnly = CATALOG.filter((i) => !['plantas', 'deco', 'espejos', 'luz', 'habitantes'].includes(i.cat));

  it('las piezas de los muebles no se salen de su planta ni bajan del suelo, con cualquier medida', () => {
    for (const i of furnitureOnly) {
      for (const [w, d, h] of [[i.w, i.d, i.h], [i.w * 1.4, i.d * 0.8, i.h * 1.1], [i.w * 0.7, i.d * 1.2, i.h * 0.8]]) {
        for (const p of looks(i).flatMap((f) => i.body(w, d, h, f))) {
          const [x0, x1, y0, y1, z0, z1] = extent(p);
          const where = `${i.id} (${w} × ${d} × ${h}): ${JSON.stringify(p)}`;
          expect(x0, where).toBeGreaterThanOrEqual(-0.01);
          expect(x1, where).toBeLessThanOrEqual(w + 0.01);
          expect(y0, where).toBeGreaterThanOrEqual(-0.01);
          expect(y1, where).toBeLessThanOrEqual(d + 0.01);
          expect(z0, where).toBeGreaterThanOrEqual(-0.01);
          expect(z1, where).toBeGreaterThan(z0);
        }
      }
    }
  });

  it('los muebles llevan acabados de verdad: tela, madera, lacados, piedra, metal y cerámica', () => {
    const body = (id: string) => catalogItem(id).body(catalogItem(id).w, catalogItem(id).d, catalogItem(id).h);
    const fins = (id: string) => new Set(body(id).map((p) => p.fin));
    // Todas las piezas tienen el suyo, menos el vidrio (mamparas, hogares).
    for (const i of furnitureOnly) for (const p of i.body(i.w, i.d, i.h)) if (p.m !== 'glass') expect(p.fin, `${i.id}: ${JSON.stringify(p)}`).toBeDefined();
    expect(fins('sofa-3')).toEqual(new Set(['walnut', 'fabric', 'cushion']));
    // Cojines y colchones, con las aristas redondeadas: tres de asiento y tres de respaldo entre los brazos.
    expect(body('sofa-3').filter((p) => p.k === 'box' && p.fin === 'fabric' && (p.r ?? 0) >= 5 && p.x >= 18 && p.x + p.w <= 192)).toHaveLength(6);
    expect(body('cama-150').some((p) => p.k === 'box' && p.fin === 'mattress' && (p.r ?? 0) > 0)).toBe(true);
    expect(body('cama-150').filter((p) => p.fin === 'linen' && p.k === 'box' && p.h > 10)).toHaveLength(2);
    expect(fins('mesa-comedor')).toEqual(new Set(['oak']));
    expect([...fins('mueble-bajo')]).toEqual(expect.arrayContaining(['lacquerGrey', 'stone', 'plinth', 'blackMetal']));
    expect(fins('fregadero').has('chrome') && fins('fregadero').has('steel')).toBe(true);
    expect(fins('frigorifico').has('steel')).toBe(true);
    expect(fins('inodoro').has('ceramic') && fins('lavabo').has('chrome')).toBe(true);
    // Una estantería con libros de colores; las chimeneas, con brasas y llamas.
    expect(body('estanteria').filter((p) => String(p.fin).startsWith('book')).length).toBeGreaterThan(20);
    for (const id of ['chimenea-obra', 'chimenea-empotrada', 'chimenea-doble', 'bioetanol-doble', 'estufa-lena', 'chimenea-suspendida']) {
      expect(fins(id).has('ember'), id).toBe(true);
      expect(body(id).some((p) => p.k === 'ball' && p.m === 'light'), id).toBe(true);
    }
  });

  it('las mesas con sillas llevan sillas de verdad a los dos lados, de cara a la mesa', () => {
    const parts = catalogItem('comedor-4').body(150, 170, 75);
    const backs = parts.filter((p) => p.k === 'box' && p.fin === 'oak' && p.z0 > 55 && p.d < 3 && p.h > 15);
    expect(backs).toHaveLength(4);
    // Los respaldos, por fuera: dos pegados al borde de arriba y dos al de abajo.
    expect(backs.filter((p) => p.k === 'box' && p.y < 5)).toHaveLength(2);
    expect(backs.filter((p) => p.k === 'box' && p.y > 165)).toHaveLength(2);
  });

  it('trae muebles de despensa en la cocina', () => {
    const pantry = CATALOG.filter((i) => /despensa/i.test(i.name));
    expect(pantry.map((i) => i.id)).toEqual(['columna-despensa', 'despensa-extraible', 'estanteria-despensa', 'esquina-despensa']);
    expect(pantry.every((i) => i.cat === 'cocina')).toBe(true);
    // La columna lleva una puerta abajo y otra arriba, cada una con su tirador; desde 80 cm, de dos hojas.
    const col = catalogItem('columna-despensa');
    const handles = (w: number) => col.body(w, 60, 220).filter((p) => p.k === 'box' && p.fin === 'blackMetal');
    expect(handles(60)).toHaveLength(2);
    expect(handles(90)).toHaveLength(4);
    // La estantería en esquina es de rincón: baldas en L, con botes y cajas, que no se salen de los
    // brazos de 40 cm.
    const ell = catalogItem('esquina-despensa');
    expect(ell.corner).toBe(true);
    const parts = ell.body(120, 120, 200);
    expect(parts.length).toBeGreaterThan(10);
    expect(parts.some((p) => p.k === 'cyl' && p.fin === 'ceramic')).toBe(true);
    for (const p of parts) {
      const [x0, x1, y0, y1, z0, z1] = extent(p);
      expect(x0).toBeGreaterThanOrEqual(0);
      expect(y0).toBeGreaterThanOrEqual(0);
      expect(x1).toBeLessThanOrEqual(120);
      expect(y1).toBeLessThanOrEqual(120);
      // Nada en el hueco de la L (x e y más allá de 40 a la vez).
      expect(x1 > 40 && y1 > 40, JSON.stringify(p)).toBe(false);
      expect(z0).toBeGreaterThanOrEqual(0);
      expect(z1).toBeLessThanOrEqual(200);
    }
  });

  it('trae chimeneas en el salón, dos de ellas de doble cara', () => {
    const fires = CATALOG.filter((i) => /chimenea|estufa/i.test(i.name));
    expect(fires.map((i) => i.id)).toEqual(['chimenea-obra', 'chimenea-empotrada', 'chimenea-doble', 'bioetanol-doble', 'estufa-lena', 'chimenea-suspendida']);
    expect(fires.every((i) => i.cat === 'salon')).toBe(true);
    expect(fires.filter((i) => i.through).map((i) => i.id)).toEqual(['chimenea-doble', 'bioetanol-doble']);
    // Las de doble cara tienen el hogar de cristal de cara a cara, y ninguna pasa del alto.
    for (const i of fires) {
      const parts = i.body(i.w, i.d, i.h);
      for (const p of parts) expect(p.z0 + p.h).toBeLessThanOrEqual(i.h + 1e-9);
      if (i.through) expect(parts.some((p) => p.k === 'box' && p.m === 'glass' && p.y === 0 && p.d === i.d)).toBe(true);
    }
  });

  it('trae una televisión de pared, sin mueble, colgada y con tamaños por pulgadas', () => {
    const tv = catalogItem('television');
    expect(tv.id).toBe('television');
    expect(tv.cat).toBe('salon');
    expect(tv.also).toContain('dormitorio');
    // Fina, colgada con el centro a unos 110 cm, y con las medidas de las teles de verdad (16:9 con el marco).
    expect(tv.d).toBeLessThanOrEqual(8);
    expect(tv.z0! + tv.h / 2).toBeGreaterThanOrEqual(100);
    expect(tv.z0! + tv.h / 2).toBeLessThanOrEqual(115);
    for (const z of tv.sizes!) {
      expect(z.w / z.h).toBeGreaterThan(1.68);
      expect(z.w / z.h).toBeLessThan(1.8);
      expect(tv.info!(z.w, tv.d, z.h)).toContain(`unas ${z.label}`);
    }
    expect(tv.info!(123, 6, 70)).toMatch(/55″/);
    // En el plano, una barra oscura; en 3D, la pantalla delante (oscura también sin acabados).
    expect(tv.plan(tv.w, tv.d)).toEqual([expect.objectContaining({ k: 'rect', fill: 'dark' })]);
    const front = tv.body(tv.w, tv.d, tv.h).filter((p) => p.k === 'box' && p.y + p.d === tv.d);
    expect(front).toHaveLength(1);
    expect(front[0]).toMatchObject({ m: 'dark', fin: 'blackGlass' });
  });

  it('trae estanterías de cocina, vacías y con menaje', () => {
    const pairs = [
      ['balda-cocina', 'balda-cocina-menaje'],
      ['estanteria-cocina-pared', 'estanteria-cocina-pared-menaje'],
      ['estanteria-cocina', 'estanteria-cocina-menaje'],
    ];
    const body = (id: string, k = 1) => {
      const i = catalogItem(id);
      return i.body(i.w * k, i.d, i.h * k);
    };
    expect(CATALOG.filter((i) => /^(Balda|Estantería) de cocina/.test(i.name)).map((i) => i.id)).toEqual(pairs.flat());
    for (const [plain, full] of pairs) {
      const a = catalogItem(plain);
      const b = catalogItem(full);
      expect(a.cat).toBe('cocina');
      expect(b.cat).toBe('cocina');
      expect(b.name).toBe(`${a.name} con menaje`);
      // La misma estantería: la vacía, solo madera y metal negro; la otra, lo mismo y el menaje encima.
      expect(new Set(body(plain).map((p) => p.fin))).toEqual(new Set(plain === 'balda-cocina' ? ['oak'] : ['oak', 'blackMetal']));
      expect(body(full)).toEqual(expect.arrayContaining(body(plain).filter((p) => plain !== 'balda-cocina' || p.fin !== 'oak')));
      for (const k of [1, 1.5, 0.8]) {
        const ware = body(full, k).filter((p) => p.fin !== 'oak' && p.fin !== 'blackMetal');
        expect(ware.length, `${full} × ${k}`).toBeGreaterThan(8);
        // Nada se sale del alto.
        for (const p of ware) expect(p.z0 + p.h, `${full} × ${k}: ${JSON.stringify(p)}`).toBeLessThanOrEqual(b.h * k + 0.01);
      }
    }
    // Las colgadas van a la altura de los muebles altos, encima de la encimera; la de pie, en el suelo.
    for (const id of pairs.slice(0, 2).flat()) expect(catalogItem(id).z0, id).toBe(150);
    expect(catalogItem('estanteria-cocina').z0).toBeUndefined();
    // Menaje de verdad: platos y cuencos de cerámica, tarros y vasos de cristal, ollas, tazas de colores,
    // una tabla de cortar y hierbas en una maceta de barro, repartidos por todas las baldas.
    const all = [...body('balda-cocina-menaje'), ...body('estanteria-cocina-pared-menaje'), ...body('estanteria-cocina-menaje')];
    const fins = new Set<string>(all.map((p) => p.fin ?? p.m));
    for (const f of ['ceramic', 'glass', 'walnut', 'terracotta', 'herb']) expect(fins.has(f), f).toBe(true);
    expect(fins.has('steel') || fins.has('copper')).toBe(true);
    expect(['pasta', 'rice', 'lentils'].some((f) => fins.has(f))).toBe(true);
    const shelves = body('estanteria-cocina').filter((p) => p.k === 'box' && p.fin === 'oak').map((p) => p.z0);
    expect(shelves).toHaveLength(5);
    const onShelf = (z: number) => body('estanteria-cocina-menaje').some((p) => p.fin !== 'oak' && p.fin !== 'blackMetal' && Math.abs(p.z0 - (z + 2.5)) < 0.01);
    expect(shelves.slice(0, -1).every(onShelf)).toBe(true);
    // Lo que se suelta en una balda con menaje se posa en la balda, no encima del menaje.
    expect(catalogItem('balda-cocina-menaje').surface?.(34)).toBe(4);
    expect(catalogItem('balda-cocina').surface).toBeUndefined();
  });

  it('el plato de ducha lleva la mampara que se elija, con perfiles cromados, negros o dorados', () => {
    const shower = catalogItem('ducha');
    expect(shower.options?.map((o) => o.key)).toEqual(['mampara', 'perfil']);
    const kinds = shower.options![0].values.map((v) => v.id);
    expect(kinds).toEqual(['fija', 'corredera', 'abatible', 'esquina', 'cortina', 'sin']);
    expect(shower.options![1].values.map((v) => v.id)).toEqual(['cromo', 'negro', 'dorado']);
    const body = (options?: Record<string, string>) => shower.body(120, 80, 200, { elevation: 0, options });
    const panes = (options?: Record<string, string>) => body(options).filter((p) => p.m === 'glass').length;
    // De serie, el panel fijo de siempre; las correderas y la abatible llevan dos cristales, la de esquina tres.
    expect([undefined, ...kinds.slice(1)].map((k) => panes(k ? { mampara: k } : undefined))).toEqual([1, 2, 2, 3, 0, 0]);
    expect(body({ mampara: 'cortina' }).filter((p) => p.color).length).toBeGreaterThan(3);
    // Sin mampara: el plato, el sumidero y la columna de ducha.
    expect(body({ mampara: 'sin' })).toHaveLength(6);
    // Todo cabe en el plato y en su alto.
    for (const k of kinds) for (const p of body({ mampara: k })) expect(extent(p)[5], k).toBeLessThanOrEqual(200);
    // Un valor que no conoce es el de serie.
    expect(body({ mampara: 'de-otra-version' })).toEqual(body());
    // Los perfiles cambian de color; la grifería sigue cromada.
    const fins = (options: Record<string, string>) => new Set(body(options).map((p) => p.fin));
    expect(fins({ perfil: 'negro' }).has('blackMetal')).toBe(true);
    expect(fins({ mampara: 'corredera', perfil: 'dorado' }).has('brass')).toBe(true);
    expect(fins({ perfil: 'negro' }).has('chrome')).toBe(true);
    expect(fins({ mampara: 'abatible' }).has('blackMetal')).toBe(false);
    // En el plano, cada mampara se dibuja distinta.
    const plans = kinds.map((k) => JSON.stringify(shower.plan(120, 80, { elevation: 0, options: { mampara: k } })));
    expect(new Set(plans).size).toBe(kinds.length);
    // Se guarda con el plano y en «mis muebles»; lo que no es un texto se descarta.
    const [p, id] = addFurniture(emptyPlan(), { type: 'ducha', x: 0, y: 0, width: 120, depth: 80, height: 200, options: { mampara: 'corredera', perfil: 'negro' } });
    expect(sanitizePlan(JSON.parse(JSON.stringify(p))).furniture[id].options).toEqual({ mampara: 'corredera', perfil: 'negro' });
    const bad = { ...p, furniture: { [id]: { ...p.furniture[id], options: { mampara: 3, perfil: '' } } } };
    expect(sanitizePlan(JSON.parse(JSON.stringify(bad))).furniture[id].options).toBeUndefined();
    expect(sanitizeMyFurniture([{ id: 'mia', ...templateOf(p.furniture[id]) }])[0].options).toEqual({ mampara: 'corredera', perfil: 'negro' });
  });

  it('trae un calentador de agua, vertical u horizontal, de 80 a 150 litros, del tamaño de su capacidad', () => {
    const item = catalogItem('calentador');
    expect(item.id).toBe('calentador');
    expect(item.cat).toBe('bano');
    expect(item.also).toContain('cocina');
    expect(item.options?.map((o) => o.key)).toEqual(['colocacion', 'capacidad']);
    expect(item.options![0].values.map((v) => v.label)).toEqual(['Vertical', 'Horizontal']);
    expect(item.options![1].values.map((v) => v.label)).toEqual(['80 litros', '100 litros', '120 litros', '150 litros']);
    // De serie, vertical de 80 litros y colgado con lo de arriba a 2 m.
    expect(item.fit!()).toEqual({ w: item.w, d: item.d, h: item.h });
    expect(item.z0! + item.h).toBe(200);
    const look = (colocacion: string, capacidad: string): Placed => ({ elevation: 0, options: { colocacion, capacidad } });
    const fit = (colocacion: string, capacidad: string) => item.fit!(look(colocacion, capacidad));
    const caps = ['80', '100', '120', '150'];
    const vol = (z: { w: number; d: number; h: number }) => z.w * z.d * z.h;
    // Cuanta más capacidad, más grande: de pie crece en alto; tumbado, en ancho.
    for (let i = 1; i < caps.length; i++) {
      expect(fit('vertical', caps[i]).h).toBeGreaterThan(fit('vertical', caps[i - 1]).h);
      expect(fit('horizontal', caps[i]).w).toBeGreaterThan(fit('horizontal', caps[i - 1]).w);
      expect(vol(fit('vertical', caps[i]))).toBeGreaterThan(vol(fit('vertical', caps[i - 1])));
    }
    for (const c of caps) {
      const v = fit('vertical', c);
      const hz = fit('horizontal', c);
      // Tumbado es el mismo depósito: el alto de pie (sin las tomas) es su ancho, y el diámetro, su alto.
      expect([hz.w, hz.d, hz.h]).toEqual([v.h - 6, v.d, v.w + 6]);
      // El depósito, quitando unos 3,5 cm de aislante, cabe lo que dice, sin pasarse de un cuarto más.
      const litres = (Math.PI * (v.w / 2 - 3.5) ** 2 * (v.h - 6)) / 1000;
      expect(litres, c).toBeGreaterThanOrEqual(Number(c));
      expect(litres, c).toBeLessThanOrEqual(Number(c) * 1.25);
      expect(v.h, c).toBeLessThanOrEqual(125);
    }
    // De pie, un depósito redondo; tumbado, un cilindro a lo ancho con las dos tapas. Con las tomas roja y azul.
    const body = (colocacion: string, capacidad: string) => {
      const z = fit(colocacion, capacidad);
      return item.body(z.w, z.d, z.h, look(colocacion, capacidad));
    };
    expect(body('vertical', '100').some((p) => p.k === 'cyl' && p.fin === 'lacquer' && p.h > 60)).toBe(true);
    expect(body('vertical', '100').some((p) => p.k === 'rod')).toBe(false);
    const rods = body('horizontal', '100').filter((p) => p.k === 'rod');
    expect(rods).toHaveLength(1);
    expect(rods[0].k === 'rod' && rods[0].w).toBeGreaterThan(70);
    for (const o of ['vertical', 'horizontal']) {
      const fins = new Set(body(o, '80').map((p) => p.fin));
      for (const fin of ['lacquer', 'lacquerGrey', 'chrome', 'hotMark', 'coldMark', 'steelDark']) expect(fins.has(fin as Part['fin']), `${o}: ${fin}`).toBe(true);
    }
    // En el plano se distingue cómo va.
    const plan = (o: string) => JSON.stringify(item.plan(fit(o, '80').w, fit(o, '80').d, look(o, '80')));
    expect(plan('vertical')).not.toEqual(plan('horizontal'));
    // La nota del panel dice capacidad y depósito, y avisa si las medidas se cambiaron a mano.
    const z = fit('horizontal', '120');
    expect(item.info!(z.w, z.d, z.h, look('horizontal', '120'))).toBe('120 litros, horizontal: depósito de 50 cm de diámetro y 98 cm de largo.');
    expect(item.info!(z.w + 10, z.d, z.h, look('horizontal', '120'))).toContain('cambiadas a mano; las suyas son 98 × 55 × 56 cm');
    expect(item.info!(item.w, item.d, item.h)).toBe('80 litros, vertical: depósito de 45 cm de diámetro y 76 cm de alto.');
  });

  it('al cambiar la capacidad o la colocación de un calentador toma sus medidas, sin despegarse de la pared ni bajar de donde estaba', () => {
    const item = catalogItem('calentador');
    const back = (f: Furniture) => {
      const { uy } = furnitureAxes(f.rotation);
      return { x: f.x - (uy.x * f.depth) / 2, y: f.y - (uy.y * f.depth) / 2 };
    };
    // Contra la pared de arriba y contra la de la derecha, que lo gira.
    for (const at of [{ x: 200, y: 40 }, { x: 370, y: 150 }]) {
      const base = room();
      const s = snapPlaced(base, { type: 'calentador', ...at, rotation: 0, width: item.w, depth: item.d, height: item.h, elevation: item.z0! }, { tol: 30 });
      const [p, id] = addFurniture(base, { type: 'calentador', x: s.x, y: s.y, rotation: s.rotation, width: item.w, depth: item.d, height: item.h, elevation: s.elevation });
      const f = p.furniture[id];
      expect(f.elevation).toBe(118);
      let g = updateFurniture(p, [id], refit(f, { capacidad: '150' })).furniture[id];
      expect(g).toMatchObject({ width: 50, depth: 55, height: 124, elevation: 76, options: { capacidad: '150' } });
      expect(back(g).x).toBeCloseTo(back(f).x, 6);
      expect(back(g).y).toBeCloseTo(back(f).y, 6);
      g = updateFurniture(p, [id], refit(g, { colocacion: 'horizontal', capacidad: '150' })).furniture[id];
      expect(g).toMatchObject({ width: 118, depth: 55, height: 56, elevation: 144 });
      expect(back(g).x).toBeCloseTo(back(f).x, 6);
      expect(back(g).y).toBeCloseTo(back(f).y, 6);
      // Volver a lo de serie no guarda opciones y deja sus medidas de serie.
      g = updateFurniture(p, [id], refit(g, undefined)).furniture[id];
      expect(g).toMatchObject({ width: item.w, depth: item.d, height: item.h, elevation: 118 });
      expect(g.options).toBeUndefined();
    }
    // Encajado en un rincón, al crecer a lo ancho sigue en el rincón: a la izquierda y, reflejado, a la derecha.
    for (const [at, side] of [[{ x: 36, y: 32 }, 'left'], [{ x: 364, y: 32 }, 'right']] as const) {
      const base = room();
      const s = snapPlaced(base, { type: 'calentador', ...at, rotation: 0, width: item.w, depth: item.d, height: item.h, elevation: item.z0! }, { tol: 30 });
      expect(s.corner).toBe(side);
      const [p, id] = addFurniture(base, { type: 'calentador', x: s.x, y: s.y, rotation: s.rotation, width: item.w, depth: item.d, height: item.h, elevation: s.elevation });
      const g = updateFurniture(p, [id], refit(p.furniture[id], { colocacion: 'horizontal', capacidad: '150' }, p)).furniture[id];
      expect(side === 'left' ? g.x - g.width / 2 : g.x + g.width / 2).toBeCloseTo(side === 'left' ? 5 : 395, 6);
      expect(g.y - g.depth / 2).toBeCloseTo(5, 6);
      // Sin el plano, o lejos de los rincones, crece a los dos lados.
      expect(refit(p.furniture[id], { colocacion: 'horizontal' }).x).toBe(p.furniture[id].x);
    }
    // Lo que no fija medidas solo cambia de opciones.
    const [p, id] = addFurniture(emptyPlan(), { type: 'ducha', x: 0, y: 0, width: 120, depth: 80, height: 200 });
    expect(refit(p.furniture[id], { mampara: 'cortina' })).toEqual({ options: { mampara: 'cortina' } });
    // Se guarda con el plano lo elegido.
    const [q, hid] = addFurniture(emptyPlan(), { type: 'calentador', x: 0, y: 0, width: 118, depth: 55, height: 56, options: { colocacion: 'horizontal', capacidad: '150' } });
    expect(sanitizePlan(JSON.parse(JSON.stringify(q))).furniture[hid].options).toEqual({ colocacion: 'horizontal', capacidad: '150' });
  });

  it('trae lavabo de doble seno en el baño', () => {
    const item = catalogItem('lavabo-doble');
    expect(item.id).toBe('lavabo-doble');
    expect(item.cat).toBe('bano');
    expect(item.plan(item.w, item.d).filter((p) => p.k === 'ellipse' && p.rx > 5)).toHaveLength(2);
    expect(item.body(item.w, item.d, item.h).filter((p) => p.k === 'cyl')).toHaveLength(2);
  });

  it('dibuja primero lo más bajo: el asiento de la silla queda bajo el tablero de la mesa', () => {
    const at = (type: string, elevation = 0) => {
      const i = catalogItem(type);
      return { type, width: i.w, depth: i.d, height: i.h, elevation };
    };
    const list = [at('mueble-alto', 150), at('silla'), at('isla'), at('mesa-comedor'), at('taburete'), at('alfombra'), at('silla-oficina'), at('escritorio'), at('archivador')];
    expect(planOrder(list).map((f) => f.type)).toEqual(['alfombra', 'silla', 'silla-oficina', 'taburete', 'archivador', 'mesa-comedor', 'escritorio', 'isla', 'mueble-alto']);
    // (La mesa y el escritorio miden lo mismo de alto: el más grande, debajo.)
    // La silla es más alta que la mesa por el respaldo, pero lo que se mete debajo es el asiento.
    expect(catalogItem('silla').h).toBeGreaterThan(catalogItem('mesa-comedor').h);
    // Una silla baja (40 cm) no pasa de su alto.
    expect(planOrder([{ ...at('mesa-centro'), height: 43 }, { ...at('silla'), height: 40 }]).map((f) => f.type)).toEqual(['silla', 'mesa-centro']);
  });

  it('un tipo desconocido se dibuja como mueble a medida', () => {
    expect(catalogItem('no-existe').id).toBe('caja');
  });
});

describe('complementos', () => {
  const decor = CATALOG.filter((i) => i.cat === 'plantas' || i.cat === 'deco' || i.cat === 'espejos' || i.cat === 'luz');
  const ids = (cat: string) => CATALOG.filter((i) => i.cat === cat).map((i) => i.id);

  it('hay plantas, cuadros de varios tamaños, espejos, relojes, lámparas y objetos', () => {
    expect(ids('plantas')).toEqual(['planta-grande', 'olivo', 'cactus', 'sansevieria', 'kentia', 'bambu', 'jardinera-flores', 'planta-colgante', 'maceta-pequena']);
    expect(ids('luz')).toEqual([
      'lampara-pie',
      'lampara-arco',
      'lampara-mesa',
      'lampara-techo',
      'lampara-techo-plafon',
      'lampara-techo-globo',
      'lampara-techo-ratan',
      'lampara-techo-triple',
      'lampara-techo-arana',
      'lampara-techo-carril',
      'lampara-techo-ventilador',
      'ojo-buey',
      'ojo-buey-cuadrado',
      'ojo-buey-orientable',
      'ojo-buey-cardan',
      'foco-superficie',
      'aplique-pared',
      'aplique-brazo',
      'lampara-pie-tripode',
      'flexo',
    ]);
    expect(ids('deco')).toEqual(expect.arrayContaining(['cuadro-pequeno', 'cuadro-mediano', 'cuadro-grande', 'triptico', 'galeria', 'reloj-pared', 'reloj-grande', 'reloj-pie', 'cortinas', 'acuario']));
    const area = (id: string) => catalogItem(id).w * catalogItem(id).h;
    expect(area('cuadro-pequeno')).toBeLessThan(area('cuadro-mediano'));
    expect(area('cuadro-mediano')).toBeLessThan(area('cuadro-grande'));
  });

  it('cada pieza cabe en las medidas del complemento (lo pintado de un cuadro asoma 1 cm como mucho)', () => {
    for (const i of decor) {
      for (const [w, d, h] of [[i.w, i.d, i.h], [i.w * 1.5, i.d * 1.3, i.h * 0.8]]) {
        for (const p of i.body(w, d, h)) {
          const [x0, x1, y0, y1, z0, z1] = extent(p);
          const where = `${i.id} (${w} × ${d} × ${h}): ${JSON.stringify(p)}`;
          expect(x0, where).toBeGreaterThanOrEqual(-0.01);
          expect(x1, where).toBeLessThanOrEqual(w + 0.01);
          expect(y0, where).toBeGreaterThanOrEqual(-0.01);
          expect(y1, where).toBeLessThanOrEqual(d + 1);
          expect(z0, where).toBeGreaterThanOrEqual(-0.01);
          expect(z1, where).toBeLessThanOrEqual(h + 0.01);
        }
      }
    }
  });

  it('van de color: hojas verdes, pantallas encendidas, espejos; las plantas, en verde también en el plano', () => {
    const colors = (id: string) => catalogItem(id).body(catalogItem(id).w, catalogItem(id).d, catalogItem(id).h).map((p) => p.color);
    for (const id of ids('plantas')) expect(colors(id).some((c) => c && /^#[3-9a][0-9a-f][89a-f]/.test(c) && parseInt(c.slice(3, 5), 16) > parseInt(c.slice(1, 3), 16))).toBe(true);
    for (const id of ['lampara-pie', 'lampara-arco', 'lampara-mesa', 'lampara-techo']) expect(catalogItem(id).body(40, 40, 160).some((p) => p.m === 'light')).toBe(true);
    for (const id of ['planta-grande', 'olivo', 'kentia', 'maceta-pequena']) expect(catalogItem(id).plan(60, 60).some((p) => 'fill' in p && p.fill === 'plant')).toBe(true);
    // Los cuadros, colgados de la pared: poco hondos y a una altura.
    for (const id of ['cuadro-pequeno', 'cuadro-mediano', 'cuadro-grande', 'triptico', 'galeria', 'reloj-pared', 'espejo-redondo']) {
      expect(catalogItem(id).d).toBeLessThanOrEqual(5);
      expect(catalogItem(id).z0).toBeGreaterThanOrEqual(100);
    }
  });

  it('espejos cuadrados, redondos y de otros formatos, para el recibidor y el baño (los de baño salen también en Baño)', () => {
    const mirrors = ids('espejos');
    expect(mirrors).toEqual([
      'espejo-redondo',
      'espejo-sol',
      'espejo-arco',
      'espejo-ventana',
      'espejo-cuadrado',
      'espejo-clasico',
      'espejos-trio',
      'espejo-cuerpo',
      'espejo-pie',
      'espejo-bano-led',
      'espejo-bano-redondo-led',
      'espejo-bano-cuadrado',
      'espejo-bano-ovalado',
      'espejo-bano-capsula',
      'espejo-bano-doble',
      'espejo-bano-armario',
      'espejo-bano-aplique',
    ]);
    const body = (id: string) => catalogItem(id).body(catalogItem(id).w, catalogItem(id).d, catalogItem(id).h);
    for (const id of mirrors) expect(body(id).some((p) => p.m === 'mirror'), id).toBe(true);
    // Los redondos y ovalados, con la luna en un disco plano de cara al frente; los cuadrados, en una caja.
    const discs = (id: string) => body(id).flatMap((p) => (p.k === 'disc' && p.m === 'mirror' ? [p] : []));
    for (const id of ['espejo-redondo', 'espejo-sol', 'espejo-arco', 'espejo-clasico', 'espejo-bano-redondo-led', 'espejo-bano-ovalado', 'espejo-bano-capsula']) {
      expect(discs(id).length, id).toBeGreaterThan(0);
    }
    expect(discs('espejos-trio')).toHaveLength(3);
    const oval = discs('espejo-bano-ovalado')[0];
    expect(oval.h).toBeGreaterThan(2 * oval.rx + 20);
    for (const id of ['espejo-cuadrado', 'espejo-bano-cuadrado']) {
      expect(catalogItem(id).w).toBe(catalogItem(id).h);
      expect(body(id).some((p) => p.k === 'box' && p.m === 'mirror')).toBe(true);
    }
    // Los de baño, también en Baño; con luz los de tira LED y el del aplique.
    expect(CATALOG.filter((i) => i.also?.includes('bano')).map((i) => i.id)).toEqual(mirrors.filter((id) => id.startsWith('espejo-bano')));
    for (const id of ['espejo-bano-led', 'espejo-bano-redondo-led', 'espejo-bano-aplique']) expect(body(id).some((p) => p.m === 'light'), id).toBe(true);
    // Colgados (menos el de pie), poco hondos salvo el armario y el aplique; los de baño, por encima del lavabo.
    for (const id of mirrors.filter((m) => m !== 'espejo-pie')) {
      expect(catalogItem(id).z0, id).toBeGreaterThan(0);
      if (id !== 'espejo-bano-armario' && id !== 'espejo-bano-aplique') expect(catalogItem(id).d, id).toBeLessThanOrEqual(5);
    }
    for (const id of mirrors.filter((m) => m.startsWith('espejo-bano'))) expect(catalogItem(id).z0, id).toBeGreaterThan(catalogItem('lavabo').h + 15);
    // Los dos del lavabo doble, cada uno encima de su seno.
    const sinks = catalogItem('lavabo-doble').body(140, 50, 85).flatMap((p) => (p.k === 'cyl' ? [p.cx] : []));
    expect(discs('espejo-bano-doble').map((p) => p.cx)).toEqual(sinks);
  });

  it('un espejo de baño se pega a la pared encima del lavabo y se centra con él', () => {
    let p = room();
    [p] = addFurniture(p, { type: 'lavabo', x: 200, y: 27.5, width: 80, depth: 45, height: 85 });
    const m = catalogItem('espejo-bano-led');
    const f = { type: m.id, x: 192, y: 12, rotation: 0, width: m.w, depth: m.d, height: m.h, elevation: m.z0! };
    expect(snapPlaced(p, f, { tol: 20, backToWall: true })).toMatchObject({ x: 200, y: 6.5, rotation: 0, elevation: 115 });
  });

  it('los pequeños se posan encima del mueble que tienen debajo: en su superficie, no en otros complementos', () => {
    expect(CATALOG.filter((i) => i.rests).map((i) => i.id)).toEqual(['maceta-pequena', 'lampara-mesa', 'flexo', 'libros', 'jarron', 'frutero', 'acuario', 'globo']);
    let p = room();
    const put = (type: string, x: number, y: number, elevation = 0) => {
      const i = catalogItem(type);
      const [np, id] = addFurniture(p, { type, x, y, width: i.w, depth: i.d, height: i.h, elevation });
      p = np;
      return id;
    };
    const table = put('mesa-comedor', 100, 100);
    put('cama-150', 300, 150);
    put('chimenea-obra', 200, 260);
    put('sofa-2', 100, 240);
    put('mueble-alto', 330, 40, 150);
    put('puf', 40, 40);
    expect(restHeight(p, { x: 100, y: 100 })).toBe(75);
    expect(restHeight(p, { x: 300, y: 180 })).toBe(50); // el colchón, no el cabecero
    expect(restHeight(p, { x: 200, y: 255 })).toBe(Math.min(115, 260 * 0.45) + 6); // la repisa
    expect(restHeight(p, { x: 100, y: 240 })).toBe(42); // el asiento
    expect(restHeight(p, { x: 330, y: 40 })).toBe(220); // encima del mueble alto
    expect(restHeight(p, { x: 40, y: 40 })).toBe(0); // un puf no hace de mesa
    expect(restHeight(p, { x: 200, y: 150 })).toBe(0);
    expect(restHeight(p, { x: 100, y: 100 }, table)).toBe(0);
    // Al colocarlo, la maceta sube a la mesa; un sillón no.
    const pot = catalogItem('maceta-pequena');
    expect(snapPlaced(p, { type: 'maceta-pequena', x: 110, y: 95, rotation: 0, width: pot.w, depth: pot.d, height: pot.h, elevation: 0 }, { tol: 5 }).elevation).toBe(75);
    expect(snapPlaced(p, { type: 'sillon', x: 110, y: 95, rotation: 0, width: 85, depth: 85, height: 80, elevation: 0 }, { tol: 5 }).elevation).toBe(0);
  });

  it('un cuadro se centra encima del sofá y un mueble alto se alinea con los bajos; a la misma altura, al lado', () => {
    let p = room();
    [p] = addFurniture(p, { type: 'sofa-3', x: 150, y: 50, width: 210, depth: 90, height: 80 });
    [p] = addFurniture(p, { type: 'mueble-bajo', x: 360, y: 35, width: 60, depth: 60, height: 90 });
    // El cuadro, contra la pared de arriba y a 9 cm del centro del sofá: se centra.
    const art = { x: 141, y: 8, rotation: 0, width: 120, depth: 4 };
    expect(snapFurniture(p, art, { tol: 20, z: [110, 190] })).toMatchObject({ x: 150, y: 7, rotation: 0 });
    // Sin alturas, el sofá lo apartaría a un lado (y aquí no cabe: se queda donde está).
    expect(snapFurniture(p, art, { tol: 20 }).x).toBe(141);
    // Un mueble alto encima del bajo, a ras de él; otro bajo, al lado.
    const unit = { x: 353, y: 22.5, rotation: 0, width: 60, depth: 35 };
    expect(snapFurniture(p, unit, { tol: 20, z: [150, 220] }).x).toBe(360);
    expect(snapFurniture(p, { x: 310, y: 35, rotation: 0, width: 60, depth: 60 }, { tol: 20, z: [0, 90] }).x).toBe(300);
  });
});

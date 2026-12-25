import { describe, expect, it } from 'vitest';
import { addOpening, addWall, deleteItems, emptyPlan, type Target, type WallProps } from '../src/model/plan';
import { buildModel, CUT_HEIGHT } from '../src/three/model3d';
import { LEAF } from '../src/three/doors3d';
import { addFurniture } from '../src/model/furniture';

const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

/** Recinto de 400 × 300; wallIds: arriba, derecha, abajo, izquierda. */
function room() {
  let plan = emptyPlan();
  const wallIds: string[] = [];
  const pts = [free(0, 0), free(400, 0), free(400, 300), free(0, 300), free(0, 0)];
  for (let i = 0; i < 4; i++) {
    const r = addWall(plan, pts[i], pts[i + 1], T);
    plan = r.plan;
    wallIds.push(...r.wallIds);
  }
  return { plan, wallIds };
}

describe('buildModel', () => {
  it('la chimenea de doble cara quita el muro en que se centra en su ancho y su alto', () => {
    const { plan, wallIds } = room();
    const topWall = (p: typeof plan) => buildModel(p, { cut: null }).walls.filter((w) => w.wallId === wallIds[0]);
    const at = (parts: ReturnType<typeof topWall>, x: number, z: number) => parts.some((w) => Math.abs(x - w.c.x) <= w.length / 2 && z > w.z0 && z < w.z1);
    // En el muro de arriba (y = 0), centrada en x = 200 y hasta el techo: sin muro de 140 a 260.
    const [p] = addFurniture(plan, { type: 'chimenea-doble', x: 200, y: 0, width: 120, depth: 60, height: 260, rotation: 0 });
    const full = topWall(p);
    expect(full).toHaveLength(2);
    expect([70, 200].some((z) => at(full, 200, z))).toBe(false);
    expect(at(full, 145, 70)).toBe(false);
    expect(at(full, 135, 70)).toBe(true);
    expect(at(full, 265, 70)).toBe(true);
    // La de bioetanol, de 110 de alto, deja el muro por encima.
    const [q] = addFurniture(plan, { type: 'bioetanol-doble', x: 200, y: 0, width: 150, depth: 40, height: 110, rotation: 0 });
    const low = topWall(q);
    expect(at(low, 200, 70)).toBe(false);
    expect(at(low, 200, 200)).toBe(true);
    // Apoyada contra el muro (sin centrar), no lo abre.
    const [r] = addFurniture(plan, { type: 'chimenea-doble', x: 200, y: 35, width: 120, depth: 60, height: 260, rotation: 0 });
    expect(topWall(r)).toHaveLength(1);
  });

  it('un muro sin huecos es un solo prisma de su altura', () => {
    const m = buildModel(room().plan, { cut: null });
    expect(m.walls).toHaveLength(4);
    expect(m.walls.every((w) => w.z0 === 0 && w.z1 === 260 && w.kind === 'wall')).toBe(true);
    expect(m.floors).toHaveLength(1);
    expect(m.top).toBe(260);
  });

  it('una ventana deja antepecho, dintel y vidrio', () => {
    const r = room();
    const [p] = addOpening(r.plan, { wallId: r.wallIds[0], kind: 'ventana', offset: 150, width: 120 });
    const m = buildModel(p, { cut: null });
    const sill = m.walls.find((w) => w.kind === 'sill')!;
    const lintel = m.walls.find((w) => w.kind === 'lintel')!;
    expect([sill.z0, sill.z1, sill.length]).toEqual([0, 90, 120]);
    expect([lintel.z0, lintel.z1]).toEqual([215, 260]);
    // Dos hojas (mide 120), cada una con su vidrio dentro del marco y de los perfiles de la hoja.
    expect(m.panes).toHaveLength(2);
    expect(m.panes.every((g) => g.z0 > 90 && g.z0 < 102 && g.z1 < 215 && g.z1 > 203)).toBe(true);
    // El muro queda partido en dos tramos a los lados del hueco.
    expect(m.walls.filter((w) => w.kind === 'wall')).toHaveLength(5);
  });

  it('cortado a 120 cm no hay dinteles y el vidrio se recorta', () => {
    const r = room();
    const [p] = addOpening(r.plan, { wallId: r.wallIds[0], kind: 'ventana', offset: 150, width: 120 });
    const m = buildModel(p, { cut: CUT_HEIGHT });
    expect(m.walls.some((w) => w.kind === 'lintel')).toBe(false);
    expect(Math.max(...m.walls.map((w) => w.z1))).toBe(120);
    expect(m.panes.map((g) => g.z1)).toEqual([120, 120]);
    expect(Math.max(...m.leaves.map((l) => l.z1))).toBeLessThanOrEqual(120);
  });

  it('una puerta abatible tiene hoja abierta hacia su lado y una corredera, recogida', () => {
    const r = room();
    let [p] = addOpening(r.plan, { wallId: r.wallIds[0], kind: 'abatible', offset: 100, width: 80, side: 1 });
    [p] = addOpening(p, { wallId: r.wallIds[2], kind: 'corredera', offset: 200, width: 80 });
    const m = buildModel(p, { cut: null });
    // Una hoja lisa por puerta (lo demás es el tapajuntas, más fino).
    const slabs = m.leaves.filter((l) => l.thickness === LEAF);
    expect(slabs).toHaveLength(2);
    expect(m.walls.filter((w) => w.kind === 'sill')).toHaveLength(0);
    expect(m.walls.filter((w) => w.kind === 'lintel')).toHaveLength(2);
    // La abatible está en el muro de arriba (horizontal): su hoja abierta va en vertical.
    const swing = slabs.find((l) => Math.abs(l.u.x) < 1e-9)!;
    expect(swing.length).toBe(80);
    expect(swing.z1).toBe(210);
  });

  it('una puerta doble tiene dos hojas de medio ancho, una en cada jamba, abiertas hacia su lado', () => {
    const r = room();
    // Muro de arriba (y = 0, de x = 0 a 400; su normal apunta hacia y +): hueco de 150 a 275.
    const [p, id] = addOpening(r.plan, { wallId: r.wallIds[0], kind: 'doble', offset: 212.5, width: 125, side: 1 });
    expect(p.openings[id].head).toBe(210);
    expect(p.openings[id].exterior).toBeUndefined();
    const m = buildModel(p, { cut: null });
    const slabs = m.leaves.filter((l) => l.thickness === LEAF);
    expect(slabs).toHaveLength(2);
    expect(slabs.every((l) => l.length === 62.5 && l.z1 === 210 && Math.abs(Math.abs(l.u.y) - 1) < 1e-9 && !l.glass)).toBe(true);
    // Pegadas a cada jamba, con su grueso hacia el hueco.
    const xs = slabs.map((l) => Math.round(l.c.x * 1e6) / 1e6).sort((a, b) => a - b);
    expect(xs).toEqual([150 + LEAF / 2, 275 - LEAF / 2]);
    // Abiertas hacia dentro del recinto (y +), desde la cara del muro.
    expect(slabs.every((l) => Math.abs(l.c.y - (5 + 62.5 / 2)) < 1e-9)).toBe(true);
  });

  it('la puerta doble exterior es más alta y sus hojas llevan marco y vidrio', () => {
    const r = room();
    const [p, id] = addOpening(r.plan, { wallId: r.wallIds[0], kind: 'doble', offset: 200, width: 140, side: -1, exterior: true });
    expect(p.openings[id]).toMatchObject({ exterior: true, head: 215 });
    const m = buildModel(p, { cut: null });
    const glass = m.leaves.filter((l) => l.glass);
    expect(glass).toHaveLength(2);
    // Cada hoja: dos montantes, dos travesaños y el vidrio.
    expect(m.leaves).toHaveLength(10);
    expect(Math.max(...m.leaves.map((l) => l.z1))).toBe(215);
    // Abiertas hacia fuera (y −).
    expect(m.leaves.every((l) => l.c.y < -5)).toBe(true);
  });

  it('las separaciones no levantan muro', () => {
    const r = room();
    const p = addWall(r.plan, free(200, 0), free(200, 300), { thickness: 0, height: 260, kind: 'separacion' }).plan;
    const m = buildModel(p, { cut: null });
    expect(m.walls).toHaveLength(6); // los dos muros partidos por la separación, en dos tramos cada uno
    expect(m.floors).toHaveLength(2);
  });

  it('con un plano de referencia marca lo derribado', () => {
    const base = addWall(room().plan, free(200, 0), free(200, 300), T);
    const m = buildModel(deleteItems(base.plan, { walls: base.wallIds }), { cut: null, ref: base.plan });
    expect(m.demolished).toHaveLength(1);
    expect(m.demolished[0].length).toBeCloseTo(300, 6);
    expect(m.added).toHaveLength(0);
  });
});

describe('muebles en 3D', () => {
  it('coloca las piezas giradas con el mueble y respeta el reflejo', () => {
    // Silla de 45 × 50 girada 90°: la tabla del respaldo (trasera, y local 1,5…4, la única pieza que
    // empieza por encima del asiento) queda a la izquierda en pantalla.
    let [p] = addFurniture(emptyPlan(), { type: 'silla', x: 100, y: 100, width: 45, depth: 50, height: 85, rotation: 90 });
    let m = buildModel(p, { cut: null });
    const back = m.furniture.find((f) => f.shape === 'box' && f.box.z0 > 50)!;
    expect(back.shape === 'box' && back.box.c.x).toBeCloseTo(100 + 25 - 2.75, 6);
    expect(back.shape === 'box' && back.box.c.y).toBeCloseTo(100, 6);
    // Reflejado, la chaise longue pasa de la derecha a la izquierda.
    [p] = addFurniture(emptyPlan(), { type: 'sofa-chaise', x: 0, y: 0, width: 260, depth: 160, height: 80, mirror: true });
    m = buildModel(p, { cut: null });
    const chaise = m.furniture.filter((f) => f.shape === 'box').find((f) => f.shape === 'box' && f.box.thickness === 160)!;
    expect(chaise.shape === 'box' && chaise.box.c.x).toBeLessThan(0);
  });

  it('con muros bajos no se ven los muebles colgados y el resto se recorta', () => {
    let [p] = addFurniture(emptyPlan(), { type: 'mueble-alto', x: 0, y: 0, width: 60, depth: 35, height: 70, elevation: 150 });
    [p] = addFurniture(p, { type: 'armario', x: 200, y: 0, width: 200, depth: 60, height: 230 });
    const m = buildModel(p, { cut: CUT_HEIGHT });
    const wardrobe = Object.values(p.furniture).find((f) => f.type === 'armario')!.id;
    const top = (f: (typeof m.furniture)[number]) => (f.shape === 'box' ? f.box.z1 : f.z1);
    expect(m.furniture.length).toBeGreaterThan(1);
    expect(m.furniture.every((f) => f.furnitureId === wardrobe)).toBe(true);
    expect(Math.max(...m.furniture.map(top))).toBe(120);
    expect(buildModel(p, { cut: null, furniture: false }).furniture).toHaveLength(0);
  });

  it('los complementos llevan su color, con macetas que se abren y copas de bolas; los muebles, sin color', () => {
    let p = room().plan;
    [p] = addFurniture(p, { type: 'planta-grande', x: 100, y: 100, width: 70, depth: 70, height: 140 });
    [p] = addFurniture(p, { type: 'lampara-pie', x: 250, y: 100, width: 40, depth: 40, height: 160 });
    [p] = addFurniture(p, { type: 'mesa-comedor', x: 200, y: 220, width: 160, depth: 90, height: 75 });
    const parts = buildModel(p, { cut: null }).furniture;
    const of = (type: string) => parts.filter((q) => q.furnitureId === Object.values(p.furniture).find((f) => f.type === type)!.id);
    const plant = of('planta-grande');
    expect(plant.some((q) => q.shape === 'ball' && /^#/.test(q.color ?? ''))).toBe(true);
    expect(plant.some((q) => q.shape === 'cyl' && (q.taper ?? 1) > 1)).toBe(true);
    // Las bolas de la copa, dentro del alto de la planta.
    for (const q of plant) if (q.shape === 'ball') expect(q.z1).toBeLessThanOrEqual(140 + 1e-9);
    expect(of('lampara-pie').some((q) => q.m === 'light' && q.shape === 'cyl' && (q.taper ?? 1) < 1)).toBe(true);
    expect(of('mesa-comedor').every((q) => q.color === undefined && q.m === 'furn')).toBe(true);
    // Con «Acabados», de roble; sin ellos, la maqueta blanca (sin acabado), con las mismas piezas.
    expect(of('mesa-comedor').every((q) => q.fin === 'oak')).toBe(true);
    const plain = buildModel(p, { cut: null, finishes: false }).furniture;
    expect(plain.some((q) => q.fin)).toBe(false);
    expect(plain).toHaveLength(parts.length);
  });

  it('un espejo redondo es un disco plano de cara a la sala, delante de su aro', () => {
    let p = room().plan;
    [p] = addFurniture(p, { type: 'espejo-redondo', x: 100, y: 7, width: 60, depth: 4, height: 60, elevation: 130 });
    const parts = buildModel(p, { cut: null }).furniture;
    const glass = parts.find((q) => q.m === 'mirror')!;
    expect(glass).toMatchObject({ shape: 'disc', rx: 27, thickness: 4, z0: 133, z1: 187 });
    expect(glass.shape === 'disc' && glass.c.x).toBeCloseTo(100, 6);
    expect(glass.shape === 'disc' && glass.c.y).toBeCloseTo(7, 6);
    const rim = parts.find((q) => q.shape === 'disc' && q.color)!;
    expect(rim).toMatchObject({ rx: 30, thickness: 3.5, z0: 130, z1: 190 });
  });

  it('el depósito de un calentador horizontal es un cilindro tumbado a lo largo de la pared, también girado', () => {
    for (const rotation of [0, 90]) {
      let p = room().plan;
      const [x, y] = rotation ? [367.5, 150] : [200, 32.5];
      [p] = addFurniture(p, { type: 'calentador', x, y, rotation, width: 118, depth: 55, height: 56, elevation: 144, options: { colocacion: 'horizontal', capacidad: '150' } });
      const tank = buildModel(p, { cut: null }).furniture.filter((q) => q.shape === 'disc' && q.thickness > 50);
      expect(tank).toHaveLength(1);
      const t = tank[0];
      // 6 cm de tapa a cada lado; 25 de radio a lo hondo y 50 de alto, encima de las tomas.
      expect(t).toMatchObject({ shape: 'disc', rx: 25, thickness: 106, z0: 150, z1: 200 });
      if (t.shape !== 'disc') continue;
      // El eje, a lo ancho del calentador: con el giro, el disco gira un cuarto de vuelta menos.
      expect(t.angle).toBeCloseTo((rotation * Math.PI) / 180 - Math.PI / 2, 6);
      // A 28 cm de la pared (3 de garras y 25 de radio).
      expect(rotation ? 395 - t.c.x : t.c.y - 5).toBeCloseTo(28, 6);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { budgetCsv, computeBudget, emptyBudget, measurements, sanitizeBudget, sanitizePrices, type Budget } from '../src/model/budget';
import { addFixture } from '../src/model/fixtures';
import { parseNum } from '../src/model/format';
import { addOpening, addWall, deleteItems, emptyPlan, nearestWall, upsertRoomTag, type Target, type WallProps } from '../src/model/plan';
import type { Plan } from '../src/model/types';

const EXT: WallProps = { thickness: 20, height: 250, kind: 'exterior' };
const TAB: WallProps = { thickness: 10, height: 250, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });

/** Recinto exterior de 600 × 400 por los ejes con un tabique en x = 300. */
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
function wallAtPoint(p: Plan, x: number, y: number): { wallId: string; offset: number } {
  const hit = nearestWall(p, { x, y }, 5)!;
  return { wallId: hit.wall.id, offset: hit.offset };
}
const line = (ls: ReturnType<typeof measurements>, key: string) => ls.find((l) => l.key === key);

describe('mediciones', () => {
  it('derribos y tabiques nuevos en m² a toda altura, respecto a la versión de referencia', () => {
    const { plan: ref, tab } = flat();
    // Se quita el tabique y se pone otro de 200 cm.
    let cur = deleteItems(ref, { walls: [tab] });
    cur = addWall(cur, free(150, 0), free(150, 200), TAB).plan;
    const ls = measurements(cur, ref);
    // El tabique iba de eje a eje del muro exterior: 400 cm × 250.
    expect(line(ls, 'derribo-tabique')?.qty).toBe(10);
    expect(line(ls, 'nuevo-tabique')?.qty).toBe(5);
    expect(line(ls, 'derribo-exterior')).toBeUndefined();
    // Sin referencia no hay obras.
    expect(measurements(cur, null).some((l) => l.chapter === 'Demoliciones' || l.chapter === 'Albañilería')).toBe(false);
  });

  it('puertas por tipo (la de entrada aparte) y ventanas por medida', () => {
    let { plan: p, tab } = flat();
    [p] = addOpening(p, { wallId: tab, kind: 'abatible', offset: 100, width: 80 });
    [p] = addOpening(p, { wallId: tab, kind: 'abatible', offset: 300, width: 80 });
    const [p2, entry] = addOpening(p, { ...wallAtPoint(p, 0, 200), kind: 'abatible', width: 90 });
    p = { ...p2, openings: { ...p2.openings, [entry]: { ...p2.openings[entry], entry: true } } };
    [p] = addOpening(p, { ...wallAtPoint(p, 150, 0), kind: 'ventana', width: 120 });
    [p] = addOpening(p, { ...wallAtPoint(p, 450, 0), kind: 'ventana', width: 120 });
    [p] = addOpening(p, { ...wallAtPoint(p, 450, 400), kind: 'doble', width: 125, exterior: true });
    const ls = measurements(p, null);
    expect(line(ls, 'puerta-abatible')).toMatchObject({ qty: 2, unit: 'ud', chapter: 'Carpintería' });
    expect(line(ls, 'puerta-entrada')?.qty).toBe(1);
    expect(line(ls, 'puerta-doble-exterior')?.qty).toBe(1);
    expect(line(ls, 'ventana-120x125')).toMatchObject({ qty: 2, label: 'Ventana abatible de 2 hojas, 120 × 125 cm' });
  });

  it('suelos por tipo, rodapié, alicatado, pintura con techos e instalaciones', () => {
    let { plan: p } = flat();
    [p] = upsertRoomTag(p, { x: 150, y: 200, name: 'Salón', use: 'dia', finish: { floor: 'tarima', paint: '#ffffff' } });
    [p] = upsertRoomTag(p, { x: 450, y: 200, name: 'Baño', use: 'agua', finish: { floor: 'porcelanico', tile: 999 } });
    [p] = addFixture(p, { kind: 'enchufe', x: 10, y: 100, rotation: 0, height: 30 });
    [p] = addFixture(p, { kind: 'enchufe', x: 10, y: 200, rotation: 0, height: 30 });
    [p] = addFixture(p, { kind: 'desague', x: 450, y: 200, rotation: 0, height: 0 });
    const ls = measurements(p, null);
    // Salón por dentro: (300 − 10 − 5) × (400 − 20) = 285 × 380.
    expect(line(ls, 'solado-tarima')?.qty).toBeCloseTo(10.83, 2);
    expect(line(ls, 'solado-porcelanico')?.qty).toBeCloseTo(10.83, 2);
    expect(line(ls, 'pintura-techos')?.qty).toBeCloseTo(10.83, 2);
    // Paredes del salón a 250 de alto: perímetro 2 × (285 + 380) = 1330.
    expect(line(ls, 'pintura-paredes')?.qty).toBeCloseTo(33.25, 2);
    expect(line(ls, 'alicatado')?.qty).toBeCloseTo(33.25, 2);
    // Rodapié solo en el salón (el baño va alicatado).
    expect(line(ls, 'rodapie')?.qty).toBeCloseTo(13.3, 2);
    expect(line(ls, 'punto-enchufe')).toMatchObject({ qty: 2, chapter: 'Electricidad' });
    expect(line(ls, 'punto-desague')).toMatchObject({ qty: 1, chapter: 'Fontanería' });
    // En orden de capítulos.
    const order = ls.map((l) => l.chapter);
    expect(order.indexOf('Solados')).toBeLessThan(order.indexOf('Pintura'));
    expect(order.indexOf('Pintura')).toBeLessThan(order.indexOf('Electricidad'));
  });
});

describe('presupuesto', () => {
  it('precios, mediciones corregidas, partidas a mano e IVA', () => {
    const lines = [
      { key: 'pintura-paredes', chapter: 'Pintura' as const, label: 'Pintura', unit: 'm²' as const, qty: 40 },
      { key: 'punto-enchufe', chapter: 'Electricidad' as const, label: 'Enchufe', unit: 'ud' as const, qty: 6 },
    ];
    const b: Budget = { ...emptyBudget(), qty: { 'punto-enchufe': 8 }, iva: 21, extra: [{ id: 'b1', chapter: 'Otros', label: 'Limpieza final', unit: 'ud', qty: 1, price: 150 }] };
    const res = computeBudget(lines, b, { 'pintura-paredes': 8.5, 'punto-enchufe': 35 });
    expect(res.chapters.map((c) => [c.chapter, c.total])).toEqual([
      ['Pintura', 340],
      ['Electricidad', 280],
      ['Otros', 150],
    ]);
    expect(res.chapters[1].rows[0]).toMatchObject({ measured: 6, qty: 8 });
    expect(res.base).toBe(770);
    expect(res.iva).toBe(161.7);
    expect(res.total).toBe(931.7);
    const csv = budgetCsv(res, 21);
    expect(csv.startsWith('﻿Capítulo;Concepto;')).toBe(true);
    expect(csv).toContain('Pintura;Pintura;40;m²;8,5;340\r\n');
    expect(csv).toContain(';Total;;;;931,7\r\n');
  });

  it('lee lo guardado descartando lo inválido', () => {
    expect(sanitizePrices({ a: 3, b: -1, c: 'x', d: 2.5 })).toEqual({ a: 3, d: 2.5 });
    const b = sanitizeBudget({ ref: null, iva: 150, qty: { x: 2 }, extra: [{ id: 'e', chapter: 'Nada', unit: 'kg', qty: -2, price: 10, label: 'Algo' }, { label: 'sin id' }] });
    expect(b).toEqual({ ref: null, iva: 10, qty: { x: 2 }, extra: [{ id: 'e', chapter: 'Otros', label: 'Algo', unit: 'ud', qty: 0, price: 10 }] });
    expect(sanitizeBudget(undefined)).toEqual(emptyBudget());
  });

  it('los números se leen con coma decimal y puntos de miles', () => {
    expect(parseNum('12,5')).toBe(12.5);
    expect(parseNum('1.250,75 €')).toBe(1250.75);
    expect(parseNum('12.000')).toBe(12000);
    expect(parseNum('2.5')).toBe(2.5);
    expect(parseNum('21 %')).toBe(21);
    expect(parseNum('')).toBeNull();
    expect(parseNum('abc')).toBeNull();
  });
});

// Mediciones y presupuesto. Las mediciones salen del plano: derribos y tabiques nuevos respecto a una
// versión (las obras), puertas y ventanas, suelos, alicatados, pintura e instalaciones. Los precios
// los pone el usuario y valen para todos los proyectos; cada proyecto guarda sus correcciones de
// medición, sus partidas a mano y el IVA.

import { diffWalls, type Segment } from './diff';
import { finishAreas, FLOOR_ORDER, FLOORS } from './finishes';
import { FIXTURE_ORDER, FIXTURES } from './fixtures';
import { dist } from './geometry';
import { newId } from './ids';
import { detectRooms } from './rooms';
import { DOOR_KINDS, OPENING_DEFAULTS, type FloorKind, type Id, type OpeningKind, type Plan, type WallKind } from './types';
import { defaultLeaves, leafCount, windowDescription, windowType } from './windows';

export type Unit = 'm²' | 'm' | 'ud';
export const UNITS: Unit[] = ['m²', 'm', 'ud'];

export const CHAPTERS = ['Demoliciones', 'Albañilería', 'Carpintería', 'Solados', 'Revestimientos', 'Pintura', 'Electricidad', 'Telecomunicaciones', 'Clima', 'Fontanería', 'Otros'] as const;
export type Chapter = (typeof CHAPTERS)[number];

/** Una medición del plano. La clave es la misma en todos los proyectos: con ella se guarda el precio. */
export interface MeasureLine {
  key: string;
  chapter: Chapter;
  label: string;
  unit: Unit;
  qty: number;
}

/** Partida escrita a mano en un proyecto. */
export interface ExtraLine {
  id: Id;
  chapter: Chapter;
  label: string;
  unit: Unit;
  qty: number;
  price: number;
}

/** Lo que guarda cada proyecto (presupuesto.json). */
export interface Budget {
  /** null: sin derribos ni muros nuevos. Si no, se miden respecto a la versión de referencia del proyecto (un id guardado antes ya no se usa). */
  ref?: Id | null;
  /** Mediciones corregidas a mano, por clave. */
  qty: Record<string, number>;
  extra: ExtraLine[];
  /** IVA en %. */
  iva: number;
}

/** Precios por clave de medición (mis-precios.json, común a todos los proyectos). */
export type Prices = Record<string, number>;

export const emptyBudget = (): Budget => ({ qty: {}, extra: [], iva: 10 });

const r2 = (v: number) => Math.round(v * 100) / 100;

const WALL_WORDS: Record<Exclude<WallKind, 'separacion'>, { demo: string; add: string }> = {
  tabique: { demo: 'Derribo de tabique', add: 'Tabique nuevo' },
  exterior: { demo: 'Derribo de muro exterior', add: 'Cerramiento exterior nuevo' },
  carga: { demo: 'Derribo de muro de carga (con proyecto y apeo)', add: 'Muro de carga nuevo' },
};

/** m² de los tramos de un tipo de muro, a toda su altura. */
const wallArea = (segs: Segment[], kind: WallKind) => segs.filter((g) => g.kind === kind).reduce((s, g) => s + dist(g.a, g.b) * g.height, 0) / 10000;

const doorLabel = (k: OpeningKind) => (k === 'paso' ? 'Hueco de paso sin puerta' : `Puerta ${OPENING_DEFAULTS[k].label.toLowerCase()}`);

/** Mediciones del plano, por capítulos. Con `ref`, también los derribos y los muros nuevos. */
export function measurements(plan: Plan, ref: Plan | null): MeasureLine[] {
  const out: MeasureLine[] = [];
  const push = (key: string, chapter: Chapter, label: string, unit: Unit, qty: number) => {
    if (qty > 1e-6) out.push({ key, chapter, label, unit, qty: unit === 'ud' ? qty : r2(qty) });
  };

  if (ref) {
    const d = diffWalls(ref, plan);
    for (const k of ['tabique', 'exterior', 'carga'] as const) push(`derribo-${k}`, 'Demoliciones', WALL_WORDS[k].demo, 'm²', wallArea(d.demolished, k));
    for (const k of ['tabique', 'exterior', 'carga'] as const) push(`nuevo-${k}`, 'Albañilería', WALL_WORDS[k].add, 'm²', wallArea(d.added, k));
  }

  // Carpintería: puertas por tipo (la de entrada aparte) y ventanas por medida, apertura, hojas y
  // persiana. La clave de la ventana abatible con sus hojas de siempre y sin persiana es la de antes
  // (tipo y medida), para no perder los precios ya puestos.
  const doors = new Map<string, { label: string; n: number }>();
  const windows = new Map<string, { label: string; n: number }>();
  for (const o of Object.values(plan.openings)) {
    if (DOOR_KINDS.includes(o.kind)) {
      const key = o.entry ? 'puerta-entrada' : o.kind === 'doble' && o.exterior ? 'puerta-doble-exterior' : `puerta-${o.kind}`;
      const label = o.entry ? 'Puerta de entrada' : o.kind === 'doble' && o.exterior ? 'Puerta abatible doble exterior (acristalada)' : doorLabel(o.kind);
      const e = doors.get(key) ?? { label, n: 0 };
      e.n++;
      doors.set(key, e);
    } else {
      const w = Math.round(o.width);
      const h = Math.round(o.head - o.sill);
      const type = windowType(o);
      const n = leafCount(o);
      const key = `${o.kind}-${w}x${h}${type === 'abatible' ? '' : `-${type}`}${n === defaultLeaves(type, o.width) ? '' : `-${n}h`}${o.shutter ? '-persiana' : ''}`;
      const e = windows.get(key) ?? { label: `${OPENING_DEFAULTS[o.kind].label} ${windowDescription(o)}, ${w} × ${h} cm`, n: 0 };
      e.n++;
      windows.set(key, e);
    }
  }
  const doorOrder = ['puerta-entrada', ...DOOR_KINDS.flatMap((k) => (k === 'doble' ? ['puerta-doble', 'puerta-doble-exterior'] : [`puerta-${k}`]))];
  for (const key of doorOrder) {
    const e = doors.get(key);
    if (e) push(key, 'Carpintería', e.label, 'ud', e.n);
  }
  for (const [key, e] of [...windows].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true }))) push(key, 'Carpintería', e.label, 'ud', e.n);

  // Acabados de las estancias.
  const floors = new Map<FloorKind, number>();
  let skirting = 0;
  let tile = 0;
  let paint = 0;
  let ceilings = 0;
  let falseCeiling = 0;
  for (const r of detectRooms(plan).rooms) {
    const f = r.finish;
    if (!f) continue;
    if (f.ceiling) falseCeiling += r.area;
    if (f.floor) floors.set(f.floor, (floors.get(f.floor) ?? 0) + r.area);
    const a = finishAreas(plan, r);
    skirting += a.skirting;
    tile += a.tile;
    paint += a.paint;
    if (f.paint || f.ceilingColor) ceilings += r.area;
  }
  for (const k of FLOOR_ORDER) push(`solado-${k}`, 'Solados', `Solado de ${FLOORS[k].label.toLowerCase()}`, 'm²', floors.get(k) ?? 0);
  push('rodapie', 'Solados', 'Rodapié', 'm', skirting);
  push('falso-techo', 'Albañilería', 'Falso techo de placa de yeso laminado', 'm²', falseCeiling);
  push('forrado-bajante', 'Albañilería', 'Forrado de bajante con placa de yeso', 'ud', Object.values(plan.structure).filter((e) => e.kind === 'bajante' && e.box).length);
  push('alicatado', 'Revestimientos', 'Alicatado de paredes', 'm²', tile);
  push('pintura-paredes', 'Pintura', 'Pintura plástica en paredes', 'm²', paint);
  push('pintura-techos', 'Pintura', 'Pintura plástica en techos', 'm²', ceilings);

  // Instalaciones: puntos por tipo.
  const counts = new Map<string, number>();
  for (const f of Object.values(plan.fixtures)) counts.set(f.kind, (counts.get(f.kind) ?? 0) + 1);
  for (const k of FIXTURE_ORDER) push(`punto-${k}`, FIXTURES[k].group, FIXTURES[k].label, 'ud', counts.get(k) ?? 0);
  // Luces del catálogo que se instalan: los ojos de buey (con su agujero en el techo) y las lámparas de
  // techo y los apliques (las de pie y de mesa se enchufan).
  const lights = Object.values(plan.furniture).map((f) => f.type);
  push('ojos-de-buey', 'Electricidad', 'Ojo de buey empotrado en el techo', 'ud', lights.filter((t) => t.startsWith('ojo-buey')).length);
  push('montaje-lamparas', 'Electricidad', 'Montaje de lámparas de techo, focos y apliques', 'ud', lights.filter((t) => t.startsWith('lampara-techo') || t.startsWith('aplique') || t === 'foco-superficie').length);

  return out.sort((a, b) => CHAPTERS.indexOf(a.chapter) - CHAPTERS.indexOf(b.chapter));
}

export interface BudgetRow {
  key: string;
  chapter: Chapter;
  label: string;
  unit: Unit;
  /** Lo medido en el plano (null en las partidas a mano). */
  measured: number | null;
  qty: number;
  price: number;
  amount: number;
  extraId?: Id;
}

export interface BudgetResult {
  chapters: { chapter: Chapter; rows: BudgetRow[]; total: number }[];
  base: number;
  iva: number;
  total: number;
}

/** Junta mediciones, correcciones, precios y partidas a mano. */
export function computeBudget(lines: MeasureLine[], budget: Budget, prices: Prices): BudgetResult {
  const rows: BudgetRow[] = lines.map((l) => {
    const qty = budget.qty[l.key] ?? l.qty;
    const price = prices[l.key] ?? 0;
    return { key: l.key, chapter: l.chapter, label: l.label, unit: l.unit, measured: l.qty, qty, price, amount: r2(qty * price) };
  });
  for (const e of budget.extra) rows.push({ key: `extra-${e.id}`, chapter: e.chapter, label: e.label, unit: e.unit, measured: null, qty: e.qty, price: e.price, amount: r2(e.qty * e.price), extraId: e.id });
  const chapters = CHAPTERS.map((chapter) => {
    const rs = rows.filter((r) => r.chapter === chapter);
    return { chapter, rows: rs, total: r2(rs.reduce((s, r) => s + r.amount, 0)) };
  }).filter((c) => c.rows.length > 0);
  const base = r2(chapters.reduce((s, c) => s + c.total, 0));
  const iva = r2((base * budget.iva) / 100);
  return { chapters, base, iva, total: r2(base + iva) };
}

const csvNum = (v: number) => String(r2(v)).replace('.', ',');
const csvText = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** CSV para Excel en español: punto y coma, coma decimal y BOM. */
export function budgetCsv(res: BudgetResult, ivaPct: number): string {
  const lines = ['Capítulo;Concepto;Medición;Unidad;Precio (€);Importe (€)'];
  for (const c of res.chapters) {
    for (const r of c.rows) lines.push([c.chapter, r.label, csvNum(r.qty), r.unit, csvNum(r.price), csvNum(r.amount)].map((x) => csvText(String(x))).join(';'));
    lines.push([c.chapter, `Total ${c.chapter.toLowerCase()}`, '', '', '', csvNum(c.total)].map(csvText).join(';'));
  }
  lines.push(`;Base imponible;;;;${csvNum(res.base)}`);
  lines.push(`;IVA ${csvNum(ivaPct)} %;;;;${csvNum(res.iva)}`);
  lines.push(`;Total;;;;${csvNum(res.total)}`);
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export function newExtraLine(chapter: Chapter = 'Otros'): ExtraLine {
  return { id: newId('b'), chapter, label: '', unit: 'ud', qty: 1, price: 0 };
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function sanitizePrices(raw: unknown): Prices {
  const out: Prices = {};
  if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (isNum(v) && v >= 0) out[k] = v;
  return out;
}

export function sanitizeBudget(raw: unknown): Budget {
  const b = emptyBudget();
  if (!raw || typeof raw !== 'object') return b;
  const r = raw as Partial<Record<keyof Budget, unknown>>;
  if (typeof r.ref === 'string' || r.ref === null) b.ref = r.ref;
  b.qty = sanitizePrices(r.qty);
  if (isNum(r.iva) && r.iva >= 0 && r.iva <= 100) b.iva = r.iva;
  if (Array.isArray(r.extra)) {
    for (const e of r.extra as Partial<ExtraLine>[]) {
      if (!e || typeof e.id !== 'string') continue;
      b.extra.push({
        id: e.id,
        chapter: CHAPTERS.includes(e.chapter as Chapter) ? (e.chapter as Chapter) : 'Otros',
        label: typeof e.label === 'string' ? e.label.slice(0, 200) : '',
        unit: UNITS.includes(e.unit as Unit) ? (e.unit as Unit) : 'ud',
        qty: isNum(e.qty) && e.qty >= 0 ? e.qty : 0,
        price: isNum(e.price) && e.price >= 0 ? e.price : 0,
      });
    }
  }
  return b;
}

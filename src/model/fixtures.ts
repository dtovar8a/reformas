// Instalaciones: puntos de electricidad, telecomunicaciones, clima y fontanería sobre el plano. Los de
// pared se pegan a la cara del muro más cercano, mirando hacia la estancia; los de techo y suelo van
// donde se ponen.

import { add, dist, dot, mul, projectOnSegment, sub } from './geometry';
import { newId } from './ids';
import { wallFrame } from './plan';
import { isSeparator, type Fixture, type FixtureKind, type Id, type Plan, type Vec, type Wall } from './types';

export type FixtureGroup = 'Electricidad' | 'Telecomunicaciones' | 'Clima' | 'Fontanería';
export type FixtureMount = 'pared' | 'techo' | 'suelo';

export const FIXTURES: Record<FixtureKind, { label: string; group: FixtureGroup; mount: FixtureMount; height: number }> = {
  enchufe: { label: 'Enchufe', group: 'Electricidad', mount: 'pared', height: 30 },
  'enchufe-doble': { label: 'Enchufe doble', group: 'Electricidad', mount: 'pared', height: 30 },
  'toma-cocina': { label: 'Toma de cocina u horno (25 A)', group: 'Electricidad', mount: 'pared', height: 50 },
  interruptor: { label: 'Interruptor', group: 'Electricidad', mount: 'pared', height: 110 },
  conmutador: { label: 'Conmutador', group: 'Electricidad', mount: 'pared', height: 110 },
  'luz-techo': { label: 'Punto de luz en techo', group: 'Electricidad', mount: 'techo', height: 260 },
  aplique: { label: 'Aplique de pared', group: 'Electricidad', mount: 'pared', height: 200 },
  tv: { label: 'Toma de TV', group: 'Telecomunicaciones', mount: 'pared', height: 30 },
  datos: { label: 'Toma de datos (RJ45)', group: 'Telecomunicaciones', mount: 'pared', height: 30 },
  termostato: { label: 'Termostato', group: 'Clima', mount: 'pared', height: 150 },
  'agua-fria': { label: 'Toma de agua fría', group: 'Fontanería', mount: 'pared', height: 50 },
  'agua-caliente': { label: 'Toma de agua caliente', group: 'Fontanería', mount: 'pared', height: 50 },
  desague: { label: 'Desagüe', group: 'Fontanería', mount: 'suelo', height: 0 },
};

export const FIXTURE_GROUPS: FixtureGroup[] = ['Electricidad', 'Telecomunicaciones', 'Clima', 'Fontanería'];
export const FIXTURE_ORDER = Object.keys(FIXTURES) as FixtureKind[];

/** Radio del símbolo en planta, en cm (para pincharlo). */
export const FIXTURE_R = 10;

export function addFixture(plan: Plan, f: Omit<Fixture, 'id'>): [Plan, Id] {
  const id = newId('i');
  return [{ ...plan, fixtures: { ...plan.fixtures, [id]: { ...f, id } } }, id];
}

/** Instalación bajo el punto (la más cercana), con un margen. */
export function fixtureAt(plan: Plan, p: Vec, tol: number): Fixture | null {
  let best: Fixture | null = null;
  let bestD = Infinity;
  for (const f of Object.values(plan.fixtures)) {
    const d = dist(p, fixtureCenter(f));
    if (d <= FIXTURE_R + tol && d < bestD) {
      best = f;
      bestD = d;
    }
  }
  return best;
}

/**
 * Dónde queda una instalación puesta en p: las de pared, en la cara del muro más cercano (del lado
 * del cursor) y mirando hacia fuera del muro; si no hay muro a tol, donde está el cursor.
 */
export function snapFixture(plan: Plan, kind: FixtureKind, p: Vec, tol: number, rotation = 0): { x: number; y: number; rotation: number; wall: boolean } {
  if (FIXTURES[kind].mount !== 'pared') return { x: Math.round(p.x), y: Math.round(p.y), rotation, wall: false };
  // La distancia cuenta desde la cara del muro, no desde su eje: da igual lo grueso que sea.
  let hit: { wall: Wall; point: Vec; n: Vec; d: number } | null = null;
  for (const w of Object.values(plan.walls)) {
    if (isSeparator(w)) continue;
    const fr = wallFrame(plan, w);
    const pr = projectOnSegment(p, fr.a, fr.b);
    const d = Math.max(0, pr.dist - w.thickness / 2);
    if (d <= tol && (!hit || d < hit.d)) hit = { wall: w, point: pr.point, n: fr.n, d };
  }
  if (!hit) return { x: Math.round(p.x), y: Math.round(p.y), rotation, wall: false };
  const n = mul(hit.n, dot(sub(p, hit.point), hit.n) >= 0 ? 1 : -1);
  const q = add(hit.point, mul(n, hit.wall.thickness / 2));
  return { x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10, rotation: Math.round((Math.atan2(n.y, n.x) * 180) / Math.PI), wall: true };
}

/** Cuántas hay de cada tipo. */
export function fixtureCounts(plan: Plan): Partial<Record<FixtureKind, number>> {
  const out: Partial<Record<FixtureKind, number>> = {};
  for (const f of Object.values(plan.fixtures)) out[f.kind] = (out[f.kind] ?? 0) + 1;
  return out;
}

/** Centro del símbolo: los de pared salen de la pared hacia dentro. */
export function fixtureCenter(f: Pick<Fixture, 'kind' | 'x' | 'y' | 'rotation'>): Vec {
  if (FIXTURES[f.kind].mount !== 'pared') return { x: f.x, y: f.y };
  const a = (f.rotation * Math.PI) / 180;
  return { x: f.x + Math.cos(a) * 8, y: f.y + Math.sin(a) * 8 };
}

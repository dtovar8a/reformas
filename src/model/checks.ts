// Comprobaciones orientativas del plano. No sustituyen a la normativa (cambia con cada comunidad y
// ayuntamiento): avisan de lo que suele dar problemas. Puertas y pasillos estrechos, estancias
// pequeñas, estancias vivideras sin ventana o con poca luz, muebles que tapan una puerta o
// atraviesan un muro, y la estructura: pilares en el paso, vigas que bajan más que un hueco o chocan
// con un mueble, y pilares, bajantes o patinillos que se quitan o se mueven.

import { solidSegments } from './diff';
import { isFigureType } from './figures';
import { furnitureCorners } from './furniture';
import { add, cross, dot, mul, norm, sub } from './geometry';
import { openingCenter, openingRange, wallFrame } from './plan';
import { ceilingHeight, onFloor, structureFootprint, structureName, structureWords } from './structure';
import { detectRooms, opensToOutside, type Room } from './rooms';
import { DOOR_KINDS, type Id, type Opening, type Plan, type Vec } from './types';

export interface CheckRules {
  /** Ancho mínimo del hueco de una puerta de dentro, en cm. */
  doorMin: number;
  /** Ancho mínimo del hueco de la puerta de entrada, en cm. */
  entryMin: number;
  /** Ancho libre mínimo de pasillos y distribuidores, en cm. */
  corridorMin: number;
  /** Superficies útiles mínimas, en m². */
  bedroomMin: number;
  livingMin: number;
  kitchenMin: number;
  bathMin: number;
  /** Superficie de ventanas mínima, en % de la útil de la estancia. */
  lightPct: number;
  /** Mirar si los muebles tapan puertas o atraviesan muros. */
  furniture: boolean;
}

export const DEFAULT_RULES: CheckRules = {
  doorMin: 70,
  entryMin: 80,
  corridorMin: 85,
  bedroomMin: 6,
  livingMin: 14,
  kitchenMin: 5,
  bathMin: 2.5,
  lightPct: 10,
  furniture: true,
};

export type IssueKind =
  | 'puerta'
  | 'pasillo'
  | 'superficie'
  | 'ventana'
  | 'luz'
  | 'mueble-puerta'
  | 'mueble-muro'
  | 'estructura-puerta'
  | 'viga-hueco'
  | 'mueble-estructura'
  | 'estructura-cambiada';

export interface Issue {
  key: string;
  kind: IssueKind;
  /** Aviso: probablemente hay que cambiarlo. Nota: conviene revisarlo. */
  level: 'aviso' | 'nota';
  title: string;
  detail: string;
  /** Dónde se marca en el plano. */
  at: Vec;
  /** Qué se selecciona al pulsar el aviso. */
  target: { openings: Id[] } | { furniture: Id[] } | { structure: Id[] } | { room: Vec };
}

const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString('es-ES');
const n0 = (v: number) => Math.round(v).toLocaleString('es-ES');

type RoomType = 'dormitorio' | 'estar' | 'cocina' | 'baño' | 'pasillo' | 'auxiliar' | null;

/** Qué es una estancia, por su nombre y, si no lo tiene, por su uso. */
export function roomType(r: Pick<Room, 'name' | 'use'>): RoomType {
  const n = r.name.toLowerCase();
  if (/vestidor|despensa|trastero|armario|lavadero|tendedero|cuarto de instalaciones/.test(n)) return 'auxiliar';
  if (/pasillo|distribuidor|recibidor|hall|entrada/.test(n)) return 'pasillo';
  if (/aseo/.test(n)) return 'auxiliar';
  if (/ba[ñn]o/.test(n)) return 'baño';
  if (/dormitorio|habitaci|cuarto|suite/.test(n)) return 'dormitorio';
  if (/sal[oó]n|estar|comedor/.test(n)) return 'estar';
  if (/cocina/.test(n)) return 'cocina';
  if (n.trim()) return r.use === 'paso' ? 'pasillo' : null;
  if (r.use === 'noche') return 'dormitorio';
  if (r.use === 'paso') return 'pasillo';
  return null;
}

/** Vivideras: necesitan luz y ventilación natural. */
const livable = (r: Pick<Room, 'name' | 'use'>) => {
  const t = roomType(r);
  if (t === 'dormitorio' || t === 'estar' || t === 'cocina') return true;
  if (t === 'auxiliar' || t === 'pasillo' || t === 'baño') return false;
  return r.use === 'dia' || r.use === 'noche' || r.use === 'trabajo';
};

const roomName = (r: Room) => r.name || 'Estancia sin nombre';

/**
 * Ancho libre más estrecho de una estancia: la menor distancia entre dos lados enfrentados (paralelos,
 * con la estancia entre ellos) que se solapan al menos `minOverlap` cm.
 */
export function narrowestWidth(poly: Vec[], minOverlap = 30): { width: number; at: Vec } | null {
  const k = poly.length;
  if (k < 4) return null;
  // Sentido antihorario (con y hacia abajo, área con signo positiva): la estancia queda a la izquierda.
  let area = 0;
  for (let i = 0; i < k; i++) area += cross(poly[i], poly[(i + 1) % k]);
  const sgn = area > 0 ? 1 : -1;
  let best: { width: number; at: Vec } | null = null;
  for (let i = 0; i < k; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % k];
    const u = norm(sub(b, a));
    const L = dot(sub(b, a), u);
    if (L < minOverlap) continue;
    // Normal hacia dentro.
    const nin = mul({ x: -u.y, y: u.x }, sgn);
    for (let j = 0; j < k; j++) {
      if (j === i) continue;
      const c = poly[j];
      const d = poly[(j + 1) % k];
      const v = norm(sub(d, c));
      if (dot(u, v) > -0.999) continue; // enfrentados: sentidos contrarios
      const w = dot(sub(c, a), nin);
      if (w <= 1) continue; // el otro lado tiene que estar dentro, delante de este
      const t0 = Math.max(0, Math.min(dot(sub(c, a), u), dot(sub(d, a), u)));
      const t1 = Math.min(L, Math.max(dot(sub(c, a), u), dot(sub(d, a), u)));
      if (t1 - t0 < minOverlap) continue;
      if (!best || w < best.width) best = { width: w, at: add(add(a, mul(u, (t0 + t1) / 2)), mul(nin, w / 2)) };
    }
  }
  return best;
}

/** Polígonos convexos que se solapan (teorema del eje separador). */
function convexOverlap(p: Vec[], q: Vec[]): boolean {
  for (const poly of [p, q]) {
    for (let i = 0; i < poly.length; i++) {
      const e = sub(poly[(i + 1) % poly.length], poly[i]);
      const ax = { x: -e.y, y: e.x };
      let pMin = Infinity;
      let pMax = -Infinity;
      let qMin = Infinity;
      let qMax = -Infinity;
      for (const v of p) {
        const s = dot(v, ax);
        pMin = Math.min(pMin, s);
        pMax = Math.max(pMax, s);
      }
      for (const v of q) {
        const s = dot(v, ax);
        qMin = Math.min(qMin, s);
        qMax = Math.max(qMax, s);
      }
      if (pMax <= qMin + 1e-6 || qMax <= pMin + 1e-6) return false;
    }
  }
  return true;
}

/** Zonas que tiene que dejar libres una puerta: el barrido de las hojas o el carril de la corredera. */
export function doorClearance(plan: Plan, o: Opening): Vec[][] {
  const w = plan.walls[o.wallId];
  if (!w) return [];
  const f = wallFrame(plan, w);
  const h = w.thickness / 2;
  const s = o.offset - o.width / 2;
  const e = o.offset + o.width / 2;
  const ps = add(f.a, mul(f.u, s));
  const pe = add(f.a, mul(f.u, e));
  const nSide = mul(f.n, o.side);
  // Barrido de una hoja de radio r con bisagra en p que cierra hacia `toward`.
  const sweep = (p: Vec, toward: Vec, r: number): Vec[] => {
    const pts = [add(p, mul(nSide, h))];
    for (let i = 0; i <= 8; i++) {
      const t = (i / 8) * (Math.PI / 2);
      pts.push(add(p, add(mul(toward, Math.cos(t) * r), mul(nSide, Math.max(h, Math.sin(t) * r)))));
    }
    return pts;
  };
  const strip = (side: 1 | -1, depth: number): Vec[] => {
    const n = mul(f.n, side);
    const a = add(ps, mul(f.u, 3));
    const b = add(pe, mul(f.u, -3));
    return [add(a, mul(n, h)), add(b, mul(n, h)), add(b, mul(n, h + depth)), add(a, mul(n, h + depth))];
  };
  if (o.kind === 'abatible') {
    const [hinge, other] = o.hinge === 'a' ? [ps, pe] : [pe, ps];
    return [sweep(hinge, norm(sub(other, hinge)), o.width), strip((-o.side) as 1 | -1, 30)];
  }
  if (o.kind === 'doble') {
    return [sweep(ps, f.u, o.width / 2), sweep(pe, mul(f.u, -1), o.width / 2), strip((-o.side) as 1 | -1, 30)];
  }
  const out = [strip(1, 30), strip(-1, 30)];
  if (o.kind === 'corredera') {
    // La hoja corre por fuera del muro, del lado de apertura, hacia donde se recoge.
    const hingeP = o.hinge === 'a' ? ps : pe;
    const dir = o.hinge === 'a' ? mul(f.u, -1) : f.u;
    const end = add(hingeP, mul(dir, o.width));
    out.push([add(hingeP, mul(nSide, h)), add(end, mul(nSide, h)), add(end, mul(nSide, h + 5)), add(hingeP, mul(nSide, h + 5))]);
  }
  return out;
}

/** Rectángulo del mueble encogido un poco: tocar no cuenta. */
function furnitureShape(f: Plan['furniture'][string], shrink = 1.5): Vec[] {
  return furnitureCorners({ ...f, width: Math.max(1, f.width - 2 * shrink), depth: Math.max(1, f.depth - 2 * shrink) });
}

/** Polígono con su caja: si las cajas no se tocan, no hace falta la prueba de solape, que es cara. */
interface Boxed {
  poly: Vec[];
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function boxed(poly: Vec[]): Boxed {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of poly) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { poly, x0, y0, x1, y1 };
}

const boxedOverlap = (a: Boxed, b: Boxed): boolean =>
  a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1 && convexOverlap(a.poly, b.poly);

/**
 * Avisos del plano. `nameOf` da el nombre de un tipo de mueble (el modelo no carga el catálogo);
 * `inWall` dice si un tipo va a propósito dentro de un muro o en un paso (chimeneas de doble cara).
 * `ref` es el estado de partida: avisa si se quita o se mueve algo de la estructura que había en él.
 */
export function runChecks(
  plan: Plan,
  rules: CheckRules = DEFAULT_RULES,
  nameOf: (type: string) => string = () => 'Un mueble',
  inWall: (type: string) => boolean = () => false,
  ref: Plan | null = null,
): Issue[] {
  const out: Issue[] = [];
  const { rooms } = detectRooms(plan);
  const light = lightByRoom(plan, rooms);

  // Puertas estrechas.
  for (const o of Object.values(plan.openings)) {
    if (!DOOR_KINDS.includes(o.kind) || o.kind === 'paso') continue;
    const min = o.entry ? rules.entryMin : rules.doorMin;
    if (o.width + 1e-6 < min) {
      out.push({
        key: `puerta-${o.id}`,
        kind: 'puerta',
        level: 'aviso',
        title: o.entry ? 'Puerta de entrada estrecha' : 'Puerta estrecha',
        detail: `Hueco de ${n0(o.width)} cm; se recomienda al menos ${n0(min)} cm.`,
        at: openingCenter(plan, o),
        target: { openings: [o.id] },
      });
    }
  }

  for (const r of rooms) {
    if (r.use === 'exterior') continue;
    const type = roomType(r);
    const target = { room: r.labelAt };

    // Superficie mínima.
    const min = type === 'dormitorio' ? rules.bedroomMin : type === 'estar' ? rules.livingMin : type === 'cocina' ? rules.kitchenMin : type === 'baño' ? rules.bathMin : 0;
    if (min > 0 && r.area + 1e-6 < min) {
      out.push({
        key: `superficie-${r.key}`,
        kind: 'superficie',
        level: 'aviso',
        title: `${roomName(r)}: pequeña`,
        detail: `${n1(r.area)} m² útiles; para ${type === 'estar' ? 'un salón' : type === 'baño' ? 'un baño' : type === 'cocina' ? 'una cocina' : 'un dormitorio'} se suele pedir al menos ${n1(min)} m².`,
        at: r.labelAt,
        target,
      });
    }

    // Pasillos estrechos.
    if (type === 'pasillo') {
      const nw = narrowestWidth(r.inner);
      if (nw && nw.width + 1e-6 < rules.corridorMin) {
        out.push({
          key: `pasillo-${r.key}`,
          kind: 'pasillo',
          level: 'aviso',
          title: `${roomName(r)}: estrecho`,
          detail: `${n0(nw.width)} cm de paso libre; se recomienda al menos ${n0(rules.corridorMin)} cm.`,
          at: nw.at,
          target,
        });
      }
    }

    // Luz y ventilación natural de las vivideras.
    if (livable(r)) {
      const { glass, area, shared } = light.get(r.key)!;
      const pct = area > 0 ? (glass / area) * 100 : 0;
      if (glass === 0) {
        out.push({
          key: `ventana-${r.key}`,
          kind: 'ventana',
          level: 'aviso',
          title: `${roomName(r)}: sin ventana`,
          detail: 'Una estancia vividera necesita luz y ventilación natural: una ventana o balconera al exterior.',
          at: r.labelAt,
          target,
        });
      } else if (pct + 1e-6 < rules.lightPct) {
        out.push({
          key: `luz-${r.key}`,
          kind: 'luz',
          level: 'nota',
          title: `${roomName(r)}: poca luz natural`,
          detail: `Ventanas de ${n1(glass)} m², el ${n0(pct)} % de la superficie${shared ? ' (con las estancias abiertas a ella)' : ''}; se suele pedir al menos el ${n0(rules.lightPct)} %.`,
          at: r.labelAt,
          target,
        });
      }
    }
  }

  out.push(...structureIssues(plan, rules, nameOf, ref));

  if (rules.furniture) {
    // Los habitantes no cuentan: se sientan en los sofás, se tumban en las camas y pasan por las puertas.
    const furniture = Object.values(plan.furniture).filter((f) => !isFigureType(f.type));
    const shapes = new Map(furniture.map((f) => [f.id, boxed(furnitureShape(f))]));
    // Muebles que tapan una puerta (los colgados por encima del dintel no).
    for (const o of Object.values(plan.openings)) {
      if (!DOOR_KINDS.includes(o.kind)) continue;
      const zones = doorClearance(plan, o).map(boxed);
      for (const f of furniture) {
        if (f.elevation >= o.head || (o.kind === 'paso' && inWall(f.type))) continue;
        const shape = shapes.get(f.id)!;
        if (zones.some((z) => boxedOverlap(z, shape))) {
          out.push({
            key: `mueble-puerta-${o.id}-${f.id}`,
            kind: 'mueble-puerta',
            level: 'aviso',
            title: o.kind === 'paso' ? 'Mueble en un paso' : 'Mueble que tapa una puerta',
            detail: `${f.label || nameOf(f.type)} está en el ${o.kind === 'abatible' || o.kind === 'doble' ? 'barrido de la hoja o en el paso' : 'paso'} de la puerta.`,
            at: { x: f.x, y: f.y },
            target: { furniture: [f.id] },
          });
        }
      }
    }
    // Muebles que atraviesan un muro (los huecos no cuentan: ya avisa lo de las puertas).
    const segs = solidSegments(plan).map((g) => {
      const u = norm(sub(g.b, g.a));
      const n = { x: -u.y, y: u.x };
      const h = g.thickness / 2;
      return boxed([add(g.a, mul(n, h)), add(g.b, mul(n, h)), add(g.b, mul(n, -h)), add(g.a, mul(n, -h))]);
    });
    for (const f of furniture) {
      if (inWall(f.type)) continue;
      const shape = boxed(furnitureShape(f, 2));
      const hit = segs.some((g) => boxedOverlap(g, shape));
      if (hit) {
        out.push({
          key: `mueble-muro-${f.id}`,
          kind: 'mueble-muro',
          level: 'nota',
          title: 'Mueble dentro de un muro',
          detail: `${f.label || nameOf(f.type)} se mete en un muro o un tabique.`,
          at: { x: f.x, y: f.y },
          target: { furniture: [f.id] },
        });
      }
    }
  }

  return out;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Rectángulo del hueco en planta, a todo el grueso del muro y encogido un poco por los lados. */
function openingShape(plan: Plan, o: Opening): Vec[] | null {
  const w = plan.walls[o.wallId];
  if (!w) return null;
  const f = wallFrame(plan, w);
  const [s0, e0] = openingRange(o);
  const s = Math.max(0, s0) + 1;
  const e = Math.min(f.length, e0) - 1;
  if (e - s < 1) return null;
  const h = w.thickness / 2 + 1;
  const a = add(f.a, mul(f.u, s));
  const b = add(f.a, mul(f.u, e));
  return [add(a, mul(f.n, h)), add(b, mul(f.n, h)), add(b, mul(f.n, -h)), add(a, mul(f.n, -h))];
}

/** Avisos de la estructura. */
function structureIssues(plan: Plan, rules: CheckRules, nameOf: (type: string) => string, ref: Plan | null): Issue[] {
  const out: Issue[] = [];
  const items = Object.values(plan.structure);
  const H = ceilingHeight(plan);
  const shapes = new Map(items.map((e) => [e.id, structureFootprint(e)]));
  const at = (e: { x: number; y: number }) => ({ x: e.x, y: e.y });

  for (const o of Object.values(plan.openings)) {
    // Pilares, bajantes y patinillos en el barrido o en el paso de una puerta.
    if (DOOR_KINDS.includes(o.kind)) {
      const zones = doorClearance(plan, o);
      for (const e of items) {
        if (!onFloor(e) || !zones.some((z) => convexOverlap(z, shapes.get(e.id)!))) continue;
        out.push({
          key: `estructura-puerta-${o.id}-${e.id}`,
          kind: 'estructura-puerta',
          level: 'aviso',
          title: `${cap(structureWords(e).noun)} en el paso de una puerta`,
          detail: `${structureName(e)} está en el ${o.kind === 'abatible' || o.kind === 'doble' ? 'barrido de la hoja o en el paso' : 'paso'} de la puerta: no se puede mover, hay que mover la puerta o cambiar su giro.`,
          at: at(e),
          target: { structure: [e.id] },
        });
      }
    }
    // Vigas que bajan más que el dintel de un hueco que cruzan.
    const shape = openingShape(plan, o);
    const wall = plan.walls[o.wallId];
    if (!shape || !wall) continue;
    for (const e of items) {
      if (e.kind !== 'viga') continue;
      const bottom = Math.min(wall.height, H) - (e.drop ?? 30);
      if (bottom + 0.5 >= o.head || !convexOverlap(shape, shapes.get(e.id)!)) continue;
      out.push({
        key: `viga-hueco-${o.id}-${e.id}`,
        kind: 'viga-hueco',
        level: 'aviso',
        title: `Viga por debajo de ${DOOR_KINDS.includes(o.kind) ? 'una puerta' : 'una ventana'}`,
        detail: `La viga baja hasta ${n0(bottom)} cm y el hueco llega a ${n0(o.head)} cm: hay que bajar el dintel o mover el hueco.`,
        at: openingCenter(plan, o),
        target: { structure: [e.id] },
      });
    }
  }

  // Muebles que se meten en un pilar o chocan con una viga (los muebles altos y los colgados).
  if (rules.furniture) {
    for (const f of Object.values(plan.furniture)) {
      if (isFigureType(f.type)) continue;
      const shape = furnitureShape(f);
      for (const e of items) {
        if (!onFloor(e) && f.elevation + f.height <= H - (e.drop ?? 30) + 0.5) continue;
        if (!convexOverlap(shape, shapes.get(e.id)!)) continue;
        const beam = !onFloor(e);
        out.push({
          key: `mueble-estructura-${f.id}-${e.id}`,
          kind: 'mueble-estructura',
          level: 'nota',
          title: beam ? 'Mueble que choca con una viga' : `Mueble dentro de ${structureWords(e).a}`,
          detail: beam
            ? `${f.label || nameOf(f.type)} llega a ${n0(f.elevation + f.height)} cm y la viga baja hasta ${n0(H - (e.drop ?? 30))} cm.`
            : `${f.label || nameOf(f.type)} se mete en ${structureWords(e).the} (${structureName(e)}).`,
          at: { x: f.x, y: f.y },
          target: { furniture: [f.id] },
        });
      }
    }
  }

  // Lo que había en el estado de partida y ya no está, o se ha movido.
  if (ref) {
    for (const e of Object.values(ref.structure)) {
      const now = plan.structure[e.id];
      const moved = now && (Math.hypot(now.x - e.x, now.y - e.y) > 1 || Math.abs(now.width - e.width) > 1 || Math.abs(now.depth - e.depth) > 1);
      if (now && !moved) continue;
      const w = structureWords(e);
      const pipe = e.kind === 'bajante' || e.kind === 'patinillo';
      out.push({
        key: `estructura-cambiada-${e.id}`,
        kind: 'estructura-cambiada',
        level: 'aviso',
        title: `${cap(w.noun)} ${w.done(now ? 'movido' : 'quitado')}`,
        detail: pipe
          ? `${cap(w.the)} es una instalación del edificio (comunitaria): no se suele poder ${now ? 'mover' : 'quitar'}.`
          : `${cap(w.the)} es estructura del edificio: ${now ? 'moverl' : 'quitarl'}${e.kind === 'viga' ? 'a' : 'o'} necesita proyecto de un técnico y licencia.`,
        at: now ? at(now) : at(e),
        target: { structure: now ? [now.id] : [] },
      });
    }
  }
  return out;
}

/**
 * Ventanas al exterior (m²) y superficie de cada estancia, sumando las de las estancias abiertas a
 * ella: las unidas por muros de tipo separación (salón y cocina abiertos) comparten la luz.
 */
function lightByRoom(plan: Plan, rooms: Room[]): Map<string, { glass: number; area: number; shared: boolean }> {
  const wallsOf = rooms.map((r) => new Set(r.nodes.map((_, i) => wallBetween(plan, r.nodes[i], r.nodes[(i + 1) % r.nodes.length])).filter((x): x is Id => !!x)));
  const parent = rooms.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      if ([...wallsOf[i]].some((id) => wallsOf[j].has(id) && plan.walls[id]?.kind === 'separacion')) parent[find(i)] = find(j);
    }
  }
  const glassOf = (i: number) => {
    let g = 0;
    for (const o of Object.values(plan.openings)) {
      if (!wallsOf[i].has(o.wallId)) continue;
      const glazed = o.kind === 'ventana' || o.kind === 'balconera' || (o.kind === 'doble' && o.exterior);
      if (glazed && opensToOutside(plan, o.wallId, o.offset)) g += (o.width * (o.head - o.sill)) / 10000;
    }
    return g;
  };
  const groups = new Map<number, { glass: number; area: number; n: number }>();
  rooms.forEach((r, i) => {
    const g = groups.get(find(i)) ?? { glass: 0, area: 0, n: 0 };
    g.glass += glassOf(i);
    g.area += r.area;
    g.n++;
    groups.set(find(i), g);
  });
  const out = new Map<string, { glass: number; area: number; shared: boolean }>();
  rooms.forEach((r, i) => {
    const g = groups.get(find(i))!;
    out.set(r.key, { glass: g.glass, area: g.area, shared: g.n > 1 });
  });
  return out;
}

function wallBetween(plan: Plan, a: Id, b: Id): Id | null {
  for (const w of Object.values(plan.walls)) if ((w.a === a && w.b === b) || (w.a === b && w.b === a)) return w.id;
  return null;
}

export function sanitizeRules(raw: unknown): CheckRules {
  const r = { ...DEFAULT_RULES };
  if (!raw || typeof raw !== 'object') return r;
  const o = raw as Record<string, unknown>;
  for (const k of Object.keys(DEFAULT_RULES) as (keyof CheckRules)[]) {
    const v = o[k];
    if (k === 'furniture') {
      if (typeof v === 'boolean') r.furniture = v;
    } else if (typeof v === 'number' && Number.isFinite(v) && v >= 0) r[k] = v;
  }
  return r;
}

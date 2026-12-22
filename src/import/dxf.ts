// Lectura de ficheros DXF (de texto) de CAD: líneas, polilíneas (con arcos), arcos, círculos,
// elipses, splines, sólidos y bloques insertados (con traslado, giro, escala y anidados). Las cotas
// y los textos no se leen. El resultado son tramos rectos (las curvas, en trozos marcados) por capa.
// De ahí sale la imagen de fondo y las líneas para detectar los muros; la escala viene del fichero.

import type { VectorData } from './detect/detect';
import { SEG_CURVE, SEG_FILL, SEG_NOWALL, SEG_PILLAR } from './detect/detect';

export type DxfUnit = 'mm' | 'cm' | 'm' | 'in' | 'ft';

/** Centímetros por unidad del dibujo. */
export const UNIT_CM: Record<DxfUnit, number> = { mm: 0.1, cm: 1, m: 100, in: 2.54, ft: 30.48 };
export const UNIT_LABEL: Record<DxfUnit, string> = { mm: 'milímetros', cm: 'centímetros', m: 'metros', in: 'pulgadas', ft: 'pies' };
const INSUNITS: Record<number, DxfUnit> = { 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm' };

export interface DxfLayer {
  name: string;
  /** Tramos de la capa. */
  count: number;
  /** Apagada o congelada en el fichero. */
  off: boolean;
}

export interface DxfDrawing {
  /** Unidades que declara el fichero ($INSUNITS), si las declara. */
  units: DxfUnit | null;
  layers: DxfLayer[];
  /** Tramos en unidades del dibujo (y hacia arriba): x1, y1, x2, y2. */
  segs: number[];
  /** Capa (índice en layers) y marcas de cada tramo. */
  segLayer: number[];
  segFlags: number[];
  /** Rellenos (sólidos): cuatro esquinas x, y y su capa. */
  fills: { pts: number[]; layer: number }[];
}

type Pair = [number, string];
interface Entity {
  type: string;
  pairs: Pair[];
}
/** Transformación afín: (x, y) → (a·x + c·y + e, b·x + d·y + f). */
type M = [number, number, number, number, number, number];

const IDENT: M = [1, 0, 0, 1, 0, 0];
const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

/** Texto de un DXF: UTF-8 si lo es; si no, Windows-1252 (DXF antiguos en español). */
export function decodeDxf(buf: ArrayBuffer): string {
  const head = new TextDecoder('latin1').decode(buf.slice(0, 22));
  if (head.startsWith('AutoCAD Binary DXF')) throw new Error('Es un DXF binario. Guárdalo como DXF de texto (ASCII) desde tu programa de CAD.');
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

function readPairs(text: string): Pair[] {
  const lines = text.split(/\r\n|\r|\n/);
  const out: Pair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i].trim(), 10);
    if (Number.isNaN(code)) {
      // Línea suelta (ficheros mal formados): se busca de nuevo el ritmo código / valor.
      i -= 1;
      continue;
    }
    out.push([code, lines[i + 1].trim()]);
  }
  return out;
}

/** Agrupa los pares en entidades (cada una empieza con un código 0). */
function entities(pairs: Pair[], from: number, until: (p: Pair) => boolean): { list: Entity[]; end: number } {
  const list: Entity[] = [];
  let i = from;
  while (i < pairs.length) {
    const p = pairs[i];
    if (p[0] === 0 && until(p)) break;
    if (p[0] === 0) {
      const e: Entity = { type: p[1], pairs: [] };
      i++;
      while (i < pairs.length && pairs[i][0] !== 0) e.pairs.push(pairs[i++]);
      list.push(e);
    } else i++;
  }
  return { list, end: i };
}

const num = (e: Entity, code: number, def = 0): number => {
  const p = e.pairs.find((q) => q[0] === code);
  const v = p ? parseFloat(p[1]) : NaN;
  return Number.isFinite(v) ? v : def;
};
const str = (e: Entity, code: number, def = ''): string => e.pairs.find((q) => q[0] === code)?.[1] ?? def;
const all = (e: Entity, code: number): number[] => e.pairs.filter((q) => q[0] === code).map((q) => parseFloat(q[1]));

export function parseDxf(text: string): DxfDrawing {
  const pairs = readPairs(text);
  let units: DxfUnit | null = null;
  const layerOff = new Map<string, boolean>();
  const blocks = new Map<string, { base: [number, number]; ents: Entity[] }>();
  let modelEntities: Entity[] = [];

  let i = 0;
  while (i < pairs.length) {
    const p = pairs[i];
    if (p[0] === 0 && p[1] === 'SECTION') {
      const name = pairs[i + 1]?.[1];
      i += 2;
      if (name === 'HEADER') {
        while (i < pairs.length && !(pairs[i][0] === 0 && pairs[i][1] === 'ENDSEC')) {
          if (pairs[i][0] === 9 && pairs[i][1] === '$INSUNITS') {
            const v = pairs[i + 1];
            if (v && v[0] === 70) units = INSUNITS[parseInt(v[1], 10)] ?? null;
          }
          i++;
        }
      } else if (name === 'TABLES') {
        const { list, end } = entities(pairs, i, (q) => q[1] === 'ENDSEC');
        for (const e of list) {
          if (e.type !== 'LAYER') continue;
          const nm = str(e, 2);
          if (nm) layerOff.set(nm, num(e, 62, 7) < 0 || (num(e, 70, 0) & 1) === 1);
        }
        i = end;
      } else if (name === 'BLOCKS') {
        const { list, end } = entities(pairs, i, (q) => q[1] === 'ENDSEC');
        let cur: { name: string; base: [number, number]; ents: Entity[] } | null = null;
        for (const e of list) {
          if (e.type === 'BLOCK') cur = { name: str(e, 2), base: [num(e, 10), num(e, 20)], ents: [] };
          else if (e.type === 'ENDBLK') {
            if (cur) blocks.set(cur.name, { base: cur.base, ents: cur.ents });
            cur = null;
          } else cur?.ents.push(e);
        }
        i = end;
      } else if (name === 'ENTITIES') {
        const { list, end } = entities(pairs, i, (q) => q[1] === 'ENDSEC');
        modelEntities = list;
        i = end;
      } else {
        while (i < pairs.length && !(pairs[i][0] === 0 && pairs[i][1] === 'ENDSEC')) i++;
      }
    }
    i++;
  }

  const layers: DxfLayer[] = [];
  const layerIndex = new Map<string, number>();
  const layerOf = (name: string): number => {
    let k = layerIndex.get(name);
    if (k === undefined) {
      k = layers.length;
      layerIndex.set(name, k);
      layers.push({ name, count: 0, off: layerOff.get(name) ?? false });
    }
    return k;
  };
  const segs: number[] = [];
  const segLayer: number[] = [];
  const segFlags: number[] = [];
  const fills: DxfDrawing['fills'] = [];

  const emit = (m: M, layer: number, flags: number, x1: number, y1: number, x2: number, y2: number) => {
    const X1 = m[0] * x1 + m[2] * y1 + m[4];
    const Y1 = m[1] * x1 + m[3] * y1 + m[5];
    const X2 = m[0] * x2 + m[2] * y2 + m[4];
    const Y2 = m[1] * x2 + m[3] * y2 + m[5];
    if (!Number.isFinite(X1 + Y1 + X2 + Y2) || (X1 === X2 && Y1 === Y2)) return;
    segs.push(X1, Y1, X2, Y2);
    segLayer.push(layer);
    segFlags.push(flags);
    layers[layer].count++;
  };
  /** Arco de a0 a a1 (radianes, en sentido contrario a las agujas del reloj), en trozos. */
  const arc = (m: M, layer: number, cx: number, cy: number, r: number, a0: number, a1: number) => {
    let sweep = a1 - a0;
    while (sweep <= 0) sweep += Math.PI * 2;
    const n = Math.max(4, Math.ceil(sweep / (Math.PI / 24)));
    let px = cx + r * Math.cos(a0);
    let py = cy + r * Math.sin(a0);
    for (let k = 1; k <= n; k++) {
      const a = a0 + (sweep * k) / n;
      const x = cx + r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      emit(m, layer, SEG_CURVE, px, py, x, y);
      px = x;
      py = y;
    }
  };
  /** Tramo de polilínea con abultamiento (bulge): 0 recto; si no, un arco. */
  const bulgeSeg = (m: M, layer: number, x1: number, y1: number, x2: number, y2: number, bulge: number) => {
    if (Math.abs(bulge) < 1e-9) {
      emit(m, layer, 0, x1, y1, x2, y2);
      return;
    }
    const theta = 4 * Math.atan(bulge);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const chord = Math.hypot(dx, dy);
    const r = chord / (2 * Math.sin(Math.abs(theta) / 2));
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const h = Math.sqrt(Math.max(0, r * r - (chord / 2) ** 2));
    const s = bulge > 0 ? 1 : -1;
    // Centro a la izquierda del sentido de avance si el arco va en sentido contrario a las agujas.
    const big = Math.abs(theta) > Math.PI;
    const k = (big ? -1 : 1) * s;
    const cx = mx - (dy / chord) * h * k;
    const cy = my + (dx / chord) * h * k;
    const a1 = Math.atan2(y1 - cy, x1 - cx);
    const a2 = Math.atan2(y2 - cy, x2 - cx);
    if (bulge > 0) arc(m, layer, cx, cy, r, a1, a2);
    else arc(m, layer, cx, cy, r, a2, a1);
  };

  const draw = (list: Entity[], m: M, inherit: string | null, depth: number) => {
    let poly: { layer: number; closed: boolean; pts: [number, number, number][]; m: M } | null = null;
    const endPoly = () => {
      if (!poly) return;
      const { pts, closed, layer, m: pm } = poly;
      for (let k = 0; k + 1 < pts.length; k++) bulgeSeg(pm, layer, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], pts[k][2]);
      if (closed && pts.length > 2) bulgeSeg(pm, layer, pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], pts[pts.length - 1][2]);
      poly = null;
    };
    for (const e of list) {
      if (num(e, 67, 0) === 1) continue; // espacio papel
      let ln = str(e, 8, '0');
      if (ln === '0' && inherit) ln = inherit;
      // Sistema de coordenadas del objeto: con la extrusión hacia abajo, el dibujo está reflejado.
      const ocs: M = num(e, 230, 1) < 0 ? mul(m, [-1, 0, 0, 1, 0, 0]) : m;
      switch (e.type) {
        case 'LINE':
          emit(m, layerOf(ln), 0, num(e, 10), num(e, 20), num(e, 11), num(e, 21));
          break;
        case 'LWPOLYLINE': {
          // Vértices en orden: 10, 20 y, opcional, 42 (abultamiento).
          const pts: [number, number, number][] = [];
          for (const [code, v] of e.pairs) {
            if (code === 10) pts.push([parseFloat(v), 0, 0]);
            else if (code === 20 && pts.length) pts[pts.length - 1][1] = parseFloat(v);
            else if (code === 42 && pts.length) pts[pts.length - 1][2] = parseFloat(v) || 0;
          }
          const layer = layerOf(ln);
          for (let k = 0; k + 1 < pts.length; k++) bulgeSeg(ocs, layer, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], pts[k][2]);
          if ((num(e, 70, 0) & 1) === 1 && pts.length > 2) bulgeSeg(ocs, layer, pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], pts[pts.length - 1][2]);
          break;
        }
        case 'POLYLINE': {
          endPoly();
          const flags = num(e, 70, 0);
          if (flags & (16 | 64)) break; // mallas 3D
          poly = { layer: layerOf(ln), closed: (flags & 1) === 1, pts: [], m: ocs };
          break;
        }
        case 'VERTEX':
          if (poly && !(num(e, 70, 0) & 16)) poly.pts.push([num(e, 10), num(e, 20), num(e, 42)]);
          break;
        case 'SEQEND':
          endPoly();
          break;
        case 'ARC':
          arc(ocs, layerOf(ln), num(e, 10), num(e, 20), num(e, 40), (num(e, 50) * Math.PI) / 180, (num(e, 51) * Math.PI) / 180);
          break;
        case 'CIRCLE':
          arc(ocs, layerOf(ln), num(e, 10), num(e, 20), num(e, 40), 0, Math.PI * 2);
          break;
        case 'ELLIPSE': {
          const cx = num(e, 10);
          const cy = num(e, 20);
          const mx = num(e, 11);
          const my = num(e, 21);
          const ratio = num(e, 40, 1);
          let t0 = num(e, 41, 0);
          let t1 = num(e, 42, Math.PI * 2);
          if (t1 <= t0) t1 += Math.PI * 2;
          const n = Math.max(8, Math.ceil((t1 - t0) / (Math.PI / 24)));
          const layer = layerOf(ln);
          const at = (t: number): [number, number] => [cx + Math.cos(t) * mx - Math.sin(t) * my * ratio, cy + Math.cos(t) * my + Math.sin(t) * mx * ratio];
          let [px, py] = at(t0);
          for (let k = 1; k <= n; k++) {
            const [x, y] = at(t0 + ((t1 - t0) * k) / n);
            emit(ocs, layer, SEG_CURVE, px, py, x, y);
            px = x;
            py = y;
          }
          break;
        }
        case 'SPLINE': {
          // Aproximación: por los puntos de ajuste si los hay; si no, por los de control.
          const fx = all(e, 11);
          const fy = all(e, 21);
          const xs = fx.length >= 2 ? fx : all(e, 10);
          const ys = fx.length >= 2 ? fy : all(e, 20);
          const layer = layerOf(ln);
          for (let k = 0; k + 1 < Math.min(xs.length, ys.length); k++) emit(m, layer, SEG_CURVE, xs[k], ys[k], xs[k + 1], ys[k + 1]);
          break;
        }
        case 'SOLID':
        case 'TRACE': {
          // Orden de las esquinas en DXF: 1, 2, 4, 3.
          const q = [num(e, 10), num(e, 20), num(e, 11), num(e, 21), num(e, 13, num(e, 12)), num(e, 23, num(e, 22)), num(e, 12), num(e, 22)];
          const layer = layerOf(ln);
          const pts: number[] = [];
          for (let k = 0; k < 4; k++) {
            const x = q[k * 2];
            const y = q[k * 2 + 1];
            pts.push(ocs[0] * x + ocs[2] * y + ocs[4], ocs[1] * x + ocs[3] * y + ocs[5]);
          }
          fills.push({ pts, layer });
          for (let k = 0; k < 4; k++) {
            const n = (k + 1) % 4;
            emit(ocs, layer, SEG_FILL, q[k * 2], q[k * 2 + 1], q[n * 2], q[n * 2 + 1]);
          }
          break;
        }
        case 'INSERT': {
          const b = blocks.get(str(e, 2));
          if (!b || depth > 8) break;
          const sx = num(e, 41, 1);
          const sy = num(e, 42, 1);
          const rot = (num(e, 50, 0) * Math.PI) / 180;
          const cols = Math.max(1, num(e, 70, 1));
          const rows = Math.max(1, num(e, 71, 1));
          const dc = num(e, 44, 0);
          const dr = num(e, 45, 0);
          const c = Math.cos(rot);
          const s = Math.sin(rot);
          for (let r = 0; r < Math.min(rows, 50); r++) {
            for (let k = 0; k < Math.min(cols, 50); k++) {
              // Punto de inserción (con la matriz de copias girada) · giro · escala · menos el punto base.
              const ox = num(e, 10) + c * k * dc - s * r * dr;
              const oy = num(e, 20) + s * k * dc + c * r * dr;
              const t: M = mul([c * sx, s * sx, -s * sy, c * sy, ox, oy], [1, 0, 0, 1, -b.base[0], -b.base[1]]);
              draw(b.ents, mul(ocs, t), ln, depth + 1);
            }
          }
          break;
        }
        default:
          break; // DIMENSION, TEXT, MTEXT, HATCH, POINT…: no se dibujan
      }
    }
    endPoly();
  };
  draw(modelEntities, IDENT, null, 0);
  return { units, layers, segs, segLayer, segFlags, fills };
}

/** Capas que se ven y capas de muros que se proponen al importar. */
export function defaultLayers(d: DxfDrawing): { visible: Set<number>; walls: Set<number> } {
  const visible = new Set<number>();
  d.layers.forEach((l, i) => {
    if (!l.off && l.count > 0 && !NOISE_LAYER.test(l.name)) visible.add(i);
  });
  const named = [...visible].filter((i) => WALL_LAYER.test(d.layers[i].name));
  return { visible, walls: new Set(named.length ? named : visible) };
}

/** Unidades probables por el tamaño del dibujo (un piso mide unos metros). */
export function guessUnits(d: DxfDrawing): DxfUnit {
  if (d.units) return d.units;
  const ext = extents(d, null);
  if (!ext) return 'mm';
  const span = Math.max(ext.maxX - ext.minX, ext.maxY - ext.minY);
  if (span > 3000) return 'mm';
  if (span > 150) return 'cm';
  return 'm';
}

/** Capas que por el nombre son de muros. */
export const WALL_LAYER = /muro|wall|tabiq|fachad|cerram|estruct|pilar|partic/i;

/** Capas de pilares: sus contornos cerrados pasan al plano como pilares, no como muros. */
export const PILLAR_LAYER = /pilar|column|soporte/i;

/** Capas que se suelen apagar para detectar muros (cotas, textos, muebles, tramas, ejes). */
export const NOISE_LAYER = /cota|dim|text|txt|rotul|mobil|mueble|amueb|furn|sanit|hatch|trama|sombr|eje|grid|rejil|anota|title|cajet/i;

/**
 * Extremos del dibujo sin los objetos sueltos muy alejados (es frecuente un bloque olvidado en el
 * origen o una cota perdida): se toma el núcleo (del 2 % al 98 % de los tramos) y se descarta lo
 * que está a más de una vez su tamaño.
 */
export function extents(d: DxfDrawing, layers: Set<number> | null): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let k = 0; k < d.segLayer.length; k++) {
    if (layers && !layers.has(d.segLayer[k])) continue;
    xs.push((d.segs[k * 4] + d.segs[k * 4 + 2]) / 2);
    ys.push((d.segs[k * 4 + 1] + d.segs[k * 4 + 3]) / 2);
  }
  if (!xs.length) return null;
  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);
  const q = (v: number[], f: number) => v[Math.min(v.length - 1, Math.max(0, Math.round(f * (v.length - 1))))];
  let minX = q(xs, 0.02);
  let maxX = q(xs, 0.98);
  let minY = q(ys, 0.02);
  let maxY = q(ys, 0.98);
  const span = Math.max(maxX - minX, maxY - minY, 1e-6);
  const mx = span;
  const my = span;
  const inside = (x: number, y: number) => x >= minX - mx && x <= maxX + mx && y >= minY - my && y <= maxY + my;
  let a = Infinity;
  let b = Infinity;
  let c = -Infinity;
  let e = -Infinity;
  for (let k = 0; k < d.segLayer.length; k++) {
    if (layers && !layers.has(d.segLayer[k])) continue;
    const x1 = d.segs[k * 4];
    const y1 = d.segs[k * 4 + 1];
    const x2 = d.segs[k * 4 + 2];
    const y2 = d.segs[k * 4 + 3];
    if (!inside((x1 + x2) / 2, (y1 + y2) / 2)) continue;
    a = Math.min(a, x1, x2);
    b = Math.min(b, y1, y2);
    c = Math.max(c, x1, x2);
    e = Math.max(e, y1, y2);
  }
  [minX, minY, maxX, maxY] = [a, b, c, e];
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

export interface DxfImage {
  vector: VectorData;
  cmPerPx: number;
  /** Rellenos en píxeles de la imagen, para dibujarlos. */
  fills: number[][];
}

/** Medida mayor de la imagen de fondo que se genera. */
const DXF_TARGET_PX = 4000;
const PAD = 20;

/**
 * Líneas de las capas elegidas en píxeles de la imagen de fondo (y hacia abajo), con su escala.
 * walls: capas cuyas líneas pueden formar muros (las demás solo sirven para ver puertas y ventanas).
 */
export function dxfImage(d: DxfDrawing, layers: Set<number>, unit: DxfUnit, walls: Set<number> = layers): DxfImage | null {
  const ext = extents(d, layers);
  if (!ext) return null;
  const k = UNIT_CM[unit];
  const wcm = Math.max(1, (ext.maxX - ext.minX) * k);
  const hcm = Math.max(1, (ext.maxY - ext.minY) * k);
  const ppc = Math.min(2, (DXF_TARGET_PX - 2 * PAD) / Math.max(wcm, hcm));
  const width = Math.ceil(wcm * ppc) + 2 * PAD;
  const height = Math.ceil(hcm * ppc) + 2 * PAD;
  const X = (x: number) => Math.round(((x - ext.minX) * k * ppc + PAD) * 10) / 10;
  const Y = (y: number) => Math.round(((ext.maxY - y) * k * ppc + PAD) * 10) / 10;
  const inside = (x: number, y: number) => x >= -PAD && x <= width + PAD && y >= -PAD && y <= height + PAD;
  const segs: number[] = [];
  const pillarLayer = d.layers.map((l) => PILLAR_LAYER.test(l.name));
  for (let i = 0; i < d.segLayer.length; i++) {
    if (!layers.has(d.segLayer[i])) continue;
    const x1 = X(d.segs[i * 4]);
    const y1 = Y(d.segs[i * 4 + 1]);
    const x2 = X(d.segs[i * 4 + 2]);
    const y2 = Y(d.segs[i * 4 + 3]);
    if (!inside((x1 + x2) / 2, (y1 + y2) / 2)) continue;
    const pillar = pillarLayer[d.segLayer[i]] ? SEG_PILLAR | SEG_NOWALL : 0;
    segs.push(x1, y1, x2, y2, 0, d.segFlags[i] | pillar | (walls.has(d.segLayer[i]) ? 0 : SEG_NOWALL));
  }
  const fills = d.fills.filter((f) => layers.has(f.layer)).map((f) => f.pts.map((v, j) => (j % 2 === 0 ? X(v) : Y(v))));
  return { vector: { format: 1, kind: 'dxf', width, height, segs }, cmPerPx: 1 / ppc, fills };
}

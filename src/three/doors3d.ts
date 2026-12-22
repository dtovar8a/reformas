// Puertas en 3D: cada hoja con su diseño (ranuras, plafones, cristal, tablas…), en la posición que
// tenga (abierta, entreabierta o cerrada), con su manilla en las dos caras y el tapajuntas alrededor
// del hueco. Todo en piezas del plano, sin Three.js (ver model3d.ts).

import type { Fin } from '../furniture/parts';
import type { DoorLookFull } from '../model/doors';
import { add, mul } from '../model/geometry';
import type { DoorHandle, HandleFinish, Id, Vec } from '../model/types';
import type { Box, FurniturePart, Leaf } from './model3d';

/** Grueso de una hoja de puerta. */
export const LEAF = 4;
/** Grueso del vidrio de las ventanas y de las hojas acristaladas exteriores. */
export const PANE = 2;
/** Marco de las hojas acristaladas exteriores. */
export const FRAME = 6;
/** Ancho y grueso del tapajuntas. */
const TRIM = 7;
const TRIM_T = 1.2;
/** Altura del centro de la manilla. */
const HANDLE_Z = 102;

/** Diseño de una hoja: los de las puertas y el de la doble exterior acristalada. */
export type LeafStyle = DoorLookFull['style'] | 'exterior';

/**
 * Hoja en su sitio: `o` es la arista de las bisagras (o la de atrás de una corredera) a ras de suelo,
 * por la cara de delante; `ax` va a lo largo de la hoja y `an` es la normal de la cara de delante. La
 * hoja ocupa de 0 a `length` en `ax` y de −LEAF a 0 en `an`.
 */
export interface LeafFrame {
  o: Vec;
  ax: Vec;
  an: Vec;
  length: number;
  height: number;
}

export interface DoorOut {
  leaves: Leaf[];
  hardware: FurniturePart[];
}

interface Ctx extends DoorOut {
  openingId: Id;
  entry: boolean;
  /** Color de la hoja, con los acabados. */
  color?: string;
  withFinishes: boolean;
  /** Lo que se ve de la hoja a lo largo (la empotrada asoma solo lo que sale del muro) y hasta dónde sube. */
  sMin: number;
  sMax: number;
  zMax: number;
}

const HANDLE_FIN: Record<HandleFinish, Fin> = { inox: 'steel', negro: 'blackMetal', laton: 'brass', cromo: 'chrome' };

/** Hoja con su diseño y su manilla. `faces` dice en qué caras va la manilla (la corredera, solo por fuera). */
export function doorLeaf(
  out: DoorOut,
  F: LeafFrame,
  style: LeafStyle,
  look: Pick<DoorLookFull, 'handle' | 'handleFinish'>,
  opts: { openingId: Id; entry: boolean; color?: string; withFinishes: boolean; zMax: number; sMin?: number; handleFaces?: { front: DoorHandle; back: DoorHandle } },
): void {
  const ctx: Ctx = { ...out, ...opts, sMin: opts.sMin ?? 0, sMax: F.length };
  if (ctx.sMax - ctx.sMin < 0.5 || ctx.zMax < 0.5) return;
  leafStyle(ctx, F, F.height < 40 || F.length < 20 ? 'lisa' : style);
  const faces = opts.handleFaces ?? { front: look.handle, back: look.handle };
  const fin = HANDLE_FIN[look.handleFinish];
  const at = style === 'exterior' ? F.length - Math.min(FRAME, F.length / 4) / 2 : F.length - 6;
  if (at > ctx.sMin && at < ctx.sMax) {
    handle(ctx, F, faces.front, 1, at, fin);
    handle(ctx, F, faces.back, -1, at, fin);
  }
}

/** Tapajuntas en las dos caras del muro: dos jambas y el cabecero, del color de la puerta. */
export function doorTrim(
  out: DoorOut,
  wall: { a: Vec; u: Vec; n: Vec; length: number; thickness: number },
  s: number,
  e: number,
  head: number,
  opts: { openingId: Id; entry: boolean; color?: string; zMax: number },
): void {
  const top = Math.min(head + TRIM, opts.zMax);
  for (const side of [1, -1]) {
    const off = side * (wall.thickness / 2 + TRIM_T / 2);
    const piece = (s0: number, s1: number, z0: number, z1: number) => {
      const a = Math.max(0, s0);
      const b = Math.min(wall.length, s1);
      if (b - a < 0.5 || z1 - z0 < 0.5) return;
      out.leaves.push({
        c: add(add(wall.a, mul(wall.u, (a + b) / 2)), mul(wall.n, off)),
        u: wall.u,
        length: b - a,
        thickness: TRIM_T,
        z0,
        z1,
        openingId: opts.openingId,
        entry: opts.entry,
        trim: true,
        ...(opts.color ? { color: opts.color } : {}),
      });
    };
    piece(s - TRIM, s, 0, top);
    piece(e, e + TRIM, 0, top);
    if (head < opts.zMax) piece(s - TRIM, e + TRIM, head, top);
  }
}

// ---------------------------------------------------------------------------
// Piezas de la hoja

/** Caja de la hoja de s0 a s1 a lo largo, de t0 a t1 a lo grueso y de z0 a z1, recortada a lo que se ve. */
function piece(ctx: Ctx, F: LeafFrame, s0: number, s1: number, t0: number, t1: number, z0: number, z1: number, kind: 'slab' | 'detail' | 'glass', roll = 0): void {
  if (roll) {
    // Las piezas inclinadas (las cruces del granero) no se recortan: van enteras o no van.
    const sc = (s0 + s1) / 2;
    const zc = (z0 + z1) / 2;
    const hs = ((s1 - s0) / 2) * Math.abs(Math.cos(roll)) + ((z1 - z0) / 2) * Math.abs(Math.sin(roll));
    const hz = ((s1 - s0) / 2) * Math.abs(Math.sin(roll)) + ((z1 - z0) / 2) * Math.abs(Math.cos(roll));
    if (sc - hs < ctx.sMin - 0.01 || sc + hs > ctx.sMax + 0.01 || zc + hz > ctx.zMax + 0.01) return;
  } else {
    s0 = Math.max(s0, ctx.sMin);
    s1 = Math.min(s1, ctx.sMax);
    z1 = Math.min(z1, ctx.zMax);
    if (s1 - s0 < 0.05 || z1 - z0 < 0.05) return;
  }
  const b: Box = { c: add(add(F.o, mul(F.ax, (s0 + s1) / 2)), mul(F.an, (t0 + t1) / 2)), u: F.ax, length: s1 - s0, thickness: t1 - t0, z0, z1, ...(roll ? { roll } : {}) };
  ctx.leaves.push({
    ...b,
    openingId: ctx.openingId,
    entry: ctx.entry,
    ...(kind === 'glass' ? { glass: true } : {}),
    ...(kind === 'detail' ? { detail: true } : {}),
    ...(kind !== 'glass' && ctx.color ? { color: ctx.color } : {}),
  });
}

function leafStyle(ctx: Ctx, F: LeafFrame, style: LeafStyle): void {
  const L = F.length;
  const H = F.height;
  const slab = (s0: number, s1: number, z0: number, z1: number) => piece(ctx, F, s0, s1, -LEAF, 0, z0, z1, 'slab');
  const glass = (s0: number, s1: number, z0: number, z1: number, t = 1) => piece(ctx, F, s0, s1, -LEAF / 2 - t / 2, -LEAF / 2 + t / 2, z0, z1, 'glass');
  /** Relieve en las dos caras: una ranura o moldura (más oscura) o un resalte del color de la hoja. */
  const relief = (s0: number, s1: number, z0: number, z1: number, depth: number, kind: 'detail' | 'slab', roll = 0) => {
    piece(ctx, F, s0, s1, 0, depth, z0, z1, kind, roll);
    piece(ctx, F, s0, s1, -LEAF - depth, -LEAF, z0, z1, kind, roll);
  };
  /** Moldura por dentro del rectángulo, de ancho w. */
  const moulding = (s0: number, s1: number, z0: number, z1: number, w = 1.6) => {
    if (s1 - s0 < 3 * w || z1 - z0 < 3 * w) return;
    relief(s0, s1, z0, z0 + w, 0.6, 'detail');
    relief(s0, s1, z1 - w, z1, 0.6, 'detail');
    relief(s0, s0 + w, z0 + w, z1 - w, 0.6, 'detail');
    relief(s1 - w, s1, z0 + w, z1 - w, 0.6, 'detail');
  };

  switch (style) {
    case 'rayas-v': {
      slab(0, L, 0, H);
      const n = Math.max(3, Math.round(L / 11));
      for (let i = 1; i < n; i++) relief((L * i) / n - 0.35, (L * i) / n + 0.35, 0, H, 0.2, 'detail');
      break;
    }
    case 'rayas-h': {
      slab(0, L, 0, H);
      const n = Math.max(4, Math.round(H / 20));
      for (let i = 1; i < n; i++) relief(0, L, (H * i) / n - 0.35, (H * i) / n + 0.35, 0.2, 'detail');
      break;
    }
    case 'clasica': {
      // Cuatro plafones (dos en las hojas estrechas), los de abajo más bajos, con moldura y un resalte.
      slab(0, L, 0, H);
      const m = Math.min(11, L * 0.14);
      const zr = H * 0.4;
      const cols: [number, number][] = L >= 60 ? [[m, L / 2 - m / 2], [L / 2 + m / 2, L - m]] : [[m, L - m]];
      const rows: [number, number][] = [[m * 1.3, zr - m / 2], [zr + m / 2, H - m]];
      for (const [s0, s1] of cols)
        for (const [z0, z1] of rows) {
          moulding(s0, s1, z0, z1);
          relief(s0 + 3.5, s1 - 3.5, z0 + 3.5, z1 - 3.5, 0.35, 'slab');
        }
      break;
    }
    case 'cristal': {
      // Vidriera: cristal en los dos tercios de arriba, con su junquillo, y un plafón abajo.
      const m = Math.min(12, L * 0.15);
      const zg0 = H * 0.38;
      const zg1 = H - m;
      slab(0, L, 0, zg0);
      slab(0, L, zg1, H);
      slab(0, m, zg0, zg1);
      slab(L - m, L, zg0, zg1);
      glass(m, L - m, zg0, zg1);
      moulding(m - 1.6, L - m + 1.6, zg0 - 1.6, zg1 + 1.6);
      moulding(m, L - m, m * 1.2, zg0 - m * 0.8);
      break;
    }
    case 'franja': {
      // Franja vertical de cristal hacia el lado de la manilla, sin llegar arriba ni abajo.
      const sa = L * 0.6;
      const sb = sa + Math.max(6, L * 0.1);
      const z0 = 18;
      const z1 = H - 18;
      slab(0, sa, 0, H);
      slab(sb, L, 0, H);
      slab(sa, sb, 0, z0);
      slab(sa, sb, z1, H);
      glass(sa, sb, z0, z1);
      break;
    }
    case 'granero': {
      // Tablas verticales, marco y tres travesaños resaltados, y una cruz en Z en cada mitad.
      slab(0, L, 0, H);
      const n = Math.max(3, Math.round(L / 14));
      for (let i = 1; i < n; i++) relief((L * i) / n - 0.3, (L * i) / n + 0.3, 0, H, 0.2, 'detail');
      const st = Math.min(9, L * 0.12);
      const rail = 12;
      relief(0, st, 0, H, 1.5, 'slab');
      relief(L - st, L, 0, H, 1.5, 'slab');
      const rails: [number, number][] = [[6, 6 + rail], [H / 2 - rail / 2, H / 2 + rail / 2], [H - 6 - rail, H - 6]];
      for (const [z0, z1] of rails) relief(st, L - st, z0, z1, 1.5, 'slab');
      for (const [za, zb] of [[rails[0][1], rails[1][0]], [rails[1][1], rails[2][0]]]) {
        const ds = L - 2 * st;
        const dz = zb - za;
        const len = Math.hypot(ds, dz) - rail * 0.6;
        const roll = Math.atan2(dz, ds);
        const zc = (za + zb) / 2;
        relief(L / 2 - len / 2, L / 2 + len / 2, zc - rail * 0.4, zc + rail * 0.4, 1.5, 'slab', roll);
      }
      break;
    }
    case 'industrial': {
      // Marco estrecho y cristal con cuadrícula de perfiles: dos columnas y cuatro filas.
      const fw = Math.min(6, L * 0.08);
      const zb = fw * 2;
      slab(0, fw, 0, H);
      slab(L - fw, L, 0, H);
      slab(fw, L - fw, 0, zb);
      slab(fw, L - fw, H - fw, H);
      glass(fw, L - fw, zb, H - fw);
      const bar = 2.5;
      slab(L / 2 - bar / 2, L / 2 + bar / 2, zb, H - fw);
      for (let i = 1; i < 4; i++) {
        const z = zb + ((H - fw - zb) * i) / 4;
        slab(fw, L - fw, z - bar / 2, z + bar / 2);
      }
      break;
    }
    case 'exterior': {
      // Doble exterior: marco con el travesaño de abajo más alto y vidrio.
      const fr = Math.min(FRAME, L / 4);
      slab(0, fr, 0, H);
      slab(L - fr, L, 0, H);
      slab(fr, L - fr, 0, Math.min(fr * 1.6, H));
      slab(fr, L - fr, Math.max(0, H - fr), H);
      if (H - fr - fr * 1.6 > 1) glass(fr, L - fr, fr * 1.6, H - fr, PANE);
      break;
    }
    default:
      slab(0, L, 0, H);
  }
}

// ---------------------------------------------------------------------------
// Manillas

function handle(ctx: Ctx, F: LeafFrame, kind: DoorHandle, side: 1 | -1, at: number, fin: Fin): void {
  const tFace = side > 0 ? 0 : -LEAF;
  const point = (s: number, off: number): Vec => add(add(F.o, mul(F.ax, s)), mul(F.an, tFace + side * off));
  const angle = Math.atan2(F.ax.y, F.ax.x);
  const look = { furnitureId: ctx.openingId, m: ctx.withFinishes ? ('furn' as const) : ('dark' as const), ...(ctx.withFinishes ? { fin } : {}) };
  const push = (p: FurniturePart) => {
    const z1 = p.shape === 'box' ? p.box.z1 : p.z1;
    if (z1 <= ctx.zMax) ctx.hardware.push(p);
  };
  const box = (s: number, off: number, length: number, thickness: number, z0: number, z1: number, r?: number) =>
    push({ ...look, shape: 'box', box: { c: point(s, off), u: F.ax, length, thickness, z0, z1 }, ...(r ? { r } : {}) });
  const disc = (s: number, off: number, rx: number, thickness: number, zc: number, ry = rx) => push({ ...look, shape: 'disc', c: point(s, off), rx, thickness, angle, z0: zc - ry, z1: zc + ry });
  const z = HANDLE_Z;
  switch (kind) {
    case 'manilla':
      disc(at, 0.5, 2.7, 1, z);
      box(at, 2.25, 1.6, 2.5, z - 0.8, z + 0.8);
      box(at - 5.5, 4.2, 13, 1.6, z - 0.8, z + 0.8, 0.6);
      break;
    case 'placa':
      box(at, 0.4, 4.6, 0.8, z - 11, z + 13, 0.4);
      box(at, 2.05, 1.6, 2.5, z + 3.2, z + 4.8);
      box(at - 5.5, 4, 13, 1.6, z + 3.2, z + 4.8, 0.6);
      disc(at, 0.95, 0.7, 0.3, z - 6, 1.2);
      break;
    case 'pomo':
      disc(at, 0.5, 2.8, 1, z);
      disc(at, 2.1, 0.9, 2.4, z);
      push({ ...look, shape: 'ball', c: point(at, 5.4), rx: 2.6, ry: 2.6, angle, z0: z - 2.6, z1: z + 2.6 });
      break;
    case 'tirador':
      // Barra redonda vertical separada de la hoja por dos patas.
      push({ ...look, shape: 'cyl', c: point(at, 4.2), rx: 1.1, ry: 1.1, angle, z0: z - 36, z1: z + 36 });
      box(at, 1.75, 1.4, 3.5, z - 31, z - 29);
      box(at, 1.75, 1.4, 3.5, z + 29, z + 31);
      break;
    case 'unero':
      // Uñero: el hueco para meter los dedos, oscuro y a ras de la hoja.
      push({ furnitureId: ctx.openingId, m: 'dark', shape: 'box', box: { c: point(at + 2, 0.05), u: F.ax, length: 3, thickness: 0.3, z0: z - 9, z1: z + 9 } });
      break;
  }
}

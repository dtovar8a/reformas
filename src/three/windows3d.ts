// Ventanas en 3D: el marco en el hueco, las hojas con su vidrio (abatibles u oscilobatientes, de una a
// cuatro, o correderas en dos carriles) y la manilla por dentro. Con persiana, montada en la propia
// ventana: el cajón arriba, dentro del hueco (le quita alto al vidrio), y por fuera las guías y las
// lamas, recogidas, a media altura o bajadas. Todo en piezas del plano, sin Three.js (ver model3d.ts).

import { add, mul } from '../model/geometry';
import type { Opening, Vec } from '../model/types';
import { leavesMeet, SHUTTER_DEFAULT, shutterDown, WINDOW_FRAME, windowLeaves } from '../model/windows';
import type { Box, FurniturePart, Leaf, Pane } from './model3d';
import { PANE } from './doors3d';

/** Ancho a la vista y fondo del marco. */
const FRAME_FACE = 5;
const FRAME_DEPTH = 7;
/** Ancho a la vista de los perfiles de las hojas. */
const SASH = 5.5;
/** Fondo de la persiana (guías y lamas), por fuera del marco. */
const SHUTTER_DEPTH = 4.5;
/** Alto del cajón de la persiana, como mucho (y nunca más de un 30 % del hueco). */
export const SHUTTER_BOX = 18;
const GUIDE = 3;
const SLAT = 1.2;
/** Paso de las lamas y alto de la lama final. */
const SLAT_PITCH = 4.5;
const BOTTOM_BAR = 3;

export interface WindowOut {
  leaves: Leaf[];
  panes: Pane[];
  hardware: FurniturePart[];
}

export interface WindowSpot {
  o: Opening;
  /** Nudo a del muro, su dirección y la normal hacia fuera (el lado contrario al interior). */
  a: Vec;
  u: Vec;
  out: Vec;
  /** Tramo del hueco a lo largo del muro, ya recortado al muro. */
  s: number;
  e: number;
  thickness: number;
  /** Hasta dónde se dibuja (la altura de corte o la del muro). */
  zMax: number;
  withFinishes: boolean;
}

export function windowParts(dst: WindowOut, w: WindowSpot): void {
  const { o, s, e } = w;
  const sill = o.sill;
  const head = o.head;
  if (head - sill < 1 || e - s < 1) return;
  const shutter = o.shutter;

  // A lo hondo, d crece hacia fuera desde el eje del muro: el marco por dentro y la persiana por fuera,
  // los dos centrados en el muro y encogidos si el muro es fino.
  let fd = FRAME_DEPTH;
  let sd = shutter ? SHUTTER_DEPTH : 0;
  const room = Math.max(2, w.thickness - 1);
  if (fd + sd > room) {
    const k = room / (fd + sd);
    fd *= k;
    sd *= k;
  }
  const d0 = -(fd + sd) / 2;
  const d1 = d0 + fd;
  const d2 = d1 + sd;

  const frameColor = WINDOW_FRAME;
  const shutterColor = (w.withFinishes ? shutter?.color : undefined) ?? SHUTTER_DEFAULT;
  const box = (t0: number, t1: number, a: number, b: number, z0: number, z1: number): Box | null => {
    z1 = Math.min(z1, w.zMax);
    if (t1 - t0 < 0.05 || b - a < 0.05 || z1 - z0 < 0.05) return null;
    return { c: add(add(w.a, mul(w.u, (t0 + t1) / 2)), mul(w.out, (a + b) / 2)), u: w.u, length: t1 - t0, thickness: b - a, z0, z1 };
  };
  const part = (t0: number, t1: number, a: number, b: number, z0: number, z1: number, color: string, detail = false) => {
    const bx = box(t0, t1, a, b, z0, z1);
    if (bx) dst.leaves.push({ ...bx, openingId: o.id, entry: false, color, ...(detail ? { detail: true } : {}) });
  };
  const glass = (t0: number, t1: number, dc: number, z0: number, z1: number) => {
    const bx = box(t0, t1, dc - PANE / 2, dc + PANE / 2, z0, z1);
    if (bx) dst.panes.push({ ...bx, openingId: o.id });
  };
  const metal = { furnitureId: o.id, m: w.withFinishes ? ('furn' as const) : ('dark' as const), ...(w.withFinishes ? { fin: 'steel' as const } : {}) };
  const hw = (t0: number, t1: number, a: number, b: number, z0: number, z1: number) => {
    const bx = box(t0, t1, a, b, z0, z1);
    if (bx && z1 <= w.zMax) dst.hardware.push({ ...metal, shape: 'box', box: bx, r: 0.4 });
  };

  // Con persiana, el cajón ocupa lo de arriba del hueco: por dentro, la tapa del color del marco; por
  // fuera, del de la persiana.
  const cb = shutter ? Math.min(SHUTTER_BOX, (head - sill) * 0.3) : 0;
  const top = head - cb;
  if (shutter) {
    part(s, e, d0, d1, top, head, frameColor);
    part(s, e, d1, d2, top, head, shutterColor);
  }

  // Marco: dos jambas, el travesaño de abajo (en la balconera, un umbral bajo) y el de arriba.
  const ff = Math.min(FRAME_FACE, (e - s) / 6, (top - sill) / 6);
  const fb = o.kind === 'balconera' ? Math.min(2.5, ff) : ff;
  part(s, s + ff, d0, d1, sill, top, frameColor);
  part(e - ff, e, d0, d1, sill, top, frameColor);
  part(s + ff, e - ff, d0, d1, sill, sill + fb, frameColor);
  part(s + ff, e - ff, d0, d1, top - ff, top, frameColor);

  const ti0 = s + ff;
  const ti1 = e - ff;
  const zi0 = sill + fb;
  const zi1 = top - ff;
  // Hoja: cuatro perfiles, el vidrio dentro y, si toca, la manilla por dentro en el lado que abre.
  const sash = (t0: number, t1: number, a: number, b: number, handleAt: number | null) => {
    const sw = Math.min(SASH, (t1 - t0) / 4, (zi1 - zi0) / 4);
    part(t0, t0 + sw, a, b, zi0, zi1, frameColor);
    part(t1 - sw, t1, a, b, zi0, zi1, frameColor);
    part(t0 + sw, t1 - sw, a, b, zi0, zi0 + sw, frameColor);
    part(t0 + sw, t1 - sw, a, b, zi1 - sw, zi1, frameColor);
    glass(t0 + sw, t1 - sw, (a + b) / 2, zi0 + sw, zi1 - sw);
    if (handleAt === null) return;
    const at = handleAt < (t0 + t1) / 2 ? t0 + sw / 2 : t1 - sw / 2;
    const z = o.kind === 'balconera' ? Math.min(Math.max(105, zi0 + 15), zi1 - 15) : (zi0 + zi1) / 2;
    // Manilla de ventana: la base contra el perfil y la palanca hacia abajo (cerrada).
    hw(at - 1.4, at + 1.4, a - 1, a, z - 3, z + 4);
    hw(at - 0.8, at + 0.8, a - 3, a - 1, z - 12, z + 1.5);
  };
  if (zi1 - zi0 < 4 || ti1 - ti0 < 4) {
    glass(ti0, ti1, (d0 + d1) / 2, zi0, zi1);
  } else {
    const leaves = windowLeaves(o, ti1 - ti0);
    if (leaves[0]?.track !== null) {
      // Correderas: el carril de dentro y el de fuera, cada uno con la mitad del fondo del marco.
      const mid = (d0 + d1) / 2;
      const tracks: [number, number][] = [
        [d0 + 0.4, mid - 0.2],
        [mid + 0.2, d1 - 0.4],
      ];
      for (const l of leaves) {
        const [a, b] = tracks[l.track ?? 0];
        // Las manillas, en las hojas de los extremos, junto a su jamba.
        sash(ti0 + l.t0, ti0 + l.t1, a, b, l.handle ? (l.t0 === 0 ? ti0 + l.t0 : ti0 + l.t1) : null);
      }
    } else {
      // Abatibles: un montante entre las hojas que no cierran una contra otra.
      leaves.forEach((l, i) => {
        const cutStart = i > 0 && !leavesMeet(leaves, i - 1) ? ff / 2 : 0;
        const cutEnd = i + 1 < leaves.length && !leavesMeet(leaves, i) ? ff / 2 : 0;
        if (cutEnd) part(ti0 + l.t1 - ff / 2, ti0 + l.t1 + ff / 2, d0, d1, zi0, zi1, frameColor);
        const t0 = ti0 + l.t0 + cutStart;
        const t1 = ti0 + l.t1 - cutEnd;
        sash(t0, t1, d0 + 0.5, d1 - 0.5, l.handle ? (l.hinge === 'start' ? t1 : t0) : null);
      });
    }
  }

  if (shutter) {
    // Guías en las jambas, por fuera del marco, y las lamas entre ellas desde el cajón hasta donde
    // baje: con sus juntas cada 4,5 cm y la lama final, más gruesa.
    const g = Math.min(GUIDE, (e - s) / 8);
    part(s, s + g, d1, d2, sill, top, shutterColor);
    part(e - g, e, d1, d2, sill, top, shutterColor);
    const dc = (d1 + d2) / 2;
    const slat = Math.min(SLAT, sd * 0.4);
    const bottom = Math.max(sill, top - BOTTOM_BAR - (top - sill - BOTTOM_BAR) * shutterDown(shutter));
    const t0 = s + g - 0.5;
    const t1 = e - g + 0.5;
    part(t0, t1, dc - Math.min(1, sd * 0.35), dc + Math.min(1, sd * 0.35), bottom, bottom + BOTTOM_BAR, shutterColor, true);
    part(t0, t1, dc - slat / 2, dc + slat / 2, bottom + BOTTOM_BAR, top, shutterColor);
    for (let z = bottom + BOTTOM_BAR + SLAT_PITCH; z < top - 0.5; z += SLAT_PITCH) part(t0, t1, dc - slat / 2 - 0.15, dc + slat / 2 + 0.15, z - 0.25, z + 0.25, shutterColor, true);
  }
}

// Habitantes del catálogo: personas y mascotas hechas, como los muebles, de cajas redondeadas,
// cilindros y bolas de color (ver parts.ts). Cada uno se dibuja según su aspecto (FigureLook): de pie,
// sentado o tumbado, con su pelo, su piel y su ropa. El símbolo del plano sale de las mismas piezas
// vistas desde arriba, con sus colores.
//
// Coordenadas del dibujo, antes de encajarlo en su caja: x a lo ancho, y hacia donde mira (el frente)
// y z hacia arriba. El origen es el punto de apoyo: entre los pies de pie, la espalda a la altura del
// asiento sentado y lo alto de la cabeza tumbado. Así se sabe dónde va cada uno en un sofá o una cama
// (ver snapFigure).

import { add, dist, mul } from '../model/geometry';
import { figureKind, FIGURE_DEFAULTS, FIGURE_KINDS, FIGURE_NAMES, FIGURE_TYPES, isChild, isFemale, isFigureType, isPet, type FigureKind } from '../model/figures';
import { furnitureAxes, normDeg, pointInFurniture } from '../model/furniture';
import type { FigureLook, Furniture, Id, Plan, Vec } from '../model/types';
import { sofaDims } from './build';
import type { CatalogItem, Placed } from './catalog';
import { lim, type Part, type Prim } from './parts';

// ---------------------------------------------------------------------------
// Piezas

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string, r = 0): Part => ({
  k: 'box',
  x: Math.min(x0, x1),
  y: Math.min(y0, y1),
  w: Math.abs(x1 - x0),
  d: Math.abs(y1 - y0),
  z0: Math.min(z0, z1),
  h: Math.abs(z1 - z0),
  m: 'furn',
  color,
  ...(r ? { r } : {}),
});
/** Cilindro de z0 a z1 que se abre (taper > 1) o se cierra hacia arriba; casi cerrado, un cono. */
const cyl = (cx: number, cy: number, rx: number, ry: number, z0: number, z1: number, color: string, taper = 1): Part => ({
  k: 'cyl',
  cx,
  cy,
  rx,
  ry,
  z0,
  h: z1 - z0,
  m: 'furn',
  color,
  ...(taper !== 1 ? { taper } : {}),
});
const ball = (cx: number, cy: number, rx: number, ry: number, z0: number, z1: number, color: string): Part => ({ k: 'ball', cx, cy, rx, ry, z0, h: z1 - z0, m: 'furn', color });

/** Mezcla dos colores (#rrggbb): t = 0, el primero; t = 1, el segundo. */
function mix(a: string, b: string, t: number): string {
  const p = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

const SIDES = [-1, 1] as const;
const DARK = '#1e1c1b';
const WHITE = '#f4f2ec';

// ---------------------------------------------------------------------------
// Personas

type Hair = 'corto' | 'melena' | 'coletas';

/** Complexión: estatura, cabeza, semiancho de hombros (por fuera de los brazos) y de caderas, fondo del pecho y radios de muslo y brazo. */
interface Build {
  H: number;
  head: number;
  headW: number;
  headD: number;
  shoulder: number;
  chestD: number;
  hip: number;
  limb: number;
  arm: number;
  hair: Hair;
}

const BUILDS: Record<'hombre' | 'mujer' | 'nino' | 'nina', Build> = {
  hombre: { H: 178, head: 23, headW: 16, headD: 20, shoulder: 24, chestD: 24, hip: 15.5, limb: 7.5, arm: 4.6, hair: 'corto' },
  mujer: { H: 166, head: 22, headW: 15, headD: 19, shoulder: 21, chestD: 22, hip: 16.5, limb: 7.4, arm: 4, hair: 'melena' },
  nino: { H: 125, head: 20, headW: 14.5, headD: 17.5, shoulder: 16, chestD: 16, hip: 11, limb: 5.2, arm: 3.2, hair: 'corto' },
  nina: { H: 122, head: 20, headW: 14.5, headD: 17.5, shoulder: 15.5, chestD: 15.5, hip: 11, limb: 5.1, arm: 3.1, hair: 'coletas' },
};

/** Alturas del cuerpo de pie (desde el suelo) y medidas que salen de la complexión. */
function landmarks(b: Build, child: boolean) {
  const chin = b.H - b.head;
  const shoulderZ = chin - 0.045 * b.H;
  const crotch = (child ? 0.45 : 0.47) * b.H;
  const elbow = shoulderZ - 0.2 * b.H;
  const wrist = elbow - 0.155 * b.H;
  const chest = b.shoulder - 2 * b.arm;
  return {
    chin,
    shoulderZ,
    crotch,
    knee: crotch * 0.6,
    waist: crotch + (shoulderZ - crotch) * 0.38,
    elbow,
    wrist,
    handEnd: wrist - 0.095 * b.H,
    chest,
    legX: b.hip * 0.5,
    armX: chest + b.arm + 0.3,
    footL: 0.15 * b.H,
    shoeW: 0.055 * b.H,
    shoeH: 0.04 * b.H,
    k: b.H / 178,
  };
}
type Marks = ReturnType<typeof landmarks>;

/** De qué color va cada parte del cuerpo con cada ropa. */
interface Dress {
  torso: string;
  sleeve: string;
  /** Manga corta: el brazo, de piel desde medio brazo. */
  short: boolean;
  fore: string;
  pelvis: string;
  /** Medio muslo de arriba y de abajo (el pantalón corto acaba en medio). */
  thighUp: string;
  thighLow: string;
  shin: string;
  shoe: string;
  /** Traje: cuello de camisa, corbata y los faldones de la chaqueta. */
  suit: boolean;
  /** Vestido: la falda, de la cintura a la rodilla. */
  skirt: string | null;
}

function dressOf(k: FigureKind, l: FigureLook): Dress {
  const female = isFemale(k);
  const base = { torso: l.top, sleeve: l.top, short: false, fore: l.top, suit: false, skirt: null };
  switch (l.outfit) {
    case 'pijama':
      return { ...base, pelvis: l.top, thighUp: l.top, thighLow: l.top, shin: l.top, shoe: '#b5aea4' };
    case 'deporte':
      return { ...base, short: true, fore: l.skin, pelvis: l.bottom, thighUp: l.bottom, thighLow: female ? l.bottom : l.skin, shin: female ? l.bottom : l.skin, shoe: '#f4f3ef' };
    case 'casual':
      return { ...base, pelvis: l.bottom, thighUp: l.bottom, thighLow: l.bottom, shin: l.bottom, shoe: '#8a5a3a' };
    case 'elegante':
      return female
        ? { ...base, short: true, fore: l.skin, pelvis: l.top, thighUp: l.skin, thighLow: l.skin, shin: l.skin, shoe: '#1f1f21', skirt: l.top }
        : { ...base, pelvis: l.bottom, thighUp: l.bottom, thighLow: l.bottom, shin: l.bottom, shoe: '#1f1f21', suit: true };
  }
}

const TIE = '#6e2633';

/**
 * Del pecho para arriba (y la cadera), como de pie: se usa de pie y, bajado `dz` y adelantado `dy`,
 * sentado. Con `arms`, los brazos enteros colgando; sin ellos, solo hasta el codo (sentado, los
 * antebrazos van aparte, hacia delante).
 */
function upperBody(b: Build, m: Marks, d: Dress, l: FigureLook, dy: number, dz: number, elbowZ: number): Part[] {
  const out: Part[] = [];
  const Y = (y: number) => y + dy;
  const Z = (z: number) => z - dz;
  const { chestD, H } = b;
  // Cadera, tripa, pecho y hombros.
  out.push(box(-b.hip, b.hip, Y(-chestD * 0.42), Y(chestD * 0.42), Z(m.crotch - 2), Z(m.waist + 3), d.pelvis, b.hip * 0.45));
  const chestMid = m.waist + (m.shoulderZ - m.waist) * 0.45;
  const belly = b.hip * 0.88;
  out.push(cyl(0, Y(0), belly, chestD * 0.4, Z(m.waist - 4), Z(chestMid), d.torso, Math.min(1.15, Math.max(0.85, (m.chest * 0.98) / belly))));
  out.push(ball(0, Y(0.4), m.chest, chestD * 0.5, Z(m.waist + (m.shoulderZ - m.waist) * 0.15), Z(m.shoulderZ + 1), d.torso));
  out.push(ball(0, Y(0), m.chest + b.arm * 1.1, chestD * 0.42, Z(m.shoulderZ - 0.07 * H), Z(m.shoulderZ + 0.015 * H), d.torso));
  if (d.suit) {
    // Faldones de la chaqueta, cuello de camisa y corbata.
    out.push(box(-b.hip - 0.6, b.hip + 0.6, Y(-chestD * 0.42 - 0.6), Y(chestD * 0.42 + 0.6), Z(m.crotch + 1), Z(m.waist + 3), d.torso, b.hip * 0.45));
    out.push(cyl(0, Y(-0.3), 0.033 * H + 1.3, 0.036 * H + 1.3, Z(m.shoulderZ - 1.5), Z(m.shoulderZ + 2.6), WHITE));
    out.push(ball(0, Y(chestD * 0.48), 1.7 * m.k, 1.3, Z(m.waist + 6), Z(m.shoulderZ - 4), TIE));
  }
  if (d.skirt) {
    const r = b.hip + 3.5 * m.k;
    out.push(cyl(0, Y(0), r, chestD * 0.42 + 3.5 * m.k, Z(dz ? m.crotch - 2 : m.knee - 0.02 * H), Z(m.waist + 2), d.skirt, dz ? 0.95 : (b.hip * 0.92) / r));
  }
  // Cuello y cabeza.
  out.push(cyl(0, Y(-0.5), 0.033 * H, 0.036 * H, Z(m.shoulderZ - 3), Z(m.chin + 0.02 * H), l.skin));
  out.push(ball(0, Y(0.6), b.headW / 2, b.headD / 2, Z(m.chin - 0.5), Z(H), l.skin));
  out.push(...hairParts(b, m, l, Y, Z));
  // Hombros (deltoides) y brazos hasta el codo (o la mano).
  for (const sx of SIDES) {
    const x = sx * m.armX;
    out.push(ball(x, Y(0), b.arm * 1.15, b.arm * 1.15, Z(m.shoulderZ - 2.6 * b.arm), Z(m.shoulderZ + 0.8), d.sleeve));
    const top = m.shoulderZ - 0.5;
    const mid = (m.elbow + top) / 2;
    const low = Math.min(elbowZ, mid - 2);
    if (d.short) {
      out.push(cyl(x, Y(0), b.arm * 1.12, b.arm * 1.12, Z(mid), Z(top), d.sleeve, 1.08));
      out.push(cyl(x, Y(0), b.arm * 0.92, b.arm * 0.92, Z(low), Z(mid), l.skin, 1.1));
    } else {
      out.push(cyl(x, Y(0), b.arm, b.arm, Z(low), Z(top), d.sleeve, 1.12));
    }
  }
  return out;
}

function hairParts(b: Build, m: Marks, l: FigureLook, Y: (y: number) => number, Z: (z: number) => number): Part[] {
  const { headW, headD, head, H } = b;
  const out: Part[] = [ball(0, Y(-headD * 0.1), headW / 2 + 0.9, headD / 2 + 1, Z(m.chin + head * 0.42), Z(H + 1), l.hair)];
  if (b.hair === 'melena') {
    // Por detrás hasta los hombros y dos mechones a los lados de la cara.
    out.push(box(-headW / 2 - 1, headW / 2 + 1, Y(-headD / 2 - 1.5), Y(-headD * 0.05), Z(m.shoulderZ - 0.03 * H), Z(m.chin + head * 0.55), l.hair, 4));
    for (const sx of SIDES) out.push(box(sx * (headW / 2 - 1.2), sx * (headW / 2 + 1.2), Y(-headD * 0.3), Y(headD * 0.12), Z(m.chin - 0.02 * H), Z(m.chin + head * 0.62), l.hair, 1.1));
  } else if (b.hair === 'coletas') {
    for (const sx of SIDES) {
      out.push(ball(sx * (headW / 2 + 2.2), Y(-headD * 0.15), 2.6, 2.6, Z(m.chin - 0.06 * H), Z(m.chin + head * 0.5), l.hair));
      out.push(ball(sx * (headW / 2 + 1.6), Y(-headD * 0.15), 1.5, 1.5, Z(m.chin + head * 0.42), Z(m.chin + head * 0.6), l.top));
    }
  }
  return out;
}

function standing(b: Build, m: Marks, d: Dress, l: FigureLook): Part[] {
  const out: Part[] = [];
  for (const sx of SIDES) {
    const x = sx * m.legX;
    out.push(box(x - m.shoeW / 2, x + m.shoeW / 2, -m.footL * 0.28, m.footL * 0.72, 0, m.shoeH, d.shoe, m.shoeH * 0.45));
    out.push(cyl(x, 0, b.limb * 0.66, b.limb * 0.7, m.shoeH - 1, m.knee, d.shin, 1.35));
    const mid = m.knee + (m.crotch - m.knee) * 0.45;
    out.push(cyl(x, 0, b.limb * 0.9, b.limb * 0.92, m.knee - 1, mid, d.thighLow, 1.08));
    out.push(cyl(x, 0, b.limb * 0.97, b.limb, mid, m.crotch + 3, d.thighUp, 1.06));
    // Antebrazo y mano, colgando.
    const ax = sx * m.armX;
    out.push(cyl(ax, 0.6, b.arm * 0.75, b.arm * 0.8, m.wrist, m.elbow + 1, d.fore, 1.25));
    out.push(ball(ax, 0.9, b.arm * 0.72, b.arm * 0.95, m.handEnd, m.wrist + 1.5, l.skin));
  }
  out.push(...upperBody(b, m, d, l, 0, 0, m.elbow));
  return out;
}

/** Sentado en un asiento a `seat` cm del suelo (0: en el suelo, con las piernas estiradas). */
function seated(b: Build, m: Marks, d: Dress, l: FigureLook, seat: number): Part[] {
  const out: Part[] = [];
  const yT = b.chestD * 0.45 + 1;
  // El cuerpo se hunde un poco en el asiento: la cadera, a la altura de la entrepierna de pie.
  const dz = m.crotch;
  const thighTop = b.limb * 1.85;
  const kneeY = 0.33 * b.H - b.limb;
  const kneeZ = thighTop * 0.5;
  // Antebrazos hacia delante, un poco por encima de los muslos, con las manos en el regazo.
  const foreZ = Math.max(thighTop + b.arm, m.elbow - dz - 0.04 * b.H);
  out.push(...upperBody(b, m, d, l, yT, dz, foreZ + dz));
  for (const sx of SIDES) {
    const x = sx * m.legX;
    const midY = (yT + kneeY) / 2;
    out.push(box(x - b.limb, x + b.limb, yT - 3, midY, -1, thighTop, d.thighUp, b.limb * 0.85));
    out.push(box(x - b.limb * 0.96, x + b.limb * 0.96, midY - 1, kneeY + b.limb * 0.9, -0.6, thighTop - 0.4, d.thighLow, b.limb * 0.85));
    const lower = m.knee;
    if (seat >= 20) {
      // Piernas colgando hasta el suelo (o, si el asiento es alto, hasta donde lleguen).
      const foot = Math.max(-seat, kneeZ - lower);
      out.push(cyl(x, kneeY, b.limb * 0.66, b.limb * 0.7, foot + m.shoeH - 1, kneeZ + b.limb * 0.5, d.shin, 1.35));
      out.push(box(x - m.shoeW / 2, x + m.shoeW / 2, kneeY - m.footL * 0.28, kneeY + m.footL * 0.72, foot, foot + m.shoeH, d.shoe, m.shoeH * 0.45));
    } else {
      // En el suelo: las piernas estiradas y los pies de punta.
      const end = kneeY + lower - m.shoeH;
      out.push(box(x - b.limb * 0.7, x + b.limb * 0.7, kneeY, end, -1, b.limb * 1.35, d.shin, b.limb * 0.65));
      out.push(box(x - m.shoeW / 2, x + m.shoeW / 2, end - 0.5, end + m.shoeH, -1, m.footL * 0.8, d.shoe, m.shoeH * 0.45));
    }
    const ax = sx * (m.armX - b.arm * 0.6);
    const reach = yT + 0.15 * b.H;
    out.push(box(ax - b.arm * 0.8, ax + b.arm * 0.8, yT - 1, reach, foreZ - b.arm * 0.85, foreZ + b.arm * 0.85, d.fore, b.arm * 0.75));
    out.push(ball(ax * 0.92, reach + b.arm * 0.6, b.arm * 0.8, b.arm * 1.05, foreZ - b.arm * 1.4, foreZ + b.arm * 0.4, l.skin));
  }
  if (d.skirt) out.push(box(-b.hip - 2, b.hip + 2, yT - b.chestD * 0.42, kneeY + b.limb * 0.4, -0.5, thighTop + 1.5, d.skirt, 5));
  return out;
}

/** Tumbado boca arriba, con la cabeza en el origen y los pies hacia delante (y). */
function lying(b: Build, m: Marks, d: Dress, l: FigureLook): Part[] {
  const out: Part[] = [];
  const { H, head, headW, headD, chestD } = b;
  const L = (z: number) => H - z;
  const lift = l.lift ?? 0;
  // Cabeza (la cara hacia arriba) y pelo por detrás y en la coronilla.
  out.push(ball(0, head / 2 + 0.3, headW / 2, head / 2, lift, lift + headD, l.skin));
  const cap = 0.7 * head;
  out.push(ball(0, (cap - 1.1) / 2, headW / 2 + 0.9, (cap + 1.1) / 2, lift - 0.6, lift + headD * 0.62, l.hair));
  if (b.hair === 'melena') out.push(box(-headW / 2 - 2, headW / 2 + 2, -4, head + 0.09 * H, lift - 0.5, lift + 2.5, l.hair, 1.2));
  if (b.hair === 'coletas') for (const sx of SIDES) out.push(ball(sx * (headW / 2 + 2.5), head * 0.55, 2.6, 4.5, lift, lift + 5.2, l.hair));
  out.push(box(-0.033 * H, 0.033 * H, head - 1, L(m.shoulderZ) + 3, lift * 0.6 + chestD * 0.2, lift * 0.6 + chestD * 0.2 + 0.07 * H, l.skin, 3));
  // Hombros, pecho y cadera.
  out.push(ball(0, L(m.shoulderZ) + 0.02 * H, m.chest + b.arm * 1.1, 0.035 * H, 0, chestD * 0.92, d.torso));
  out.push(box(-m.chest, m.chest, L(m.shoulderZ) + 1, L(m.waist), 0, chestD, d.torso, chestD * 0.4));
  out.push(box(-b.hip, b.hip, L(m.waist) - 2, L(m.crotch) + 4, 0, chestD * 0.8, d.pelvis, b.hip * 0.45));
  if (d.suit) {
    out.push(box(-b.hip - 0.6, b.hip + 0.6, L(m.waist) - 3, L(m.crotch) + 1, 0, chestD * 0.8 + 0.6, d.torso, b.hip * 0.45));
    out.push(box(-0.045 * H, 0.045 * H, L(m.shoulderZ) - 1.5, L(m.shoulderZ) + 2, 0, chestD * 0.75, WHITE, 1.5));
    out.push(box(-1.6 * m.k, 1.6 * m.k, L(m.shoulderZ) + 2, L(m.waist) - 4, chestD - 0.5, chestD + 0.8, TIE, 0.4));
  }
  if (d.skirt) out.push(box(-b.hip - 2, b.hip + 2, L(m.waist) - 2, L(m.knee) + 3, 0, chestD * 0.78, d.skirt, 5));
  for (const sx of SIDES) {
    const x = sx * m.legX;
    const mid = L(m.knee + (m.crotch - m.knee) * 0.45);
    out.push(box(x - b.limb, x + b.limb, L(m.crotch) - 2, mid, 0, b.limb * 1.85, d.thighUp, b.limb * 0.85));
    out.push(box(x - b.limb * 0.95, x + b.limb * 0.95, mid - 1, L(m.knee), 0, b.limb * 1.75, d.thighLow, b.limb * 0.85));
    out.push(box(x - b.limb * 0.72, x + b.limb * 0.72, L(m.knee) - 1, L(m.shoeH), 0, b.limb * 1.4, d.shin, b.limb * 0.65));
    out.push(box(x - m.shoeW / 2, x + m.shoeW / 2, L(m.shoeH) - 0.5, H + 0.5, 0, m.footL * 0.8, d.shoe, m.shoeH * 0.45));
    // Brazos estirados a los lados.
    const ax = sx * m.armX;
    const shoulder = L(m.shoulderZ) + 1;
    const midA = (shoulder + L(m.elbow)) / 2;
    out.push(ball(ax, shoulder + 2, b.arm * 1.15, b.arm * 1.3, 0, b.arm * 2.2, d.sleeve));
    if (d.short) {
      out.push(box(ax - b.arm * 1.1, ax + b.arm * 1.1, shoulder, midA, 0, b.arm * 2.1, d.sleeve, b.arm * 0.9));
      out.push(box(ax - b.arm * 0.9, ax + b.arm * 0.9, midA - 1, L(m.elbow), 0, b.arm * 1.8, l.skin, b.arm * 0.8));
    } else {
      out.push(box(ax - b.arm, ax + b.arm, shoulder, L(m.elbow), 0, b.arm * 2, d.sleeve, b.arm * 0.9));
    }
    out.push(box(ax - b.arm * 0.8, ax + b.arm * 0.8, L(m.elbow) - 1, L(m.wrist), 0, b.arm * 1.7, d.fore, b.arm * 0.75));
    const hand = (m.wrist - m.handEnd) / 2;
    out.push(ball(ax, L(m.wrist) + hand, b.arm * 0.72, hand + 0.5, 0, b.arm * 1.5, l.skin));
  }
  return out;
}

/** Sentado: de la espalda a la parte de delante de la rodilla. */
function thighReach(k: FigureKind): number {
  if (isPet(k)) return 0;
  const b = BUILDS[k as keyof typeof BUILDS];
  return 0.33 * b.H - 0.1 * b.limb;
}

function personParts(k: 'hombre' | 'mujer' | 'nino' | 'nina', l: FigureLook, seat: number): Part[] {
  const b = BUILDS[k];
  const m = landmarks(b, isChild(k));
  const d = dressOf(k, l);
  if (l.pose === 'sentado') return seated(b, m, d, l, seat);
  if (l.pose === 'tumbado') return lying(b, m, d, l);
  return standing(b, m, d, l);
}

// ---------------------------------------------------------------------------
// Mascotas

function dogParts(pose: FigureLook['pose'], fur: string): Part[] {
  const ear = mix(fur, '#000000', 0.25);
  const muzzle = mix(fur, '#ffffff', 0.12);
  // Cabeza con hocico, nariz, ojos y orejas caídas, con el centro de la cabeza en (y, z).
  const head = (y: number, z: number): Part[] => [
    ball(0, y, 8.5, 9.5, z - 9, z + 9, fur),
    box(-4.5, 4.5, y + 5, y + 17, z - 8, z + 1, muzzle, 4),
    ball(0, y + 16.6, 2.3, 1.6, z - 2.5, z + 1.8, DARK),
    ...SIDES.map((sx) => ball(sx * 3.6, y + 7.6, 1.1, 0.9, z + 2.5, z + 4.8, DARK)),
    ...SIDES.map((sx) => box(sx * 7.2, sx * 10.2, y - 4, y + 3, z - 7, z + 7, ear, 1.5)),
  ];
  if (pose === 'sentado') {
    return [
      ball(0, -11, 12.5, 12.5, 0, 26, fur),
      ...SIDES.map((sx) => box(sx * 8, sx * 13.5, -2, 9, 0, 5, fur, 2.4)),
      ball(0, -3, 10.5, 10.5, 8, 50, fur),
      ball(0, 5, 9.5, 8.5, 22, 49, fur),
      ...SIDES.flatMap((sx) => [cyl(sx * 5, 9, 3.3, 3.3, 0, 33, fur, 1.15), ball(sx * 5, 10.5, 3.6, 4.4, 0, 3.6, fur)]),
      ball(0, 6, 7.5, 8, 40, 61, fur),
      ...head(9, 62),
      box(3, 21, -23, -18, 0, 4.6, fur, 2.2),
    ];
  }
  if (pose === 'tumbado') {
    return [
      ball(0, -6, 13, 26, 0, 25, fur),
      ball(0, 11, 11.5, 11, 1, 28, fur),
      ...SIDES.map((sx) => ball(sx * 7, -22, 7.5, 10, 0, 16, fur)),
      ...SIDES.map((sx) => box(sx * 3.5, sx * 9.5, 12, 35, 0, 6.5, fur, 3)),
      ball(0, 16, 7.5, 8, 14, 34, fur),
      ...head(22, 31),
      box(-2.4, 2.4, -55, -30, 0, 4.8, fur, 2.3),
    ];
  }
  return [
    ...SIDES.flatMap((sx) => [17, -20].flatMap((y) => [cyl(sx * 7, y, 3.4, 3.4, 2, 32, fur, 1.2), ball(sx * 7, y + 1, 3.6, 4.2, 0, 3.5, fur)])),
    ball(0, -3, 11.5, 26, 25, 52, fur),
    ball(0, 14, 10.5, 11, 24, 53, fur),
    ball(0, -20, 11, 11, 27, 53, fur),
    ball(0, 25, 7.5, 8.5, 41, 63, fur),
    ...head(31, 63),
    cyl(0, -31, 2.3, 2.3, 42, 62, fur, 0.45),
  ];
}

function catParts(pose: FigureLook['pose'], fur: string): Part[] {
  const muzzle = mix(fur, '#ffffff', 0.35);
  const EYES = '#9fb33a';
  const NOSE = '#d98a8a';
  // Cabeza con hocico, nariz, ojos y orejas de punta, con el centro de la cabeza en (x, y, z).
  const head = (x: number, y: number, z: number, eyes = EYES): Part[] => [
    ball(x, y, 5.3, 5, z - 5.5, z + 5.5, fur),
    ball(x, y + 3.8, 2.7, 1.8, z - 4, z, muzzle),
    ball(x, y + 5.3, 0.9, 0.6, z - 0.9, z + 0.4, NOSE),
    ...SIDES.map((sx) => ball(x + sx * 2.1, y + 4.1, 0.95, 0.6, z + 0.9, z + 2.7, eyes)),
    ...SIDES.map((sx) => cyl(x + sx * 3.1, y - 0.7, 2.1, 1.5, z + 3.5, z + 9, fur, 0.08)),
  ];
  if (pose === 'sentado') {
    return [
      cyl(0, -1, 6.5, 7.2, 0, 17, fur, 0.62),
      ball(0, -2.5, 7.2, 7.8, 0, 11, fur),
      ball(0, 2.5, 4.8, 4.4, 6, 19, fur),
      ...SIDES.map((sx) => cyl(sx * 2.2, 4.8, 1.35, 1.35, 0, 12, fur)),
      ...head(0, 2.2, 22.5),
      box(-7.5, 5.5, 6.2, 8.6, 0, 2.6, fur, 1.2),
    ];
  }
  if (pose === 'tumbado') {
    // Hecho un ovillo, con los ojos cerrados.
    return [ball(0, -1, 12.5, 10, 0, 12, fur), ...head(5.5, 5.5, 9.25, DARK), box(-12, 3, 7, 10, 0, 3, fur, 1.4)];
  }
  return [
    ...SIDES.flatMap((sx) => [cyl(sx * 3.4, 10, 1.7, 1.7, 0, 15, fur, 1.15), cyl(sx * 3.4, -10, 1.9, 1.9, 0, 15, fur, 1.2)]),
    ball(0, -0.5, 6.5, 15, 11, 25.5, fur),
    ...head(0, 15.5, 25.5),
    cyl(0, -15.5, 1.4, 1.4, 20, 41, fur, 0.7),
  ];
}

// ---------------------------------------------------------------------------
// Modelo: piezas encajadas en su caja

export interface FigureModel {
  /** Piezas en los ejes del mueble (esquina trasera izquierda en el origen). */
  parts: Part[];
  width: number;
  depth: number;
  /** Alto por encima de su base (sentado, las piernas bajan de ella hasta el suelo). */
  height: number;
  /** Centro de la caja en las coordenadas del dibujo, desde el punto de apoyo. */
  cx: number;
  cy: number;
}

function rawParts(k: FigureKind, l: FigureLook, seat: number): Part[] {
  if (k === 'perro') return dogParts(l.pose, l.hair);
  if (k === 'gato') return catParts(l.pose, l.hair);
  return personParts(k, l, seat);
}

/** Lo que ocupa una pieza en planta y en alto: x0, x1, y0, y1, z1. */
function extent(p: Part): [number, number, number, number, number] {
  const z1 = p.z0 + p.h;
  if (p.k === 'box') return [p.x, p.x + p.w, p.y, p.y + p.d, z1];
  if (p.k === 'disc') return [p.cx - p.rx, p.cx + p.rx, p.y, p.y + p.d, z1];
  if (p.k === 'rod') return [p.x, p.x + p.w, p.cy - p.ry, p.cy + p.ry, z1];
  const t = p.k === 'cyl' ? Math.max(1, p.taper ?? 1) : 1;
  return [p.cx - p.rx * t, p.cx + p.rx * t, p.cy - p.ry * t, p.cy + p.ry * t, z1];
}

const shiftPart = (p: Part, dx: number, dy: number): Part =>
  p.k === 'box' ? { ...p, x: p.x + dx, y: p.y + dy } : p.k === 'disc' ? { ...p, cx: p.cx + dx, y: p.y + dy } : p.k === 'rod' ? { ...p, x: p.x + dx, cy: p.cy + dy } : { ...p, cx: p.cx + dx, cy: p.cy + dy };

const r1 = (v: number) => Math.round(v * 10) / 10;

const CACHE = new Map<string, FigureModel>();

/** Piezas y medidas de un habitante con un aspecto, sentado (si lo está) en un asiento a `seat` cm. */
export function figureModel(k: FigureKind, l: FigureLook, seat = 0): FigureModel {
  const s = l.pose === 'sentado' && !isPet(k) ? Math.round(seat) : 0;
  const key = `${k}|${l.pose}|${l.hair}|${l.skin}|${l.outfit}|${l.top}|${l.bottom}|${l.lift ?? 0}|${s}`;
  const hit = CACHE.get(key);
  if (hit) return hit;
  const raw = rawParts(k, l, s);
  let [x0, x1, y0, y1, z1] = [Infinity, -Infinity, Infinity, -Infinity, 0];
  for (const p of raw) {
    const e = extent(p);
    x0 = Math.min(x0, e[0]);
    x1 = Math.max(x1, e[1]);
    y0 = Math.min(y0, e[2]);
    y1 = Math.max(y1, e[3]);
    z1 = Math.max(z1, e[4]);
  }
  const model: FigureModel = { parts: raw.map((p) => shiftPart(p, -x0, -y0)), width: r1(x1 - x0), depth: r1(y1 - y0), height: r1(z1), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  if (CACHE.size > 400) CACHE.clear();
  CACHE.set(key, model);
  return model;
}

/** Aspecto de un mueble habitante (o el del catálogo si no lo tiene). */
export const lookOf = (k: FigureKind, f?: { figure?: FigureLook }): FigureLook => f?.figure ?? FIGURE_DEFAULTS[k];

/**
 * Símbolo del plano: las piezas vistas desde arriba, de su color, lo más alto encima (el pelo sobre
 * los hombros, los hombros sobre los brazos). Sin las muy pequeñas (ojos, nariz).
 */
export function figurePlan(parts: Part[]): Prim[] {
  const out: { top: number; area: number; prim: Prim }[] = [];
  for (const p of parts) {
    const [x0, x1, y0, y1, top] = extent(p);
    if (Math.max(x1 - x0, y1 - y0) < 2.4) continue;
    const color = p.color;
    const prim: Prim =
      p.k === 'box'
        ? { k: 'rect', x: x0, y: y0, w: x1 - x0, h: y1 - y0, r: Math.min(p.r ?? 0, (x1 - x0) / 2, (y1 - y0) / 2), color }
        : { k: 'ellipse', cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, rx: (x1 - x0) / 2, ry: (y1 - y0) / 2, color };
    out.push({ top, area: (x1 - x0) * (y1 - y0), prim });
  }
  return out.sort((a, b) => a.top - b.top || b.area - a.area).map((o) => o.prim);
}

// ---------------------------------------------------------------------------
// Catálogo

/** Se dibujan encima de todo en el plano: la persona sentada en el sofá, la tumbada en la cama. */
const ON_TOP = 999;

export const FIGURES: CatalogItem[] = FIGURE_KINDS.map((k) => {
  const m = figureModel(k, FIGURE_DEFAULTS[k]);
  const model = (f?: Placed) => figureModel(k, lookOf(k, f), f?.elevation ?? 0);
  return {
    id: FIGURE_TYPES[k],
    name: FIGURE_NAMES[k],
    cat: 'habitantes',
    figure: k,
    w: Math.round(m.width),
    d: Math.round(m.depth),
    h: Math.round(m.height),
    top: () => ON_TOP,
    plan: (_w, _d, f) => figurePlan(model(f).parts),
    body: (_w, _d, _h, f) => model(f).parts,
  };
});

// ---------------------------------------------------------------------------
// Dónde sentarse y dónde tumbarse

/**
 * Sitio para sentarse o tumbarse en un mueble: `at` es el punto de apoyo del habitante (la espalda en
 * el respaldo sentado, lo alto de la cabeza tumbado), `dir` hacia dónde mira o hacia los pies, `z` la
 * altura del asiento o del colchón y `lift` lo que se levanta la cabeza tumbado.
 */
export interface Support {
  at: Vec;
  dir: Vec;
  z: number;
  lift?: number;
  /** Sentado: del respaldo al borde del asiento. Si el muslo no llega, se sienta más adelante. */
  front?: number;
}

/** Punto y dirección en los ejes de un mueble (desde su esquina trasera izquierda) al plano. */
function onFurniture(f: Furniture) {
  const { ux, uy } = furnitureAxes(f.rotation);
  const sx = f.mirror ? -1 : 1;
  const dir = (dx: number, dy: number): Vec => ({ x: ux.x * sx * dx + uy.x * dy, y: ux.y * sx * dx + uy.y * dy });
  const at = (lx: number, ly: number): Vec => add({ x: f.x, y: f.y }, dir(lx - f.width / 2, ly - f.depth / 2));
  return { at, dir };
}

/** Respaldo y asiento de los sofás (como en build.ts: upholstered y chaiseSofa). */
function sofaSeat(w: number, d: number, h: number) {
  const { arm, back } = sofaDims(w, d);
  const frame = back * 0.55;
  return { arm, frame, cushion: Math.min(18, (d - frame) * 0.25), z: Math.min(42, h) };
}

const SOFA_SEATS: Record<string, number> = { 'sofa-2': 2, 'sofa-3': 3, sillon: 1 };
const DINING: Record<string, number> = { 'comedor-4': 2, 'comedor-6': 3 };
const BEDS: Record<string, number> = { 'cama-150': 2, 'cama-135': 2, 'cama-90': 1 };

/** Sitios para sentarse: las plazas de los sofás, las sillas (también las de las mesas de comedor) y los taburetes. */
export function seatsOf(f: Furniture): Support[] {
  const { at, dir } = onFurniture(f);
  const fwd = dir(0, 1);
  const { width: w, depth: d, height: h } = f;
  if (SOFA_SEATS[f.type]) {
    const n = SOFA_SEATS[f.type];
    const s = sofaSeat(w, d, h);
    const sw = (w - 2 * s.arm) / n;
    const back = s.frame + s.cushion;
    return Array.from({ length: n }, (_, i) => ({ at: at(s.arm + sw * (i + 0.5), back), dir: fwd, z: s.z, front: d - back }));
  }
  if (f.type === 'sofa-chaise') {
    const md = lim(95, d * 0.6);
    const cw = lim(95, w * 0.4);
    const frame = 20 * 0.55;
    const back = frame + Math.min(18, (md - frame) * 0.25);
    const sw = (w - cw - 18) / 2;
    return [0, 1].map((i) => ({ at: at(18 + sw * (i + 0.5), back), dir: fwd, z: Math.min(42, h), front: md - back }));
  }
  if (DINING[f.type]) {
    const n = DINING[f.type];
    const z = Math.min(45, 85);
    return Array.from({ length: n }, (_, i) => (w / n) * (i + 0.5)).flatMap((cx) => [
      { at: at(cx, 5), dir: fwd, z, front: 44.5 },
      { at: at(cx, d - 5), dir: dir(0, -1), z, front: 44.5 },
    ]);
  }
  if (f.type === 'silla') return [{ at: at(w / 2, 5), dir: fwd, z: Math.min(45, h), front: d - 5.5 }];
  if (f.type === 'silla-oficina') return [{ at: at(w / 2, d * 0.18 - 2), dir: fwd, z: Math.min(50, h), front: d * 0.72 + 2 }];
  if (f.type === 'taburete') return [{ at: at(w / 2, d / 2 - 12), dir: fwd, z: h, front: d / 2 + 12 }];
  return [];
}

/** Sitios para tumbarse: en las camas, en su almohada; en los sofás, a lo largo, y en la chaise longue. */
export function berthsOf(f: Furniture): Support[] {
  const { at, dir } = onFurniture(f);
  const { width: w, depth: d, height: h } = f;
  if (BEDS[f.type]) {
    const n = BEDS[f.type];
    const top = Math.min(50, h);
    const pw = (w - 12 - (n - 1) * 6) / n;
    return Array.from({ length: n }, (_, i) => ({ at: at(6 + i * (pw + 6) + pw / 2, 7 + 5), dir: dir(0, 1), z: top + 1.5, lift: 8.5 }));
  }
  if (f.type === 'sofa-2' || f.type === 'sofa-3') {
    const s = sofaSeat(w, d, h);
    const y = (s.frame + s.cushion + d) / 2;
    return [
      { at: at(s.arm + 1, y), dir: dir(1, 0), z: s.z, lift: 6 },
      { at: at(w - s.arm - 1, y), dir: dir(-1, 0), z: s.z, lift: 6 },
    ];
  }
  if (f.type === 'sofa-chaise') {
    const md = lim(95, d * 0.6);
    const cw = lim(95, w * 0.4);
    const frame = 20 * 0.55;
    const z = Math.min(42, h);
    return [
      { at: at(w - cw / 2, frame + Math.min(18, (d - frame) * 0.25)), dir: dir(0, 1), z, lift: 8 },
      { at: at(19, (frame + Math.min(18, (md - frame) * 0.25) + md) / 2), dir: dir(1, 0), z, lift: 6 },
    ];
  }
  return [];
}

/** Altura a la que se sube una mascota puesta en p: el asiento o el colchón que tenga debajo, o el suelo. */
function petSurface(plan: Plan, p: Vec, exclude?: Id): number {
  let z = 0;
  for (const f of Object.values(plan.furniture)) {
    if (f.id === exclude || isFigureType(f.type) || !pointInFurniture(f, p)) continue;
    const s = [...seatsOf(f), ...berthsOf(f)];
    if (s.length) z = Math.max(z, f.elevation + Math.max(...s.map((x) => x.z)));
  }
  return z;
}

/** El sitio libre más cercano a p en los muebles que hay en p (o a menos de tol cm). */
function nearestSupport(plan: Plan, p: Vec, list: (f: Furniture) => Support[], tol: number, exclude?: Id): Support | null {
  let best: Support | null = null;
  let bestD = Infinity;
  for (const f of Object.values(plan.furniture)) {
    if (f.id === exclude || isFigureType(f.type) || !pointInFurniture(f, p, tol)) continue;
    for (const s of list(f)) {
      // Cuenta desde el centro del sitio, no desde el respaldo o la almohada.
      const d = dist(p, add(s.at, mul(s.dir, 25)));
      if (d < bestD) {
        best = { ...s, z: s.z + f.elevation };
        bestD = d;
      }
    }
  }
  return best;
}

export type FigurePlacement = Pick<Furniture, 'x' | 'y' | 'rotation' | 'elevation' | 'width' | 'depth' | 'height' | 'figure'>;

/**
 * Dónde queda un habitante que se coloca o se mueve con su centro en p. Sentado, en la plaza más
 * cercana del sofá, el sillón o la silla que tenga debajo, de cara al frente; tumbado, en la cama
 * (en su almohada) o a lo largo del sofá; si no, en el suelo. Las mascotas se suben donde se suelten
 * (al sofá, a la cama) sin cambiar de giro. `tol`: hasta dónde busca un mueble alrededor de p;
 * `free`: sin encajarlo (Mayús).
 */
export function snapFigure(plan: Plan, f: Pick<Furniture, 'type' | 'rotation'> & { id?: Id; figure?: FigureLook }, p: Vec, opts: { tol?: number; free?: boolean } = {}): FigurePlacement {
  const k = figureKind(f.type) ?? 'hombre';
  const look: FigureLook = { ...lookOf(k, f) };
  delete look.lift;
  const floor = (elevation: number): FigurePlacement => {
    const m = figureModel(k, look, elevation);
    return { x: r1(p.x), y: r1(p.y), rotation: f.rotation, elevation, width: m.width, depth: m.depth, height: m.height, figure: look };
  };
  if (isPet(k)) return floor(opts.free ? 0 : petSurface(plan, p, f.id));
  if (opts.free || look.pose === 'pie') return floor(0);
  const s = nearestSupport(plan, p, look.pose === 'sentado' ? seatsOf : berthsOf, opts.tol ?? 4, f.id);
  if (!s) return floor(0);
  const l: FigureLook = s.lift && look.pose === 'tumbado' ? { ...look, lift: s.lift } : look;
  const m = figureModel(k, l, s.z);
  const rotation = normDeg(Math.round(((Math.atan2(-s.dir.x, s.dir.y) * 180) / Math.PI) * 10) / 10);
  const { ux, uy } = furnitureAxes(rotation);
  // En un asiento más hondo que el muslo (un niño en el sofá), más adelante: las rodillas, en el borde.
  const forward = look.pose === 'sentado' && s.front ? Math.max(0, s.front - thighReach(k) + 3) : 0;
  // El punto de apoyo (el origen del dibujo) va al sitio; el centro de la caja, a su distancia.
  const c = add(add(s.at, mul(s.dir, forward)), add(mul(ux, m.cx), mul(uy, m.cy)));
  return { x: r1(c.x), y: r1(c.y), rotation, elevation: r1(s.z), width: m.width, depth: m.depth, height: m.height, figure: l };
}

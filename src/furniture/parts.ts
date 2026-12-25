// Primitivas con las que se dibujan los muebles del catálogo: en 2D (símbolo de plano) y en 3D
// (cajas, cilindros y bolas), y las ayudas para componerlas. Ver catalog.ts.
//
// Coordenadas propias de cada mueble: origen en la esquina trasera izquierda, x a lo ancho (0…w) e
// y a lo hondo (0…d), de la trasera (contra la pared) al frente. Alturas desde la base del mueble.

/** Relleno en el plano: el del papel, ninguno, oscuro, vidrio o el verde de las plantas. */
export type Fill = 'paper' | 'none' | 'dark' | 'glass' | 'plant';

/** `color` rellena la figura de ese color, en vez del relleno `fill` (los habitantes). */
export type Prim =
  | { k: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill?: Fill; dash?: boolean; color?: string }
  | { k: 'line'; x1: number; y1: number; x2: number; y2: number; dash?: boolean }
  | { k: 'ellipse'; cx: number; cy: number; rx: number; ry: number; fill?: Fill; dash?: boolean; color?: string }
  | { k: 'poly'; pts: [number, number][]; fill?: Fill; dash?: boolean; color?: string };

/**
 * Material en 3D: el blanco de los muebles (o el color que lleve la pieza), oscuro, vidrio, la luz de
 * una pantalla encendida o un espejo.
 */
export type Mat = 'furn' | 'dark' | 'glass' | 'light' | 'mirror';

/**
 * Acabados de los muebles, con su color y cómo refleja la luz: maderas, telas, lacados, piedra,
 * metales, cerámica, cristal negro y luces (una pantalla, las brasas, las llamas). Solo se ven con «Acabados»
 * encendido; sin él, los muebles son la maqueta blanca del artefacto.
 */
export const FIN = {
  oak: { color: '#c39a6b', rough: 0.6 },
  oakLight: { color: '#dcc29b', rough: 0.6 },
  walnut: { color: '#6f4a31', rough: 0.55 },
  fabric: { color: '#a29d93', rough: 0.95 },
  fabricDark: { color: '#4b5157', rough: 0.95 },
  fabricWarm: { color: '#b8a385', rough: 0.95 },
  cushion: { color: '#c99a3d', rough: 0.95 },
  linen: { color: '#f2efe8', rough: 0.95 },
  duvet: { color: '#a8b7c3', rough: 0.95 },
  mattress: { color: '#f5f3ee', rough: 0.9 },
  rug: { color: '#c9b99f', rough: 1 },
  lacquer: { color: '#f1efea', rough: 0.4 },
  lacquerGrey: { color: '#d3d0c8', rough: 0.4 },
  plinth: { color: '#4f5357', rough: 0.6 },
  stone: { color: '#e8e6e1', rough: 0.22 },
  stoneDark: { color: '#5b5d5f', rough: 0.5 },
  plaster: { color: '#ece9e3', rough: 0.95 },
  steel: { color: '#c7cacc', rough: 0.3, metal: 0.85 },
  steelDark: { color: '#8b9094', rough: 0.35, metal: 0.8 },
  chrome: { color: '#e4e6e8', rough: 0.12, metal: 1 },
  blackMetal: { color: '#2a2c2f', rough: 0.45, metal: 0.6 },
  brass: { color: '#c9a24c', rough: 0.3, metal: 0.9 },
  ceramic: { color: '#fafaf8', rough: 0.12 },
  ceramicShade: { color: '#c3cbcf', rough: 0.15 },
  blackGlass: { color: '#141618', rough: 0.08 },
  rubber: { color: '#26282a', rough: 0.9 },
  soot: { color: '#1d1c1b', rough: 1 },
  bookRed: { color: '#9c3b32', rough: 0.8 },
  bookNavy: { color: '#2e4566', rough: 0.8 },
  bookGreen: { color: '#4f6b4a', rough: 0.8 },
  bookOchre: { color: '#c79a3c', rough: 0.8 },
  bookCream: { color: '#e9e0cc', rough: 0.8 },
  bookGrey: { color: '#6d7175', rough: 0.8 },
  lamp: { color: '#fff4dc', rough: 0.9, emissive: '#ffd27a' },
  ember: { color: '#e0581c', rough: 0.9, emissive: '#ff4a0a' },
  flame: { color: '#ffb03a', rough: 0.9, emissive: '#ff7a00' },
  // Menaje de cocina: barro, esmaltes, cobre, lo que hay en los tarros y las hierbas de una maceta.
  terracotta: { color: '#c4683f', rough: 0.85 },
  glazeSage: { color: '#a3b59c', rough: 0.2 },
  glazeBlue: { color: '#3f5f80', rough: 0.2 },
  copper: { color: '#b87346', rough: 0.3, metal: 0.9 },
  pasta: { color: '#e3c27a', rough: 0.85 },
  rice: { color: '#f3efe2', rough: 0.85 },
  lentils: { color: '#9a5b34', rough: 0.85 },
  herb: { color: '#5d8f4e', rough: 0.9 },
  // Las marcas de las tomas de agua: caliente y fría.
  hotMark: { color: '#c4473a', rough: 0.5 },
  coldMark: { color: '#2f63a6', rough: 0.5 },
} as const satisfies Record<string, { color: string; rough: number; metal?: number; emissive?: string }>;

export type Fin = keyof typeof FIN;

/**
 * `color` pinta la pieza siempre (plantas, cuadros, telas de los complementos); `fin` le pone el
 * acabado de mueble (solo con «Acabados»); sin ninguno, el material `m`. `r` redondea las aristas
 * de una caja (cojines, colchones, encimeras).
 */
export type Part =
  | { k: 'box'; x: number; y: number; w: number; d: number; z0: number; h: number; m: Mat; color?: string; fin?: Fin; r?: number }
  | {
      k: 'cyl';
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      z0: number;
      h: number;
      m: Mat;
      color?: string;
      fin?: Fin;
      /** Radio de arriba en partes del de abajo: más de 1, se abre (una maceta); menos, se cierra (una pantalla). */
      taper?: number;
    }
  /** Elipsoide metido en la caja de cx ± rx, cy ± ry y z0…z0 + h: copas, hojas, flores, discos de reloj. */
  | { k: 'ball'; cx: number; cy: number; rx: number; ry: number; z0: number; h: number; m: Mat; color?: string; fin?: Fin }
  /**
   * Disco plano de cara al frente, como una moneda contra la pared: redondo u ovalado, de cx ± rx a lo
   * ancho, z0…z0 + h de alto y y…y + d de grueso. Espejos redondos y sus marcos.
   */
  | { k: 'disc'; cx: number; y: number; d: number; rx: number; z0: number; h: number; m: Mat; color?: string; fin?: Fin }
  /**
   * Cilindro tumbado a lo ancho, con el eje de lado a lado (paralelo a la pared): de x a x + w, cy ± ry a
   * lo hondo y z0…z0 + h de alto. El depósito de un calentador horizontal.
   */
  | { k: 'rod'; x: number; w: number; cy: number; ry: number; z0: number; h: number; m: Mat; color?: string; fin?: Fin };

// ---------------------------------------------------------------------------
// Ayudas

type RectOpts = { r?: number; fill?: Fill; dash?: boolean };
export const rect = (x: number, y: number, w: number, h: number, o: RectOpts = {}): Prim => ({ k: 'rect', x, y, w, h, ...o });
export const line = (x1: number, y1: number, x2: number, y2: number, dash = false): Prim => ({ k: 'line', x1, y1, x2, y2, dash });
export const ellipse = (cx: number, cy: number, rx: number, ry: number, o: { fill?: Fill; dash?: boolean } = {}): Prim => ({ k: 'ellipse', cx, cy, rx, ry, ...o });
export const circle = (cx: number, cy: number, r: number, o: { fill?: Fill; dash?: boolean } = {}) => ellipse(cx, cy, r, r, o);
export const box = (x: number, y: number, w: number, d: number, z0: number, h: number, m: Mat = 'furn'): Part => ({ k: 'box', x, y, w, d, z0, h, m });
export const cyl = (cx: number, cy: number, rx: number, ry: number, z0: number, h: number, m: Mat = 'furn'): Part => ({ k: 'cyl', cx, cy, rx, ry, z0, h, m });
export const lim = (v: number, max: number) => Math.min(v, max);

// ---------------------------------------------------------------------------
// Piezas con acabado, para los muebles

/** Caja con acabado (y aristas redondeadas de radio r, si se da). */
export const fbox = (x: number, y: number, w: number, d: number, z0: number, h: number, fin: Fin, r?: number, m: Mat = 'furn'): Part => ({
  k: 'box',
  x,
  y,
  w,
  d,
  z0,
  h,
  m,
  fin,
  ...(r ? { r } : {}),
});
/** Cilindro redondo con acabado, que se abre (taper > 1) o se cierra hacia arriba. */
export const fcyl = (cx: number, cy: number, r: number, z0: number, h: number, fin: Fin, taper = 1, m: Mat = 'furn'): Part => ({
  k: 'cyl',
  cx,
  cy,
  rx: r,
  ry: r,
  z0,
  h,
  m,
  fin,
  ...(taper !== 1 ? { taper } : {}),
});
/** Cilindro tumbado a lo ancho con acabado (ver Part). */
export const frod = (x: number, w: number, cy: number, ry: number, z0: number, h: number, fin: Fin, m: Mat = 'furn'): Part => ({ k: 'rod', x, w, cy, ry, z0, h, m, fin });
/** Disco de cara al frente con acabado (la puerta de una lavadora). */
export const fdisc = (cx: number, y: number, d: number, rx: number, z0: number, h: number, fin: Fin, m: Mat = 'furn'): Part => ({ k: 'disc', cx, y, d, rx, z0, h, m, fin });

/** Cuatro patas cuadradas en las esquinas. */
export const legs = (w: number, d: number, h: number, s = 5, inset = 3): Part[] => [
  box(inset, inset, s, s, 0, h),
  box(w - inset - s, inset, s, s, 0, h),
  box(inset, d - inset - s, s, s, 0, h),
  box(w - inset - s, d - inset - s, s, s, 0, h),
];

// ---------------------------------------------------------------------------
// Piezas de color, para los complementos

/** Caja de color. */
export const cbox = (x: number, y: number, w: number, d: number, z0: number, h: number, color: string): Part => ({ k: 'box', x, y, w, d, z0, h, m: 'furn', color });
/** Cilindro redondo de color, que se abre (taper > 1) o se cierra (taper < 1) hacia arriba. */
export const ccyl = (cx: number, cy: number, r: number, z0: number, h: number, color: string, taper = 1): Part => ({ k: 'cyl', cx, cy, rx: r, ry: r, z0, h, m: 'furn', color, ...(taper !== 1 ? { taper } : {}) });
/** Bola (elipsoide) de color. */
export const cball = (cx: number, cy: number, rx: number, ry: number, z0: number, h: number, color: string): Part => ({ k: 'ball', cx, cy, rx, ry, z0, h, m: 'furn', color });
/** Disco de cara al frente (ver Part), de un material: un espejo redondo, una luz en anillo. */
export const disc = (cx: number, y: number, d: number, rx: number, z0: number, h: number, m: Mat): Part => ({ k: 'disc', cx, y, d, rx, z0, h, m });
/** Disco de color de cara al frente: el marco de un espejo redondo. */
export const cdisc = (cx: number, y: number, d: number, rx: number, z0: number, h: number, color: string): Part => ({ k: 'disc', cx, y, d, rx, z0, h, m: 'furn', color });
/** Bola de un material (la luz de una bombilla). */
export const ball = (cx: number, cy: number, rx: number, ry: number, z0: number, h: number, m: Mat): Part => ({ k: 'ball', cx, cy, rx, ry, z0, h, m });

/** Una planta vista desde arriba: roseta de `n` hojas, con las puntas en r y los huecos en r · inner. */
export function rosette(cx: number, cy: number, r: number, n = 8, inner = 0.55, turn = 0): Prim {
  const pts: [number, number][] = [];
  for (let i = 0; i < 2 * n; i++) {
    const a = turn + (i * Math.PI) / n - Math.PI / 2;
    const rr = i % 2 ? r * inner : r;
    pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
  }
  return { k: 'poly', pts, fill: 'plant' };
}

/** Colores de los complementos: verdes, barro, maderas, metales, telas y los de los cuadros. */
export const C = {
  leaf: '#5d8f4e',
  leafDark: '#3e6a3c',
  leafLight: '#8cb575',
  olive: '#8b9a6a',
  cactus: '#5a8a5c',
  terracotta: '#c4683f',
  clay: '#d6b38c',
  concrete: '#a9a59d',
  ceramic: '#f1eee7',
  ceramicDark: '#2f3a40',
  soil: '#5a4433',
  wood: '#b0835a',
  woodDark: '#6f4a2d',
  brass: '#c9a24c',
  gold: '#b8923e',
  chrome: '#b9bfc4',
  black: '#2a2f33',
  linen: '#ebe4d5',
  sand: '#e4d5b8',
  cream: '#f5f0e4',
  ochre: '#d8a23e',
  coral: '#e07a5f',
  teal: '#3f8f8a',
  navy: '#2e4a6b',
  sky: '#a9cfe4',
  blush: '#e8b9a6',
  red: '#c4473a',
  blue: '#2f63a6',
  yellow: '#efc33a',
  orange: '#ef8a2a',
  lemon: '#f0d34a',
  apple: '#b8383a',
  purple: '#8e5aa8',
  pink: '#e58fb0',
  white: '#fbfaf6',
} as const;

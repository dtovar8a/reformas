// Primitivas con las que se dibujan los muebles del catálogo: en 2D (símbolo de plano) y en 3D
// (cajas, cilindros y bolas), y las ayudas para componerlas. Ver catalog.ts.
//
// Coordenadas propias de cada mueble: origen en la esquina trasera izquierda, x a lo ancho (0…w) e
// y a lo hondo (0…d), de la trasera (contra la pared) al frente. Alturas desde la base del mueble.

/** Relleno en el plano: el del papel, ninguno, oscuro, vidrio o el verde de las plantas. */
export type Fill = 'paper' | 'none' | 'dark' | 'glass' | 'plant';

export type Prim =
  | { k: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill?: Fill; dash?: boolean }
  | { k: 'line'; x1: number; y1: number; x2: number; y2: number; dash?: boolean }
  | { k: 'ellipse'; cx: number; cy: number; rx: number; ry: number; fill?: Fill; dash?: boolean }
  | { k: 'poly'; pts: [number, number][]; fill?: Fill; dash?: boolean };

/**
 * Material en 3D: el blanco de los muebles (o el color que lleve la pieza), oscuro, vidrio, la luz de
 * una pantalla encendida o un espejo.
 */
export type Mat = 'furn' | 'dark' | 'glass' | 'light' | 'mirror';

/** `color` pinta la pieza (plantas, cuadros, telas…); sin él, el material. */
export type Part =
  | { k: 'box'; x: number; y: number; w: number; d: number; z0: number; h: number; m: Mat; color?: string }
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
      /** Radio de arriba en partes del de abajo: más de 1, se abre (una maceta); menos, se cierra (una pantalla). */
      taper?: number;
    }
  /** Elipsoide metido en la caja de cx ± rx, cy ± ry y z0…z0 + h: copas, hojas, flores, discos de reloj. */
  | { k: 'ball'; cx: number; cy: number; rx: number; ry: number; z0: number; h: number; m: Mat; color?: string }
  /**
   * Disco plano de cara al frente, como una moneda contra la pared: redondo u ovalado, de cx ± rx a lo
   * ancho, z0…z0 + h de alto y y…y + d de grueso. Espejos redondos y sus marcos.
   */
  | { k: 'disc'; cx: number; y: number; d: number; rx: number; z0: number; h: number; m: Mat; color?: string };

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

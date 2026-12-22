// Habitantes: personas (hombre, mujer, niño, niña) y mascotas (perro, gato) para ver la casa vivida y
// a escala. Son muebles del catálogo con un aspecto propio (FigureLook): postura, pelo, piel y ropa.
// Aquí van los datos y las reglas sin dibujo; las piezas 2D y 3D y cómo se sientan o se tumban en
// los muebles están en furniture/figures.ts.

import type { FigureLook, FigurePose, Outfit } from './types';

export type FigureKind = 'hombre' | 'mujer' | 'nino' | 'nina' | 'perro' | 'gato';

export const FIGURE_KINDS: FigureKind[] = ['hombre', 'mujer', 'nino', 'nina', 'perro', 'gato'];

/** Tipo del catálogo de cada habitante. */
export const FIGURE_TYPES: Record<FigureKind, string> = {
  hombre: 'persona-hombre',
  mujer: 'persona-mujer',
  nino: 'persona-nino',
  nina: 'persona-nina',
  perro: 'mascota-perro',
  gato: 'mascota-gato',
};

export const FIGURE_NAMES: Record<FigureKind, string> = { hombre: 'Hombre', mujer: 'Mujer', nino: 'Niño', nina: 'Niña', perro: 'Perro', gato: 'Gato' };

const BY_TYPE = new Map(FIGURE_KINDS.map((k) => [FIGURE_TYPES[k], k]));

/** Qué habitante es un tipo del catálogo, o null si es un mueble. */
export const figureKind = (type: string): FigureKind | null => BY_TYPE.get(type) ?? null;

export const isFigureType = (type: string): boolean => BY_TYPE.has(type);

export const isPet = (k: FigureKind): boolean => k === 'perro' || k === 'gato';

export const isFemale = (k: FigureKind): boolean => k === 'mujer' || k === 'nina';

export const isChild = (k: FigureKind): boolean => k === 'nino' || k === 'nina';

export const FIGURE_POSES: FigurePose[] = ['pie', 'sentado', 'tumbado'];

/** Nombre de la postura, con el género del habitante (sentada, tumbada). */
export function poseLabel(pose: FigurePose, k: FigureKind): string {
  if (pose === 'pie') return 'De pie';
  const a = isFemale(k) ? 'a' : 'o';
  return pose === 'sentado' ? `Sentad${a}` : `Tumbad${a}`;
}

export const OUTFITS: { id: Outfit; label: string }[] = [
  { id: 'pijama', label: 'Pijama' },
  { id: 'deporte', label: 'Deportiva' },
  { id: 'casual', label: 'Casual' },
  { id: 'elegante', label: 'Elegante' },
];

/**
 * Prendas de cada ropa, para poner nombre a sus colores. Con `bottom` a null va de un solo color: el
 * pijama entero o el vestido (que llevan las mujeres y las niñas con la ropa elegante).
 */
export function garments(k: FigureKind, outfit: Outfit): { top: string; bottom: string | null } {
  switch (outfit) {
    case 'pijama':
      return { top: 'Pijama', bottom: null };
    case 'deporte':
      return { top: 'Camiseta', bottom: isFemale(k) ? 'Mallas' : 'Pantalón corto' };
    case 'casual':
      return { top: 'Jersey', bottom: 'Pantalón' };
    case 'elegante':
      return isFemale(k) ? { top: 'Vestido', bottom: null } : { top: 'Chaqueta', bottom: 'Pantalón' };
  }
}

export interface Swatch {
  label: string;
  color: string;
}

export const HAIR_COLORS: Swatch[] = [
  { label: 'Negro', color: '#231f1c' },
  { label: 'Castaño oscuro', color: '#3f2a1e' },
  { label: 'Castaño', color: '#6b4528' },
  { label: 'Castaño claro', color: '#946640' },
  { label: 'Rubio', color: '#d6b36e' },
  { label: 'Pelirrojo', color: '#a24a24' },
  { label: 'Canoso', color: '#a9a7a2' },
  { label: 'Blanco', color: '#e6e3dc' },
];

export const SKIN_TONES: Swatch[] = [
  { label: 'Muy clara', color: '#f3d6c3' },
  { label: 'Clara', color: '#e5b996' },
  { label: 'Media', color: '#c99268' },
  { label: 'Morena', color: '#9a6440' },
  { label: 'Oscura', color: '#6a4129' },
];

export const CLOTH_COLORS: Swatch[] = [
  { label: 'Blanco', color: '#f4f2ec' },
  { label: 'Gris claro', color: '#c9c9c4' },
  { label: 'Gris oscuro', color: '#55595d' },
  { label: 'Negro', color: '#25272a' },
  { label: 'Azul marino', color: '#2e4a6b' },
  { label: 'Vaquero', color: '#4a6a92' },
  { label: 'Azul cielo', color: '#9cc3dc' },
  { label: 'Verde', color: '#4f7d52' },
  { label: 'Oliva', color: '#7d7b4e' },
  { label: 'Mostaza', color: '#d8a23e' },
  { label: 'Teja', color: '#c4683f' },
  { label: 'Rojo', color: '#b8383a' },
  { label: 'Burdeos', color: '#6e2633' },
  { label: 'Rosa', color: '#e3a1b4' },
  { label: 'Lila', color: '#a48cc4' },
  { label: 'Beige', color: '#d9c8a9' },
  { label: 'Marrón', color: '#7a5536' },
];

export const FUR_COLORS: Swatch[] = [
  { label: 'Negro', color: '#2a2725' },
  { label: 'Marrón', color: '#6b4429' },
  { label: 'Canela', color: '#b9814a' },
  { label: 'Dorado', color: '#d8b06a' },
  { label: 'Crema', color: '#eadbbd' },
  { label: 'Blanco', color: '#f3f0e9' },
  { label: 'Gris', color: '#8a8c8e' },
  { label: 'Naranja', color: '#d07f36' },
];

const look = (hair: string, outfit: Outfit, top: string, bottom: string, skin = '#e5b996'): FigureLook => ({ pose: 'pie', hair, skin, outfit, top, bottom });

/** Aspecto con el que sale cada habitante del catálogo. */
export const FIGURE_DEFAULTS: Record<FigureKind, FigureLook> = {
  hombre: look('#6b4528', 'casual', '#2e4a6b', '#c9c9c4'),
  mujer: look('#3f2a1e', 'casual', '#c4683f', '#4a6a92'),
  nino: look('#d6b36e', 'deporte', '#4f7d52', '#2e4a6b'),
  nina: look('#946640', 'casual', '#d8a23e', '#4a6a92'),
  perro: look('#b9814a', 'casual', '#f4f2ec', '#f4f2ec'),
  gato: look('#8a8c8e', 'casual', '#f4f2ec', '#f4f2ec'),
};

const HEX = /^#[0-9a-f]{6}$/i;

/** Limpia el aspecto leído de disco: lo que falte o no valga, el del catálogo. */
export function sanitizeLook(input: unknown, k: FigureKind): FigureLook {
  const d = FIGURE_DEFAULTS[k];
  const src = (input && typeof input === 'object' ? input : {}) as Partial<FigureLook>;
  const color = (v: unknown, def: string) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : def);
  const out: FigureLook = {
    pose: FIGURE_POSES.includes(src.pose as FigurePose) ? (src.pose as FigurePose) : d.pose,
    hair: color(src.hair, d.hair),
    skin: color(src.skin, d.skin),
    outfit: OUTFITS.some((o) => o.id === src.outfit) ? (src.outfit as Outfit) : d.outfit,
    top: color(src.top, d.top),
    bottom: color(src.bottom, d.bottom),
  };
  const lift = typeof src.lift === 'number' && Number.isFinite(src.lift) ? Math.min(30, Math.max(0, src.lift)) : 0;
  if (lift > 0 && out.pose === 'tumbado') out.lift = lift;
  return out;
}

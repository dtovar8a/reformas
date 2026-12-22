// Detección automática de muros, puertas y ventanas en el plano importado (sin IA: geometría y
// umbrales). Todas las medidas en centímetros, en coordenadas del plano.

import type { OpeningKind, Vec, WallKind } from '../../model/types';

export interface DetectParams {
  /** Grosor mínimo de un muro, en cm. Lo más fino (texto, cotas, muebles, hojas de puerta) no cuenta. */
  minThickness: number;
  /** Grosor máximo de un muro, en cm. */
  maxThickness: number;
  /** Umbral de oscuro de la imagen (0–255); null para calcularlo solo. */
  threshold: number | null;
  /** Buscar puertas y ventanas en los huecos de los muros. */
  openings: boolean;
}

export const DEFAULT_DETECT: DetectParams = { minThickness: 6, maxThickness: 50, threshold: null, openings: true };

/** Trozo de muro encontrado en el dibujo: su eje y su grosor. window: banda con líneas dentro (ventana). */
export interface Piece {
  a: Vec;
  b: Vec;
  t: number;
  window?: boolean;
}

/** ¿Hay algo dibujado en este punto (o muy cerca)? */
export type Ink = (p: Vec) => boolean;

export interface DetectedWall {
  id: string;
  a: Vec;
  b: Vec;
  thickness: number;
  kind: WallKind;
}

export interface DetectedOpening {
  id: string;
  wallId: string;
  kind: OpeningKind;
  /** Distancias desde el extremo a del muro al principio y al final del hueco. */
  from: number;
  to: number;
  hinge: 'a' | 'b';
  side: 1 | -1;
}

/** Pilar encontrado en una capa de pilares: centro, medidas y giro (los redondos, con su diámetro). */
export interface DetectedPillar {
  id: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  rotation: number;
  round: boolean;
}

export interface Detection {
  walls: DetectedWall[];
  openings: DetectedOpening[];
  /** Pilares de las capas de pilares (solo con las líneas de un DXF). */
  pillars?: DetectedPillar[];
}

/** Medidas de los huecos que se buscan, en cm. */
export const GAP_MIN = 45;
export const GAP_MAX = 320;
/** Longitud mínima de un muro detectado, en cm. */
export const MIN_WALL = 20;
/** A partir de este grosor, el muro se da por exterior. */
export const EXTERIOR_FROM = 20;

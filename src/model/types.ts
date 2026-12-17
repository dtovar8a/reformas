// Modelo del plano. Todas las medidas en centímetros; el eje y crece hacia abajo, como en pantalla.

export type Id = string;

export interface Vec {
  x: number;
  y: number;
}

export interface PlanNode {
  id: Id;
  x: number;
  y: number;
}

export type WallKind = 'exterior' | 'tabique' | 'carga';

export interface Wall {
  id: Id;
  /** Nudo de inicio. */
  a: Id;
  /** Nudo final. */
  b: Id;
  thickness: number;
  height: number;
  kind: WallKind;
}

export type OpeningKind = 'abatible' | 'corredera' | 'empotrada' | 'paso' | 'ventana' | 'balconera';

export interface Opening {
  id: Id;
  wallId: Id;
  kind: OpeningKind;
  /** Distancia desde el nudo a del muro hasta el centro del hueco. */
  offset: number;
  width: number;
  /** Altura del antepecho (0 en puertas). */
  sill: number;
  /** Altura del dintel. */
  head: number;
  /** Extremo del hueco donde van las bisagras, o hacia donde se recoge la corredera. */
  hinge: 'a' | 'b';
  /** Lado del muro hacia el que abre la puerta: 1 sigue la normal del muro, -1 el contrario. */
  side: 1 | -1;
  /** Puerta de entrada a la vivienda. */
  entry?: boolean;
}

export interface Plan {
  nodes: Record<Id, PlanNode>;
  walls: Record<Id, Wall>;
  openings: Record<Id, Opening>;
}

/** Posición y escala del plano de fondo (forma parte del deshacer). */
export interface BgPlacement {
  /** Centro de la imagen en el plano, en cm. */
  cx: number;
  cy: number;
  cmPerPx: number;
  /** Giro en grados. */
  rotation: number;
  calibrated: boolean;
}

/** Fichero del plano de fondo y opciones de vista (fuera del deshacer). */
export interface BgImage {
  file: string;
  widthPx: number;
  heightPx: number;
  opacity: number;
  visible: boolean;
  /** Nombre del fichero que importó el usuario. */
  source: string;
}

export type Background = BgImage & BgPlacement;

export const FORMAT = 1;

export interface ProjectMeta {
  format: number;
  id: Id;
  name: string;
  address: string;
  notes: string;
  created: string;
  modified: string;
  background: Background | null;
}

export interface Draft {
  format: number;
  plan: Plan;
  /** Versión de la que parte el borrador. */
  baseVersion: Id | null;
  modified: string;
}

export interface Version {
  format: number;
  id: Id;
  number: number;
  name: string;
  note: string;
  date: string;
  /** Versión de la que parte. */
  parent: Id | null;
  plan: Plan;
}

export type VersionInfo = Omit<Version, 'plan'>;

export const WALL_DEFAULTS: Record<WallKind, { thickness: number; label: string }> = {
  exterior: { thickness: 30, label: 'Exterior' },
  tabique: { thickness: 10, label: 'Tabique' },
  carga: { thickness: 25, label: 'De carga' },
};

export const WALL_HEIGHT = 260;

export const OPENING_DEFAULTS: Record<OpeningKind, { width: number; sill: number; head: number; label: string }> = {
  abatible: { width: 80, sill: 0, head: 210, label: 'Abatible' },
  corredera: { width: 80, sill: 0, head: 210, label: 'Corredera' },
  empotrada: { width: 80, sill: 0, head: 210, label: 'Corredera empotrada' },
  paso: { width: 90, sill: 0, head: 210, label: 'Paso sin puerta' },
  ventana: { width: 120, sill: 90, head: 215, label: 'Ventana' },
  balconera: { width: 140, sill: 0, head: 215, label: 'Balconera' },
};

export const DOOR_KINDS: OpeningKind[] = ['abatible', 'corredera', 'empotrada', 'paso'];
export const WINDOW_KINDS: OpeningKind[] = ['ventana', 'balconera'];

export function isWindowKind(kind: OpeningKind): boolean {
  return kind === 'ventana' || kind === 'balconera';
}

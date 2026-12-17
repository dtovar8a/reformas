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

/** "separacion" es una línea sin muro que solo sirve para dividir estancias (salón y cocina abiertos, por ejemplo). */
export type WallKind = 'exterior' | 'tabique' | 'carga' | 'separacion';

export const isSeparator = (w: { kind: WallKind }): boolean => w.kind === 'separacion';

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

export type OpeningKind = 'abatible' | 'doble' | 'corredera' | 'empotrada' | 'paso' | 'ventana' | 'balconera';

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
  /** Puerta doble exterior (a una terraza o un balcón): hojas acristaladas. */
  exterior?: boolean;
}

export type RoomUse = 'dia' | 'noche' | 'trabajo' | 'agua' | 'paso' | 'exterior';

/**
 * Nombre y uso de una estancia. Las estancias se detectan solas a partir de los muros; esta etiqueta
 * se asigna a la estancia que contiene su punto (x, y), que es también donde se dibuja el nombre.
 */
export interface RoomTag {
  id: Id;
  x: number;
  y: number;
  name: string;
  use: RoomUse | null;
  /** Acabados de la estancia (suelo, pintura, alicatado). */
  finish?: RoomFinish;
}

export type FloorKind = 'tarima' | 'laminado' | 'vinilico' | 'porcelanico' | 'ceramico' | 'microcemento' | 'terrazo' | 'moqueta';

/** Acabados de una estancia. Lo que no se pone queda sin definir (no cuenta en las mediciones). */
export interface RoomFinish {
  floor?: FloorKind;
  /** Color del suelo; sin poner, el de su tipo. */
  floorColor?: string;
  /** Color de la pintura de las paredes; sin poner, sin pintar. */
  paint?: string;
  /** Altura del alicatado en cm desde el suelo; 0 o sin poner, sin alicatar; TILE_FULL, hasta el techo. */
  tile?: number;
  tileColor?: string;
}

/** Alicatado hasta el techo (la altura de cada muro). */
export const TILE_FULL = 999;

/**
 * Mueble colocado en el plano. Sus medidas son las reales (no cambian al fijar la escala).
 * Ejes propios: x a lo ancho y, a lo hondo, de la trasera (la que va contra la pared) al frente.
 */
export interface Furniture {
  id: Id;
  /** Tipo del catálogo (cama-doble, sofa-3…). */
  type: string;
  /** Nombre propio; vacío para usar el del catálogo. */
  label: string;
  /** Centro en planta. */
  x: number;
  y: number;
  /** Giro en grados, en el sentido de las agujas del reloj en pantalla. */
  rotation: number;
  width: number;
  depth: number;
  height: number;
  /** Altura a la que empieza (muebles altos de cocina, campana…). */
  elevation: number;
  /** Reflejado de izquierda a derecha (chaise longue a la izquierda…). */
  mirror: boolean;
}

export type FixtureKind =
  | 'enchufe'
  | 'enchufe-doble'
  | 'toma-cocina'
  | 'interruptor'
  | 'conmutador'
  | 'luz-techo'
  | 'aplique'
  | 'tv'
  | 'datos'
  | 'termostato'
  | 'agua-fria'
  | 'agua-caliente'
  | 'desague';

/** Punto de instalación: enchufe, interruptor, punto de luz, toma de agua… */
export interface Fixture {
  id: Id;
  kind: FixtureKind;
  x: number;
  y: number;
  /** Hacia dónde mira, en grados (en los de pared, hacia dentro de la estancia). */
  rotation: number;
  /** Altura desde el suelo en cm. */
  height: number;
}

export interface Plan {
  nodes: Record<Id, PlanNode>;
  walls: Record<Id, Wall>;
  openings: Record<Id, Opening>;
  rooms: Record<Id, RoomTag>;
  furniture: Record<Id, Furniture>;
  fixtures: Record<Id, Fixture>;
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
  /** Fichero con las líneas del PDF o DXF (para detectar los muros con más precisión). */
  vector?: string;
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
  separacion: { thickness: 0, label: 'Separación' },
};

/** Usos de las estancias, con las zonas y colores del artefacto de la reforma. */
export const ROOM_USES: Record<RoomUse, { label: string; hint: string }> = {
  dia: { label: 'Zona de día', hint: 'Salón, comedor, cocina' },
  noche: { label: 'Zona de noche', hint: 'Dormitorios, vestidor' },
  trabajo: { label: 'Trabajo', hint: 'Despacho, estudio' },
  agua: { label: 'Húmedas y servicio', hint: 'Baños, galería, lavadero, despensa' },
  paso: { label: 'Paso', hint: 'Recibidor, pasillo, distribuidor' },
  exterior: { label: 'Exterior', hint: 'Terraza, balcón, patio' },
};

export const ROOM_USE_ORDER: RoomUse[] = ['dia', 'noche', 'trabajo', 'agua', 'paso', 'exterior'];

/** Nombres habituales y el uso que se les pone al elegirlos. */
export const ROOM_NAMES: [string, RoomUse][] = [
  ['Salón', 'dia'],
  ['Comedor', 'dia'],
  ['Cocina', 'dia'],
  ['Salón-comedor', 'dia'],
  ['Salón-cocina-comedor', 'dia'],
  ['Dormitorio principal', 'noche'],
  ['Dormitorio', 'noche'],
  ['Vestidor', 'noche'],
  ['Despacho', 'trabajo'],
  ['Estudio', 'trabajo'],
  ['Baño', 'agua'],
  ['Aseo', 'agua'],
  ['Galería', 'agua'],
  ['Lavadero', 'agua'],
  ['Despensa', 'agua'],
  ['Recibidor', 'paso'],
  ['Pasillo', 'paso'],
  ['Distribuidor', 'paso'],
  ['Terraza', 'exterior'],
  ['Balcón', 'exterior'],
  ['Patio', 'exterior'],
];

/** Uso que corresponde a un nombre, mirando el principio ("Dormitorio 2" → noche). */
export function useForName(name: string): RoomUse | null {
  const n = name.trim().toLowerCase();
  if (!n) return null;
  let best: [string, RoomUse] | null = null;
  for (const entry of ROOM_NAMES) {
    const k = entry[0].toLowerCase();
    if ((n === k || n.startsWith(k + ' ') || n.startsWith(k + '-')) && (!best || k.length > best[0].length)) best = entry;
  }
  return best ? best[1] : null;
}

export const WALL_HEIGHT = 260;

/** short: nombre corto para la barra de opciones, donde no cabe el largo. */
export const OPENING_DEFAULTS: Record<OpeningKind, { width: number; sill: number; head: number; label: string; short?: string }> = {
  abatible: { width: 80, sill: 0, head: 210, label: 'Abatible' },
  doble: { width: 125, sill: 0, head: 210, label: 'Abatible doble', short: 'Doble' },
  corredera: { width: 80, sill: 0, head: 210, label: 'Corredera' },
  empotrada: { width: 80, sill: 0, head: 210, label: 'Corredera empotrada', short: 'Empotrada' },
  paso: { width: 90, sill: 0, head: 210, label: 'Paso sin puerta', short: 'Sin puerta' },
  ventana: { width: 120, sill: 90, head: 215, label: 'Ventana' },
  balconera: { width: 140, sill: 0, head: 215, label: 'Balconera' },
};

export const DOOR_KINDS: OpeningKind[] = ['abatible', 'doble', 'corredera', 'empotrada', 'paso'];

/** Puerta doble exterior (a la calle, una terraza o un balcón): más alta que la de interior. */
export const DOUBLE_EXTERIOR = { head: 215 } as const;
export const WINDOW_KINDS: OpeningKind[] = ['ventana', 'balconera'];

export function isWindowKind(kind: OpeningKind): boolean {
  return kind === 'ventana' || kind === 'balconera';
}

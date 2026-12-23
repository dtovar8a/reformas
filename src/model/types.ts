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
  /** Bloqueado: no se mueve (ni sus nudos), ni cambia de medidas, ni se borra. */
  locked?: boolean;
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
  /** Diseño, color y manilla de la puerta; lo que no tenga, lo toma de General (Plan.general.door). */
  look?: DoorLook;
  /** Cómo está la hoja; sin poner, abierta (a 90° las abatibles, recogida la corredera), como en el plano. */
  position?: 'entreabierta' | 'cerrada';
  /** Bloqueada: no se mueve, ni gira, ni cambia de medidas, ni se borra; su muro tampoco se mueve. */
  locked?: boolean;
  /** Ventanas: cómo abren las hojas; sin poner, abatibles. */
  windowType?: WindowType;
  /** Ventanas: número de hojas, de 1 a 4 (la corredera, al menos 2); sin poner, según el ancho. */
  leaves?: number;
  /** Ventanas: persiana enrollable metida en el marco; sin poner, no tiene. */
  shutter?: Shutter;
  /** Ventanas: lado del interior (1 sigue la normal del muro) si se le ha dado la vuelta; sin poner, el de las estancias. */
  inside?: 1 | -1;
}

/** Cómo abren las hojas de una ventana o balconera (ver WINDOW_TYPES). */
export type WindowType = 'abatible' | 'oscilobatiente' | 'corredera';
/** Persiana recogida en su cajón, bajada hasta media altura o bajada del todo. */
export type ShutterPosition = 'abierta' | 'entreabierta' | 'cerrada';

/** Persiana enrollable montada en la ventana (monobloc): el cajón va arriba, dentro del hueco, y las lamas por fuera. */
export interface Shutter {
  position: ShutterPosition;
  /** Color de las lamas, las guías y el cajón; sin poner, el de serie (SHUTTER_DEFAULT). */
  color?: string;
}

/** Diseño de la hoja de una puerta (ver DOOR_STYLES). */
export type DoorStyle = 'lisa' | 'rayas-v' | 'rayas-h' | 'clasica' | 'cristal' | 'franja' | 'granero' | 'industrial';
/** Manilla o tirador de una puerta (ver DOOR_HANDLES). */
export type DoorHandle = 'manilla' | 'placa' | 'pomo' | 'tirador' | 'unero';
/** Acabado de la manilla. */
export type HandleFinish = 'inox' | 'negro' | 'laton' | 'cromo';

/** Cómo se ve una puerta. Cada cosa que falte se toma de General y, si tampoco está, la de serie. */
export interface DoorLook {
  style?: DoorStyle;
  /** Color de la hoja (y del tapajuntas); sin poner, el de las puertas del tema. */
  color?: string;
  handle?: DoorHandle;
  handleFinish?: HandleFinish;
}

/**
 * Acabados generales de la vivienda (pestaña Acabados): suelo y techo de todas las estancias (salvo
 * las de uso Exterior) y aspecto de todas las puertas. Cada estancia o puerta puede cambiarlos.
 */
export interface GeneralFinish {
  floor?: FloorKind;
  floorColor?: string;
  ceilingColor?: string;
  door?: DoorLook;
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
  /** Falso techo: altura libre en cm desde el suelo; sin poner, sin falso techo. */
  ceiling?: number;
  /** Color del techo; sin poner, blanco (como las paredes sin pintar). Se ve desde dentro: visita y paseo. */
  ceilingColor?: string;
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
  /** Personas y mascotas (los «habitantes»): su postura, pelo y ropa. */
  figure?: FigureLook;
  /** Opciones del catálogo elegidas (la mampara de un plato de ducha y sus perfiles): clave → valor. */
  options?: Record<string, string>;
  /** Grupo al que pertenece (ver Plan.groups). */
  group?: Id;
  /** Bloqueado: no se mueve, ni gira, ni cambia de medidas, ni se borra hasta desbloquearlo. */
  locked?: boolean;
}

/**
 * Varios muebles (y habitantes) que se tratan como uno: se seleccionan, se mueven y se giran juntos.
 * Sus elementos son los muebles con ese `group`; un grupo tiene siempre dos o más.
 */
export interface FurnitureGroup {
  id: Id;
  /** Nombre propio; vacío para «Grupo». */
  name: string;
  /** Orientación del grupo, en grados: la de su recuadro y su tirador de giro. */
  rotation: number;
}

export type FigurePose = 'pie' | 'sentado' | 'tumbado';

export type Outfit = 'pijama' | 'deporte' | 'casual' | 'elegante';

/**
 * Aspecto de un habitante. Las mascotas solo usan la postura y el pelo (su pelaje). Los colores van
 * en hexadecimal (#rrggbb).
 */
export interface FigureLook {
  pose: FigurePose;
  /** Color del pelo, o del pelaje en las mascotas. */
  hair: string;
  skin: string;
  outfit: Outfit;
  /** Color de la prenda de arriba: la camiseta, el jersey, la chaqueta, el vestido o el pijama entero. */
  top: string;
  /** Color de la de abajo: el pantalón o las mallas. */
  bottom: string;
  /** Tumbado: cuánto se levanta la cabeza (la almohada, el brazo del sofá), en cm. */
  lift?: number;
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
  /** Bloqueada: no se mueve, ni gira, ni cambia de altura, ni se borra hasta desbloquearla. */
  locked?: boolean;
}

export type StructureKind = 'pilar' | 'pilar-redondo' | 'viga' | 'bajante' | 'patinillo';

export const STRUCTURE_KINDS: StructureKind[] = ['pilar', 'pilar-redondo', 'viga', 'bajante', 'patinillo'];

/** Uso de una bajante. */
export type DownpipeUse = 'fecales' | 'pluviales';

/**
 * Elemento fijo de la estructura o de las instalaciones del edificio: pilares, vigas y descuelgues,
 * bajantes y patinillos. Todos son un rectángulo (o un círculo) en planta, con centro y giro.
 */
export interface Structure {
  id: Id;
  kind: StructureKind;
  /** Centro en planta. */
  x: number;
  y: number;
  /** Giro en grados, como los muebles. */
  rotation: number;
  /** Largo (en la viga, de un extremo a otro); en el pilar redondo y la bajante, el diámetro. */
  width: number;
  /** Fondo; en la viga, su ancho. */
  depth: number;
  /** Viga: canto, lo que cuelga por debajo del techo. */
  drop?: number;
  /** Bajante: fecales o pluviales. */
  use?: DownpipeUse;
  /** Bajante forrada: lado de la caja de placa de yeso que la tapa; sin poner, vista. */
  box?: number;
  /** Bloqueado: no se mueve, ni gira, ni cambia de medidas, ni se borra hasta desbloquearlo. */
  locked?: boolean;
}

export interface Plan {
  nodes: Record<Id, PlanNode>;
  walls: Record<Id, Wall>;
  openings: Record<Id, Opening>;
  rooms: Record<Id, RoomTag>;
  furniture: Record<Id, Furniture>;
  fixtures: Record<Id, Fixture>;
  structure: Record<Id, Structure>;
  groups: Record<Id, FurnitureGroup>;
  /** Acabados generales (ver GeneralFinish); sin poner, ninguno. */
  general?: GeneralFinish;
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
  /** Giro de la vista 2D en grados (horario), para verlo siempre igual al abrirlo. El plano no gira. */
  viewRotation?: number;
  /**
   * Versión de referencia: con ella se comparan las obras, el presupuesto, la hoja impresa, la
   * comparación de versiones y los avisos de estructura. Sin poner (o si ya no existe), la primera.
   */
  refVersion?: Id;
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
  /** Cuándo se cambió su plano por última vez (al guardar en ella el borrador), si se ha cambiado. */
  edited?: string;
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

/** label: el mismo nombre en la barra de opciones, en el panel y en los avisos. */
export const OPENING_DEFAULTS: Record<OpeningKind, { width: number; sill: number; head: number; label: string }> = {
  abatible: { width: 80, sill: 0, head: 210, label: 'Abatible' },
  doble: { width: 125, sill: 0, head: 210, label: 'Abatible doble' },
  corredera: { width: 80, sill: 0, head: 210, label: 'Corredera' },
  empotrada: { width: 80, sill: 0, head: 210, label: 'Corredera empotrada' },
  paso: { width: 90, sill: 0, head: 210, label: 'Paso sin puerta' },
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

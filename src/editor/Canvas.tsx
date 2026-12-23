// Lienzo del plano: dibuja las capas y traduce el ratón y el teclado en operaciones del editor.

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { add, dist, dot, len, mul, norm, projectOnSegment, rotate, sub } from '../model/geometry';
import { cm0, metres } from '../model/format';
import {
  addOpening,
  addWall,
  clampOffset,
  emptySelection,
  selectionCount,
  fitsOpening,
  mergeNodes,
  moveNodes,
  moveWall,
  nearestNode,
  nearestWall,
  nodeFreedom,
  nodePos,
  openingAt,
  openingCenter,
  splitWall,
  updateOpening,
  upsertRoomTag,
  wallFrame,
  wallPieces,
  wallsAtNode,
  type Target,
} from '../model/plan';
import { newId } from '../model/ids';
import { addFurniture, furnitureAt, moveFurniture, normDeg, snapFurniture } from '../model/furniture';
import { expandGroups, groupFrame, groupMembers, groupOf, placeGroup, selectedGroup } from '../model/groups';
import { selectionActions, type ActionKey } from '../model/actions';
import { ContextMenu, type MenuItem } from '../ui/Menu';
import { runAction } from './ActionBar';
import { FurnitureHighlight, FurnitureLayer, FurnitureSymbol, GroupHighlight, groupHandle, rotateHandle } from './FurnitureLayer';
import { catalogItem, freeElevation, snapPlaced } from '../furniture/catalog';
import { snapFigure } from '../furniture/figures';
import { isFigureType } from '../model/figures';
import { isTyping } from '../ui/keys';
import { DetectionLayer } from './DetectionLayer';
import { detectedAt } from '../import/detect/apply';
import { detectRooms, opensToOutside, roomAt, type Room } from '../model/rooms';
import { diffWallsCached } from '../model/diff';
import type { Furniture, Id, OpeningKind, Structure, Vec } from '../model/types';
import { isSeparator, WALL_HEIGHT } from '../model/types';
import { useEditor } from '../state/editor';
import { MAX_ZOOM, MIN_ZOOM, rotLabel, screenDeltaToWorld, screenToWorld, visibleBounds, worldToScreen, type View } from '../state/viewMath';
import { IconFit, IconMinus, IconNorth, IconPlus, IconRotateLeft, IconRotateRight } from '../ui/icons';
import {
  AddedLayer,
  AllDimsLayer,
  BackgroundLayer,
  Defs,
  DemolishedLayer,
  Dim,
  GridLayer,
  LABEL_HALF,
  NodeDots,
  OpeningHighlight,
  OpeningSymbol,
  OpeningsLayer,
  RoomHighlight,
  RoomLabels,
  RoomsLayer,
  SeparatorsLayer,
  WallChainDims,
  WallHighlight,
  WallsLayer,
  polyPath,
} from './Layers';
import { ObrasLegend } from './ObrasLegend';
import { EmptyStart } from './EmptyStart';
import { LOCKED_ITEM, nodeDragBlock, wallDragBlock } from '../model/locks';
import { snapPoint, type Guide, type SnapResult } from './snap';
import { ScaleBar } from './ScaleBar';
import { ChecksCard, ChecksLayer, useIssues } from './Checks';
import { FixtureHighlight, FixturesLayer, FixtureSymbol } from './FixturesLayer';
import { addFixture, FIXTURES, fixtureAt, snapFixture } from '../model/fixtures';
import { AreaBadge } from './AreaBadge';
import { BeamPreview, LockBadge, StructureHighlight, StructureLayer, StructureLock, StructureSymbol } from './StructureLayer';
import { uprightAt, useViewRotation, ViewRotation } from './viewRotation';
import { addStructure, beamBetween, fromDraft, LOCKED_NOTICE, onFloor, snapStructure, structureAt, unlockedIds } from '../model/structure';

type Hover =
  | { kind: 'wall' | 'opening' | 'node'; id: Id }
  /** Etiqueta de una estancia (o una etiqueta suelta, fuera de toda estancia, con room null). */
  | { kind: 'label'; room: Room | null; tagId: Id | null; at: Vec }
  | { kind: 'room'; room: Room }
  | { kind: 'furniture'; id: Id }
  | { kind: 'fixture'; id: Id }
  | { kind: 'structure'; id: Id }
  /** Tirador de giro del mueble seleccionado. */
  | { kind: 'rotate'; id: Id }
  /** Tirador de giro del grupo seleccionado. */
  | { kind: 'rotate-group'; id: Id }
  | null;

/** Lo que hay bajo el cursor es lo mismo (para no redibujar el plano si no cambia). */
function sameHover(a: Hover, b: Hover): boolean {
  if (a === b) return true;
  if (!a || !b || a.kind !== b.kind) return false;
  if ('id' in a && 'id' in b) return a.id === b.id;
  if (a.kind === 'room' && b.kind === 'room') return a.room === b.room;
  if (a.kind === 'label' && b.kind === 'label') return a.room === b.room && a.tagId === b.tagId && a.at.x === b.at.x && a.at.y === b.at.y;
  return false;
}

/** Posición del cursor para las coordenadas del pie: va aparte para no redibujar el plano en cada movimiento. */
interface PointStore {
  get(): Vec | null;
  set(p: Vec | null): void;
  subscribe(fn: () => void): () => void;
}

function pointStore(): PointStore {
  let value: Vec | null = null;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set(p) {
      value = p;
      for (const fn of subs) fn();
    },
    subscribe(fn) {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
  };
}

const Coords = memo(function Coords({ store }: { store: PointStore }) {
  const p = useSyncExternalStore(store.subscribe, store.get);
  return <span className="coords">{p ? `x ${metres(p.x)} · y ${metres(p.y)} m` : ''}</span>;
});

/** Herramientas que dibujan algo hasta el cursor (una medida, una viga, la calibración). */
const FOLLOWS_CURSOR = new Set(['measure', 'calibrate', 'structure']);

/** Vista previa del mueble que se va a colocar. */
/** Los habitantes cambian también de medidas y de aspecto al sentarse o tumbarse. */
type Ghost = Pick<Furniture, 'x' | 'y' | 'rotation'> & Partial<Pick<Furniture, 'mirror' | 'elevation' | 'width' | 'depth' | 'height' | 'figure'>>;

/** Pide al panel de propiedades que ponga el foco en el nombre de la estancia. */
export const FOCUS_ROOM_NAME = 'reformas:nombre-estancia';

type Interaction =
  | { kind: 'none' }
  | { kind: 'pan'; startClient: Vec; view: View }
  | { kind: 'wall'; id: Id; start: Vec; n: Vec; startClient: Vec; started: boolean }
  | { kind: 'node'; id: Id; startClient: Vec; started: boolean; snap: SnapResult | null }
  | { kind: 'opening'; id: Id; grab: number; startClient: Vec; started: boolean }
  | { kind: 'bg'; start: Vec; cx: number; cy: number; startClient: Vec; started: boolean }
  | { kind: 'marquee'; start: Vec; startClient: Vec; additive: boolean; started: boolean }
  | { kind: 'label'; tagId: Id; grab: Vec; startClient: Vec; started: boolean }
  | { kind: 'furniture'; id: Id; start: Vec; origins: Record<Id, Vec>; startClient: Vec; started: boolean }
  | { kind: 'rotate'; id: Id; startClient: Vec; started: boolean }
  | { kind: 'rotate-group'; id: Id; startClient: Vec; started: boolean }
  | { kind: 'fixture'; id: Id; start: Vec; origin: Vec; startClient: Vec; started: boolean }
  | { kind: 'structure'; id: Id; start: Vec; origins: Record<Id, Vec>; startClient: Vec; started: boolean }
  /** Se intenta arrastrar algo bloqueado: no se mueve; al arrastrar, avisa una vez. */
  | { kind: 'locked'; startClient: Vec; warned: boolean; notice: string }
  /** Con el dedo, en las herramientas de dibujo, arrastrar en vez de tocar desplaza la vista. */
  | { kind: 'click'; startClient: Vec; touch?: boolean }
  /** Dos dedos: acercar o alejar pellizcando y desplazar la vista. */
  | { kind: 'pinch'; ids: [number, number]; d0: number; mid0: Vec; view: View };

interface Chain {
  anchor: Target;
  point: Vec;
  /** Primer nudo de la cadena, para cerrarla al volver a él. */
  first: Id | null;
}

interface OpeningPreview {
  wallId: Id;
  kind: OpeningKind;
  exterior: boolean;
  offset: number;
  width: number;
  side: 1 | -1;
  valid: boolean;
}

const DRAG_PX = 4;
const HIT_PX = 7;
/** Con el dedo se apunta peor: más margen para coger las cosas. */
const HIT_PX_TOUCH = 14;

const HINTS: Record<string, string> = {
  select: 'Clic para seleccionar · Mayús para añadir · arrastra un muro para moverlo · doble clic en un muro para partirlo · clic derecho para más acciones · Supr borra',
  wall: 'Clic para empezar y en cada esquina · escribe la longitud en cm y pulsa Intro · Esc o doble clic para terminar · Mayús: sin imán',
  door: 'Clic sobre un muro para poner la puerta · el lado del cursor decide hacia dónde abre · la doble sale exterior (acristalada) en fachadas y hacia terrazas',
  window: 'Clic sobre un muro para poner la ventana',
  furniture: 'Elige un mueble en el catálogo y haz clic para colocarlo · se pega a las paredes · G lo gira · Mayús: sin imán · Esc termina',
  fixture: 'Elige el tipo en el Catálogo y haz clic: los de pared se pegan a la cara del muro más cercano, del lado del cursor · los de techo y suelo van donde hagas clic',
  structure:
    'Elige el tipo en el Catálogo · pilares, bajantes y patinillos: clic para ponerlos (se pegan a la cara del muro y a los rincones; los pilares, también a los cruces) · vigas: clic en un extremo y en el otro · G gira · Mayús: sin imán',
  measure: 'Clic en dos puntos para medir (la medida no se guarda) · Esc la borra',
  pan: 'Arrastra para desplazar el plano (también con la rueda pulsada o con la barra espaciadora) · rueda para acercar o alejar',
  calibrate: 'Clic en los dos extremos de una medida que conozcas · Mayús: sin imán',
  moveBg: 'Arrastra para mover el plano de fondo',
  detect: 'Clic en un muro, una puerta o una ventana detectados para quitarlo o volver a ponerlo',
};


/** Acerca o aleja alrededor del centro de la pantalla. */
const zoomCenter = (factor: number) => {
  const s = useEditor.getState();
  s.zoomAt({ x: s.viewport.w / 2, y: s.viewport.h / 2 }, factor);
};

/** Longitud del tramo de muro, a la vista: lo escrito con el teclado sale aquí, y se puede escribir en él. */
function WallLength({
  value,
  onChange,
  onApply,
  onCancel,
  onFocusChange,
}: {
  value: string;
  onChange: (v: string) => void;
  onApply: () => void;
  onCancel: () => void;
  onFocusChange: (on: boolean) => void;
}) {
  const ok = Number(value.replace(',', '.')) > 0;
  return (
    // Ni los clics ni el ratón llegan al lienzo: no son otra esquina del muro ni cambian su dirección.
    <div
      className="wall-length"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      title="La dirección es la del ratón al escribir la primera cifra; con el campo activo, apunta sobre el plano"
    >
      <label>
        <span>Longitud</span>
        <input
          inputMode="decimal"
          aria-label="Longitud del tramo"
          placeholder="escribe"
          value={value}
          onFocus={() => onFocusChange(true)}
          onBlur={() => onFocusChange(false)}
          onChange={(e) => {
            // Solo cifras y una coma (el punto vale como coma).
            const v = e.target.value.replace('.', ',').replace(/[^0-9,]/g, '');
            onChange(v.split(',').length > 2 ? value : v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onApply();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onCancel();
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <span className="unit">cm</span>
      </label>
      <button type="button" className="btn btn-small" disabled={!ok} onClick={onApply} title="Pon el tramo como en la vista previa (Intro)">
        Aplicar
      </button>
    </div>
  );
}

export function Canvas() {
  const hostRef = useRef<HTMLDivElement>(null);
  const plan = useEditor((s) => s.doc.plan);
  const bg = useEditor((s) => s.doc.bg);
  const bgImage = useEditor((s) => s.bgImage);
  const bgUrl = useEditor((s) => s.bgUrl);
  const view = useEditor((s) => s.view);
  const viewport = useEditor((s) => s.viewport);
  const tool = useEditor((s) => s.tool);
  const selection = useEditor((s) => s.selection);
  const showDims = useEditor((s) => s.showDims);
  const showRooms = useEditor((s) => s.showRooms);
  const showFurniture = useEditor((s) => s.showFurniture);
  const placing = useEditor((s) => s.placing);
  const obrasPlan = useEditor((s) => s.obrasPlan);
  const calibration = useEditor((s) => s.calibration);
  const notice = useEditor((s) => s.notice);
  const detection = useEditor((s) => s.detection);
  const [hoverDet, setHoverDet] = useState<string | null>(null);

  const [hover, setHover] = useState<Hover>(null);
  const [cursor, setCursor] = useState<Vec | null>(null);
  const [coords] = useState(pointStore);
  const [snap, setSnap] = useState<SnapResult | null>(null);
  const [chain, setChainState] = useState<Chain | null>(null);
  const chainRef = useRef<Chain | null>(null);
  const setChain = (c: Chain | null) => {
    chainRef.current = c;
    setChainState(c);
  };
  const [numBuf, setNumBufState] = useState('');
  const numRef = useRef('');
  const setNumBuf = (v: string) => {
    numRef.current = v;
    setNumBufState(v);
  };
  const [preview, setPreview] = useState<OpeningPreview | null>(null);
  const [measure, setMeasureState] = useState<{ a: Vec; b: Vec | null } | null>(null);
  const measureRef = useRef<{ a: Vec; b: Vec | null } | null>(null);
  const setMeasure = (m: { a: Vec; b: Vec | null } | null) => {
    measureRef.current = m;
    setMeasureState(m);
  };
  const [calibA, setCalibAState] = useState<Vec | null>(null);
  const calibRef = useRef<Vec | null>(null);
  const setCalibA = (p: Vec | null) => {
    calibRef.current = p;
    setCalibAState(p);
  };
  const [marquee, setMarquee] = useState<{ a: Vec; b: Vec } | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [fixtureGhost, setFixtureGhost] = useState<Ghost | null>(null);
  const [structGhost, setStructGhost] = useState<Ghost | null>(null);
  /** Primer extremo de la viga que se está dibujando. */
  const [beamStart, setBeamStartState] = useState<Vec | null>(null);
  const beamRef = useRef<Vec | null>(null);
  const setBeamStart = (p: Vec | null) => {
    beamRef.current = p;
    setBeamStartState(p);
  };
  /** Giro elegido con G para el pilar o el patinillo que se va a poner (si no lo decide un muro). */
  const structRot = useRef(0);
  const structureKind = useEditor((s) => s.structureKind);
  const structureDrafts = useEditor((s) => s.structureDrafts);
  const showChecks = useEditor((s) => s.showChecks);
  const checkRules = useEditor((s) => s.checkRules);
  /** Giro elegido con G para el mueble que se va a colocar (cuando no lo decide una pared). */
  const ghostRot = useRef(0);
  const [dragInfo, setDragInfo] = useState<{ text: string; at: Vec } | null>(null);
  /** Menú del clic derecho (o de la pulsación larga): dónde sale y sus opciones. */
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[]; touch: boolean } | null>(null);
  /** Pulsación larga con el dedo: abre el mismo menú si no se mueve. */
  const longPress = useRef<{ timer: number; at: Vec; opened: number } | null>(null);
  /** Dedos sobre el plano (en coordenadas del lienzo), para pellizcar con dos. */
  const touches = useRef(new Map<number, Vec>());
  /** Lo último fue con el dedo: más margen al coger las cosas. */
  const touchHit = useRef(false);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [panning, setPanning] = useState(false);
  const inter = useRef<Interaction>({ kind: 'none' });
  const spaceDown = useRef(false);
  const lastLocal = useRef<Vec>({ x: 0, y: 0 });

  const px = 1 / view.zoom;
  const issues = useIssues(showChecks, plan, checkRules);

  // Tamaño del lienzo.
  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      useEditor.getState().setViewport({ w: Math.round(r.width), h: Math.round(r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Al cambiar de herramienta se olvida lo que se estaba haciendo.
  useEffect(() => {
    setChain(null);
    setNumBuf('');
    setPreview(null);
    setMeasure(null);
    setCalibA(null);
    setSnap(null);
    setHover(null);
    setGuides([]);
    setGhost(null);
    setFixtureGhost(null);
    setStructGhost(null);
    setBeamStart(null);
  }, [tool]);

  useEffect(() => {
    setStructGhost(null);
    setBeamStart(null);
  }, [structureKind]);

  useEffect(() => {
    ghostRot.current = 0;
    setGhost(null);
  }, [placing]);

  useEffect(() => {
    if (!calibration) setCalibA(null);
  }, [calibration]);

  const local = (e: { clientX: number; clientY: number }): Vec => {
    const r = hostRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toWorld = (l: Vec): Vec => {
    const s = useEditor.getState();
    return screenToWorld(l, s.view, s.viewport);
  };

  const doSnap = useCallback((world: Vec, anchor: Vec | null, noSnap: boolean, extra?: { excludeNodes?: Set<Id>; excludeWalls?: Set<Id>; walls?: boolean }) => {
    const s = useEditor.getState();
    return snapPoint(s.doc.plan, world, { cmPerPx: 1 / s.view.zoom, anchor, disabled: noSnap, ...extra });
  }, []);

  /** Imán para la herramienta de muros: no se pega a los muros que salen del punto anterior. */
  const wallSnap = useCallback(
    (world: Vec, noSnap: boolean): SnapResult => {
      const c = chainRef.current;
      const s = useEditor.getState();
      const excludeWalls = c?.anchor.kind === 'node' ? new Set(wallsAtNode(s.doc.plan, c.anchor.id).map((w) => w.id)) : undefined;
      return doSnap(world, c?.point ?? null, noSnap, { excludeWalls });
    },
    [doSnap],
  );

  /** Imán de las instalaciones a la cara del muro: a unos 30 px, sin pasar de 60 cm. */
  const fixtureTol = () => Math.min(60, 30 / useEditor.getState().view.zoom);
  const computeFixtureGhost = (world: Vec, shift: boolean): Ghost => {
    const s = useEditor.getState();
    if (shift) return { x: Math.round(world.x), y: Math.round(world.y), rotation: 0 };
    return snapFixture(s.doc.plan, s.fixtureKind, world, fixtureTol());
  };

  /** Pilar, bajante o patinillo que se va a poner: con imán a muros, rincones y (los pilares) nudos. */
  const computeStructGhost = (world: Vec, shift: boolean): Ghost => {
    const s = useEditor.getState();
    const e = fromDraft(s.structureKind, s.structureDrafts[s.structureKind]);
    if (shift) return { x: Math.round(world.x), y: Math.round(world.y), rotation: structRot.current };
    const sn = snapStructure(s.doc.plan, e, world, fixtureTol(), structRot.current);
    return { x: sn.x, y: sn.y, rotation: sn.rotation };
  };

  /** Imán de muebles: a unos 12 px, sin pasar de 30 cm. */
  const furnitureTol = () => Math.min(30, 12 / useEditor.getState().view.zoom);

  const computeGhost = (world: Vec, shift: boolean): Ghost | null => {
    const s = useEditor.getState();
    const t = s.placing;
    if (!t) return null;
    const cand = { type: t.type, x: world.x, y: world.y, rotation: ghostRot.current, width: t.width, depth: t.depth, height: t.height, elevation: t.elevation };
    // Los habitantes, sin imán a las paredes: se sientan o se tumban donde se suelten.
    if (isFigureType(t.type)) return snapFigure(s.doc.plan, { ...cand, figure: t.figure }, world, { free: shift });
    // Los complementos pequeños se posan encima del mueble que tengan debajo, también sin imán; lo del
    // techo, pegado al techo.
    if (shift) {
      const p = { x: Math.round(world.x), y: Math.round(world.y) };
      return { ...p, rotation: ghostRot.current, elevation: freeElevation(s.doc.plan, t, p) };
    }
    const sn = snapPlaced(s.doc.plan, cand, { tol: furnitureTol() * 2, backToWall: true });
    // Un mueble de rincón se refleja solo para que su brazo vaya por la pared de la esquina.
    const mirror = catalogItem(t.type).corner && sn.corner ? sn.corner === 'right' : undefined;
    return { x: sn.x, y: sn.y, rotation: sn.rotation, elevation: sn.elevation, ...(mirror !== undefined ? { mirror } : {}) };
  };

  const hitTest = (world: Vec, rooms = true): Hover => {
    const s = useEditor.getState();
    const tol = (touchHit.current ? HIT_PX_TOUCH : HIT_PX) / s.view.zoom;
    if (s.showFurniture && s.selection.furniture.length === 1) {
      const f = s.doc.plan.furniture[s.selection.furniture[0]];
      if (f && !f.locked && dist(world, rotateHandle(f, 1 / s.view.zoom).handle) < tol * 1.3) return { kind: 'rotate', id: f.id };
    }
    if (s.showFurniture && s.selection.furniture.length > 1) {
      const g = selectedGroup(s.doc.plan, s.selection.furniture);
      const fr = g && groupFrame(s.doc.plan, g.id);
      const groupLocked = s.selection.furniture.some((id) => s.doc.plan.furniture[id]?.locked);
      if (g && fr && !groupLocked && dist(world, groupHandle(fr, 1 / s.view.zoom).handle) < tol * 1.3) return { kind: 'rotate-group', id: g.id };
    }
    const fx = fixtureAt(s.doc.plan, world, tol / 2);
    if (fx) return { kind: 'fixture', id: fx.id };
    const o = openingAt(s.doc.plan, world, tol);
    if (o) return { kind: 'opening', id: o.id };
    const n = nearestNode(s.doc.plan, world, tol);
    if (n) return { kind: 'node', id: n.id };
    // Los pilares suelen estar metidos en los muros: van antes que ellos (salvo en el nudo).
    const se = structureAt(s.doc.plan, world, tol / 2, false);
    if (se) return { kind: 'structure', id: se.id };
    const w = nearestWall(s.doc.plan, world, tol);
    if (w) return { kind: 'wall', id: w.wall.id };
    // Las vigas cruzan por encima de todo: van después de los muros y antes que los muebles. Las
    // bloqueadas dejan coger lo que hay debajo, y se cogen si no hay nada.
    const beam = structureAt(s.doc.plan, world, tol / 2, true, (e) => !e.locked);
    if (beam) return { kind: 'structure', id: beam.id };
    if (s.showFurniture) {
      const m = furnitureAt(s.doc.plan, world, tol / 2);
      if (m) return { kind: 'furniture', id: m.id };
    }
    const lockedBeam = structureAt(s.doc.plan, world, tol / 2, true, (e) => !!e.locked && !onFloor(e));
    if (lockedBeam) return { kind: 'structure', id: lockedBeam.id };
    if (!rooms || !s.showRooms) return null;
    // Etiquetas de las estancias y, por debajo de todo, la propia estancia.
    const px = 1 / s.view.zoom;
    // La etiqueta se lee derecha en pantalla: su caja se mide en pantalla aunque la vista esté girada.
    const near = (p: Vec) => {
      const d = rotate(sub(world, p), s.view.rot);
      return Math.abs(d.x) < LABEL_HALF.w * px && Math.abs(d.y) < LABEL_HALF.h * px;
    };
    const { rooms: list, orphanTags } = detectRooms(s.doc.plan);
    for (const r of list) if (near(r.labelAt)) return { kind: 'label', room: r, tagId: r.tagId, at: r.labelAt };
    for (const id of orphanTags) {
      const t = s.doc.plan.rooms[id];
      if (t && near(t)) return { kind: 'label', room: null, tagId: id, at: { x: t.x, y: t.y } };
    }
    const r = roomAt(s.doc.plan, world);
    return r ? { kind: 'room', room: r } : null;
  };

  const computePreview = (world: Vec): OpeningPreview | null => {
    const s = useEditor.getState();
    const kind = s.tool === 'door' ? s.doorKind : s.windowKind;
    // Las separaciones no tienen muro donde poner huecos.
    const seps = new Set(Object.values(s.doc.plan.walls).filter(isSeparator).map((x) => x.id));
    const w = nearestWall(s.doc.plan, world, 24 / s.view.zoom, seps);
    if (!w) return null;
    const f = wallFrame(s.doc.plan, w.wall);
    const width = Math.min(s.openingWidth[kind], f.length);
    const offset = clampOffset(f.length, width, Math.round(w.offset));
    // La puerta doble sale exterior (acristalada) si el muro da a la calle o a una terraza.
    const exterior = kind === 'doble' && opensToOutside(s.doc.plan, w.wall.id, offset);
    const side = dot(sub(world, w.point), f.n) >= 0 ? 1 : -1;
    return { wallId: w.wall.id, kind, exterior, offset, width, side, valid: fitsOpening(s.doc.plan, w.wall.id, offset, width) };
  };

  // ---------------------------------------------------------------------------
  // Acciones de las herramientas

  const commitWallTo = (target: Target, point: Vec) => {
    const c = chainRef.current;
    const s = useEditor.getState();
    if (!c) return;
    if (dist(point, c.point) < 1) {
      setChain(null);
      return;
    }
    // Si se ha deshecho mientras se dibujaba, el nudo de partida puede no existir ya.
    const anchor: Target = c.anchor.kind === 'node' && !s.doc.plan.nodes[c.anchor.id] ? { kind: 'free', point: c.point } : c.anchor;
    let result: ReturnType<typeof addWall> | null = null;
    s.commitPlan((p) => {
      result = addWall(p, anchor, target, { thickness: s.wallThickness[s.wallKind], height: WALL_HEIGHT, kind: s.wallKind });
      return result.plan;
    });
    const r = result as ReturnType<typeof addWall> | null;
    if (!r || !r.wallIds.length) {
      setChain(null);
      return;
    }
    const first = c.first ?? r.startNode;
    if (r.endNode === first) {
      setChain(null);
      return;
    }
    const after = useEditor.getState().doc.plan;
    setChain({ anchor: { kind: 'node', id: r.endNode }, point: nodePos(after, r.endNode), first });
  };

  const toolClick = (world: Vec, shift: boolean) => {
    const s = useEditor.getState();
    switch (s.tool) {
      case 'wall': {
        const sn = wallSnap(world, shift);
        if (!chainRef.current) setChain({ anchor: sn.target, point: sn.point, first: sn.target.kind === 'node' ? sn.target.id : null });
        else commitWallTo(sn.target, sn.point);
        setNumBuf('');
        break;
      }
      case 'door':
      case 'window': {
        const pv = computePreview(world);
        if (!pv || !pv.valid) break;
        let newId: Id | null = null;
        s.commitPlan((p) => {
          const [np, id] = addOpening(p, { wallId: pv.wallId, kind: pv.kind, offset: pv.offset, width: pv.width, side: pv.side, exterior: pv.exterior });
          newId = id;
          return np;
        });
        if (newId) s.select({ openings: [newId] });
        break;
      }
      case 'fixture': {
        const g = computeFixtureGhost(world, shift);
        let id: Id | null = null;
        s.commitPlan((p) => {
          const [np, nid] = addFixture(p, { kind: s.fixtureKind, x: g.x, y: g.y, rotation: g.rotation, height: s.fixtureHeight[s.fixtureKind] ?? FIXTURES[s.fixtureKind].height });
          id = nid;
          return np;
        });
        if (id) useEditor.setState({ selection: { ...emptySelection(), fixtures: [id] } });
        break;
      }
      case 'structure': {
        const kind = s.structureKind;
        const draft = s.structureDrafts[kind];
        let id: Id | null = null;
        if (kind === 'viga') {
          // Dos clics: un extremo y el otro.
          const a = beamRef.current;
          const sn = doSnap(world, a, shift);
          if (!a) {
            setBeamStart(sn.point);
            break;
          }
          if (dist(a, sn.point) < 1) break;
          const b = beamBetween(a, sn.point);
          s.commitPlan((p) => {
            const [np, nid] = addStructure(p, { ...fromDraft(kind, draft), ...b });
            id = nid;
            return np;
          });
          setBeamStart(null);
        } else {
          const g = computeStructGhost(world, shift);
          s.commitPlan((p) => {
            const [np, nid] = addStructure(p, { ...fromDraft(kind, draft), x: g.x, y: g.y, rotation: g.rotation });
            id = nid;
            return np;
          });
        }
        if (id) useEditor.setState({ selection: { ...emptySelection(), structure: [id] } });
        break;
      }
      case 'furniture': {
        const t = s.placing;
        const g = computeGhost(world, shift);
        if (!t || !g) break;
        let id: Id | null = null;
        s.commitPlan((p) => {
          const [np, nid] = addFurniture(p, { ...t, ...g });
          id = nid;
          return np;
        });
        // Queda seleccionado, pero el catálogo sigue a la vista para poner más.
        if (id) useEditor.setState({ selection: { ...emptySelection(), furniture: [id] } });
        break;
      }
      case 'measure': {
        const m = measureRef.current;
        const sn = doSnap(world, m && !m.b ? m.a : null, shift);
        if (!m || m.b) setMeasure({ a: sn.point, b: null });
        else setMeasure({ a: m.a, b: sn.point });
        break;
      }
      case 'detect': {
        const d = s.detection;
        const id = d ? detectedAt(d.result, world, HIT_PX / s.view.zoom) : null;
        if (id) s.toggleDetected(id);
        break;
      }
      case 'calibrate': {
        const a = calibRef.current;
        const sn = doSnap(world, a, shift);
        if (!a) setCalibA(sn.point);
        else if (dist(a, sn.point) > 1e-3) {
          s.requestCalibration(a, sn.point);
          setCalibA(null);
        }
        break;
      }
    }
  };

  // ---------------------------------------------------------------------------
  // Ratón

  const onPointerDown = (e: React.PointerEvent) => {
    const host = hostRef.current!;
    host.setPointerCapture(e.pointerId);
    host.focus({ preventScroll: true });
    const l = local(e);
    const world = toWorld(l);
    const s = useEditor.getState();
    touchHit.current = e.pointerType === 'touch';
    if (e.pointerType === 'touch') {
      // El primer dedo empieza de cero (por si se perdió el final de un toque anterior).
      if (e.isPrimary) touches.current.clear();
      touches.current.set(e.pointerId, l);
      if (touches.current.size === 2) {
        startPinch();
        return;
      }
      if (touches.current.size > 2) return;
    }
    if (e.button === 1 || (e.button === 0 && (spaceDown.current || s.tool === 'pan'))) {
      inter.current = { kind: 'pan', startClient: l, view: s.view };
      setPanning(true);
      e.preventDefault();
      return;
    }
    if (e.button !== 0) return;
    // Un segundo dedo no es una pulsación larga.
    if (e.pointerType === 'touch') cancelLongPress();
    if (e.pointerType === 'touch' && e.isPrimary && s.tool === 'select') {
      const timer = window.setTimeout(() => {
        // Lo que empezó con el dedo (arrastrar, el recuadro) se deja sin hacer: sale el menú.
        if (inter.current.kind === 'pan' || ('started' in inter.current && inter.current.started)) return;
        inter.current = { kind: 'none' };
        longPress.current = { timer: 0, at: l, opened: Date.now() };
        openMenu(l, true);
      }, 550);
      longPress.current = { timer, at: l, opened: 0 };
    }
    switch (s.tool) {
      case 'select': {
        const hit = hitTest(world);
        const sel = s.selection;
        const toggle = (list: Id[], id: Id) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
        if (!hit || hit.kind === 'room') {
          // Un clic sin arrastrar en una estancia la selecciona (al soltar).
          inter.current = { kind: 'marquee', start: world, startClient: l, additive: e.shiftKey, started: false };
          return;
        }
        if (hit.kind === 'rotate') {
          inter.current = { kind: 'rotate', id: hit.id, startClient: l, started: false };
          return;
        }
        if (hit.kind === 'rotate-group') {
          inter.current = { kind: 'rotate-group', id: hit.id, startClient: l, started: false };
          return;
        }
        if (hit.kind === 'fixture') {
          if (e.shiftKey) {
            s.select({ ...sel, fixtures: toggle(sel.fixtures, hit.id) });
            return;
          }
          if (!sel.fixtures.includes(hit.id)) s.select({ fixtures: [hit.id] });
          const f = s.doc.plan.fixtures[hit.id];
          if (f.locked) {
            inter.current = { kind: 'locked', startClient: l, warned: false, notice: LOCKED_ITEM };
            return;
          }
          inter.current = { kind: 'fixture', id: hit.id, start: world, origin: { x: f.x, y: f.y }, startClient: l, started: false };
          return;
        }
        if (hit.kind === 'structure') {
          let ids = sel.structure;
          if (e.shiftKey) {
            ids = toggle(sel.structure, hit.id);
            s.select({ ...sel, structure: ids });
          } else if (!sel.structure.includes(hit.id)) {
            ids = [hit.id];
            s.select({ structure: ids });
          }
          if (!ids.includes(hit.id)) return;
          // Lo bloqueado se queda donde está; si no queda nada que mover, avisa al arrastrar.
          const movable = unlockedIds(s.doc.plan, ids);
          if (!movable.length) {
            inter.current = { kind: 'locked', startClient: l, warned: false, notice: LOCKED_NOTICE };
            return;
          }
          const origins: Record<Id, Vec> = {};
          for (const id of movable) {
            const m = s.doc.plan.structure[id];
            origins[id] = { x: m.x, y: m.y };
          }
          inter.current = { kind: 'structure', id: movable.includes(hit.id) ? hit.id : movable[0], start: world, origins, startClient: l, started: false };
          return;
        }
        if (hit.kind === 'furniture') {
          // Un clic coge el grupo entero; Ctrl+clic (o doble clic) solo ese elemento.
          const deep = e.ctrlKey || e.metaKey;
          const unit = deep ? [hit.id] : expandGroups(s.doc.plan, [hit.id]);
          let ids = sel.furniture;
          if (e.shiftKey) {
            ids = unit.every((id) => sel.furniture.includes(id)) ? sel.furniture.filter((id) => !unit.includes(id)) : [...new Set([...sel.furniture, ...unit])];
            s.select({ ...sel, furniture: ids });
          } else if (!sel.furniture.includes(hit.id) || (deep && sel.furniture.length > 1)) {
            ids = unit;
            s.select({ furniture: ids });
          }
          if (!ids.includes(hit.id)) return;
          // Lo bloqueado se queda donde está; un grupo con algo bloqueado no se mueve.
          const fp = s.doc.plan.furniture;
          const someLocked = ids.some((id) => fp[id]?.locked);
          const movable = someLocked && selectedGroup(s.doc.plan, ids) ? [] : ids.filter((id) => fp[id] && !fp[id].locked);
          if (!movable.length) {
            inter.current = { kind: 'locked', startClient: l, warned: false, notice: LOCKED_ITEM };
            return;
          }
          const origins: Record<Id, Vec> = {};
          for (const id of movable) origins[id] = { x: fp[id].x, y: fp[id].y };
          inter.current = { kind: 'furniture', id: movable.includes(hit.id) ? hit.id : movable[0], start: world, origins, startClient: l, started: false };
          return;
        }
        if (hit.kind === 'label') {
          if (hit.room) s.select({ room: hit.at });
          inter.current = { kind: 'label', tagId: hit.tagId ?? newId('r'), grab: sub(world, hit.at), startClient: l, started: false };
          return;
        }
        if (hit.kind === 'opening') {
          if (e.shiftKey) s.select({ ...sel, openings: toggle(sel.openings, hit.id) });
          else if (!sel.openings.includes(hit.id)) s.select({ openings: [hit.id] });
          const o = s.doc.plan.openings[hit.id];
          // La ventana bloqueada no se desliza por el muro.
          if (o.locked) {
            inter.current = { kind: 'locked', startClient: l, warned: false, notice: LOCKED_NOTICE };
            return;
          }
          const f = wallFrame(s.doc.plan, s.doc.plan.walls[o.wallId]);
          const at = dot(sub(world, f.a), f.u);
          inter.current = { kind: 'opening', id: hit.id, grab: at - o.offset, startClient: l, started: false };
        } else if (hit.kind === 'node') {
          if (e.shiftKey) s.select({ ...sel, nodes: toggle(sel.nodes, hit.id) });
          else s.select({ nodes: [hit.id] });
          // El nudo de un muro bloqueado no se mueve (o solo se desliza por el muro: moveNodes).
          const block = nodeDragBlock(s.doc.plan, hit.id);
          inter.current = block ? { kind: 'locked', startClient: l, warned: false, notice: block } : { kind: 'node', id: hit.id, startClient: l, started: false, snap: null };
        } else {
          if (e.shiftKey) s.select({ ...sel, walls: toggle(sel.walls, hit.id) });
          else if (!sel.walls.includes(hit.id) || sel.walls.length > 1 || sel.openings.length || sel.nodes.length) s.select({ walls: [hit.id] });
          // El muro bloqueado (o con una ventana bloqueada, o unido a la punta de uno bloqueado) no se arrastra.
          const block = wallDragBlock(s.doc.plan, hit.id);
          if (block) {
            inter.current = { kind: 'locked', startClient: l, warned: false, notice: block };
            return;
          }
          const f = wallFrame(s.doc.plan, s.doc.plan.walls[hit.id]);
          inter.current = { kind: 'wall', id: hit.id, start: world, n: f.n, startClient: l, started: false };
        }
        return;
      }
      case 'moveBg': {
        if (s.doc.bg) inter.current = { kind: 'bg', start: world, cx: s.doc.bg.cx, cy: s.doc.bg.cy, startClient: l, started: false };
        return;
      }
      default:
        inter.current = { kind: 'click', startClient: l, touch: e.pointerType === 'touch' };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const l = local(e);
    lastLocal.current = l;
    if (e.pointerType === 'touch') {
      if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, l);
    } else touchHit.current = false;
    if (inter.current.kind === 'pinch') {
      pinchMove(inter.current);
      return;
    }
    if (longPress.current?.timer && dist(l, longPress.current.at) > 8) cancelLongPress();
    const world = toWorld(l);
    coords.set(world);
    const s = useEditor.getState();
    if (FOLLOWS_CURSOR.has(s.tool)) setCursor(world);
    const it = inter.current;
    const moved = (start: Vec) => dist(start, l) >= DRAG_PX;

    switch (it.kind) {
      case 'pan': {
        const d = screenDeltaToWorld(sub(l, it.startClient), it.view);
        s.setView({ ...it.view, x: it.view.x - d.x, y: it.view.y - d.y });
        return;
      }
      case 'wall': {
        if (!it.started) {
          if (!moved(it.startClient)) return;
          it.started = true;
          s.beginGesture();
        }
        const base = useEditor.getState().gestureBase!.plan;
        const w = base.walls[it.id];
        let off = Math.round(dot(sub(world, it.start), it.n));
        const g: Guide[] = [];
        if (!e.shiftKey) {
          // Alineación con otros nudos si el muro es horizontal o vertical.
          const a = nodePos(base, w.a);
          const horiz = Math.abs(it.n.x) < 1e-6;
          const vert = Math.abs(it.n.y) < 1e-6;
          if (horiz || vert) {
            const tol = 8 / s.view.zoom;
            const cur = horiz ? a.y + it.n.y * off : a.x + it.n.x * off;
            let best: { v: number; n: Vec } | null = null;
            for (const n of Object.values(base.nodes)) {
              if (n.id === w.a || n.id === w.b) continue;
              const v = horiz ? n.y : n.x;
              if (Math.abs(v - cur) < tol && (!best || Math.abs(v - cur) < Math.abs(best.v - cur))) best = { v, n };
            }
            if (best) {
              off = horiz ? (best.v - a.y) / it.n.y : (best.v - a.x) / it.n.x;
              const p = horiz ? { x: a.x, y: best.v } : { x: best.v, y: a.y };
              g.push({ a: best.n, b: p });
            }
          }
        }
        s.livePlan((p) => moveWall(p, it.id, mul(it.n, off)));
        setGuides(g);
        setDragInfo({ text: `${cm0(Math.abs(off))} cm`, at: world });
        return;
      }
      case 'node': {
        if (!it.started) {
          if (!moved(it.startClient)) return;
          it.started = true;
          s.beginGesture();
        }
        const base = useEditor.getState().gestureBase!.plan;
        const excludeWalls = new Set(wallsAtNode(base, it.id).map((w) => w.id));
        const sn = snapPoint(base, world, { cmPerPx: 1 / s.view.zoom, disabled: e.shiftKey, excludeNodes: new Set([it.id]), excludeWalls });
        it.snap = sn;
        s.livePlan((p) => moveNodes(p, { [it.id]: sn.point }));
        setSnap(sn);
        setGuides(sn.guides);
        return;
      }
      case 'opening': {
        if (!it.started) {
          if (!moved(it.startClient)) return;
          it.started = true;
          s.beginGesture();
        }
        const base = useEditor.getState().gestureBase!.plan;
        const o = base.openings[it.id];
        const f = wallFrame(base, base.walls[o.wallId]);
        const want = clampOffset(f.length, o.width, Math.round(dot(sub(world, f.a), f.u) - it.grab));
        if (fitsOpening(base, o.wallId, want, o.width, o.id)) s.livePlan((p) => updateOpening(p, it.id, { offset: want }));
        return;
      }
      case 'label': {
        if (!it.started) {
          if (!moved(it.startClient)) return;
          it.started = true;
          s.beginGesture();
        }
        const p = sub(world, it.grab);
        const at = { x: Math.round(p.x), y: Math.round(p.y) };
        s.livePlan((base) => upsertRoomTag(base, { id: it.tagId, ...at })[0]);
        return;
      }
      case 'fixture': {
        if (!it.started) {
          if (!moved(it.startClient)) return;
          it.started = true;
          s.beginGesture();
        }
        const base = useEditor.getState().gestureBase!.plan;
        const f = base.fixtures[it.id];
        if (!f) return;
        const p = add(it.origin, sub(world, it.start));
        // Arrastrado desde la pared, el punto de agarre es el del cursor: se vuelve a pegar a la pared.
        const g = e.shiftKey ? { x: Math.round(p.x), y: Math.round(p.y), rotation: f.rotation } : snapFixture(base, f.kind, FIXTURES[f.kind].mount === 'pared' ? world : p, fixtureTol(), f.rotation);
        s.livePlan((q) => ({ ...q, fixtures: { ...q.fixtures, [f.id]: { ...f, x: g.x, y: g.y, rotation: g.rotation } } }));
        return;
      }
      case 'locked':
        if (!it.warned && moved(it.startClient)) {
          it.warned = true;
          s.flashNotice(it.notice);
        }
        return;
      case 'structure': {
        if (!it.started) {
          if (!moved(it.startClient)) return;
          it.started = true;
          s.beginGesture();
        }
        const base = useEditor.getState().gestureBase!.plan;
        const d = sub(world, it.start);
        const ids = Object.keys(it.origins);
        const one = ids.length === 1 ? base.structure[ids[0]] : null;
        if (one && onFloor(one) && !e.shiftKey) {
          // Uno solo: con imán a muros, rincones y nudos, como al ponerlo.
          const o = it.origins[one.id];
          const sn = snapStructure(base, one, { x: o.x + d.x, y: o.y + d.y }, fixtureTol(), one.rotation);
          s.livePlan((p) => ({ ...p, structure: { ...p.structure, [one.id]: { ...one, x: sn.x, y: sn.y, rotation: sn.rotation } } }));
        } else {
          const step = { x: Math.round(d.x), y: Math.round(d.y) };
          s.livePlan((p) => {
            const structure = { ...p.structure };
            for (const id of ids) if (structure[id]) structure[id] = { ...structure[id], x: it.origins[id].x + step.x, y: it.origins[id].y + step.y };
            return { ...p, structure };
          });
        }
        return;
      }
      case 'furniture': {
        if (!it.started) {
          if (!moved(it.startClient)) return;
          it.started = true;
          s.beginGesture();
        }
        const base = useEditor.getState().gestureBase!.plan;
        const d = sub(world, it.start);
        const ids = Object.keys(it.origins);
        if (ids.length === 1 && base.furniture[it.id] && isFigureType(base.furniture[it.id].type)) {
          // Un habitante: se sienta o se tumba en el mueble sobre el que se suelta.
          const f = base.furniture[it.id];
          const o = it.origins[it.id];
          const sn = snapFigure(base, f, { x: o.x + d.x, y: o.y + d.y }, { free: e.shiftKey });
          s.livePlan((p) => ({ ...p, furniture: { ...p.furniture, [f.id]: { ...f, ...sn } } }));
        } else if (ids.length === 1 && base.furniture[it.id]) {
          // Uno solo: con imán a las paredes y a los muebles vecinos.
          const f = base.furniture[it.id];
          const o = it.origins[it.id];
          const cand = { ...f, x: o.x + d.x, y: o.y + d.y };
          let sn: { x: number; y: number; rotation: number; elevation: number; corner?: 'left' | 'right' };
          if (e.shiftKey) {
            const p = { x: Math.round(cand.x), y: Math.round(cand.y) };
            sn = { ...p, rotation: f.rotation, elevation: freeElevation(base, f, p) };
          } else sn = snapPlaced(base, cand, { tol: furnitureTol() });
          const mirror = sn.corner && catalogItem(f.type).corner ? sn.corner === 'right' : f.mirror;
          s.livePlan((p) => ({ ...p, furniture: { ...p.furniture, [f.id]: { ...f, x: sn.x, y: sn.y, rotation: sn.rotation, mirror, elevation: sn.elevation } } }));
        } else {
          const g = e.shiftKey ? null : selectedGroup(base, ids);
          const fr = g && groupFrame(base, g.id);
          if (g && fr) {
            // Un grupo entero: con imán a las paredes y a los muebles de al lado, como un mueble.
            const sn = snapFurniture(base, { ...fr, x: fr.x + d.x, y: fr.y + d.y }, { tol: furnitureTol(), exclude: new Set(ids) });
            const placed = placeGroup(base, g.id, { x: sn.x, y: sn.y }, sn.rotation);
            s.livePlan(() => placed);
          } else s.livePlan((p) => moveFurniture(p, it.origins, { x: Math.round(d.x), y: Math.round(d.y) }));
        }
        return;
      }
      case 'rotate-group': {
        if (!it.started) {
          if (!moved(it.startClient)) return;
          it.started = true;
          s.beginGesture();
        }
        const base = useEditor.getState().gestureBase!.plan;
        const fr = groupFrame(base, it.id);
        if (!fr) return;
        // Como el de un mueble: el tirador está delante del frente del grupo.
        let deg = (Math.atan2(world.y - fr.y, world.x - fr.x) * 180) / Math.PI - 90;
        deg = e.shiftKey ? Math.round(deg) : Math.round(deg / 15) * 15;
        const rotation = normDeg(deg);
        const placed = placeGroup(base, it.id, fr, rotation);
        s.livePlan(() => placed);
        setDragInfo({ text: `${rotation}°`, at: world });
        return;
      }
      case 'rotate': {
        if (!it.started) {
          if (!moved(it.startClient)) return;
          it.started = true;
          s.beginGesture();
        }
        const base = useEditor.getState().gestureBase!.plan;
        const f = base.furniture[it.id];
        if (!f) return;
        // El tirador está delante del frente (eje y del mueble), que va 90° por detrás del giro.
        let deg = (Math.atan2(world.y - f.y, world.x - f.x) * 180) / Math.PI - 90;
        deg = e.shiftKey ? Math.round(deg) : Math.round(deg / 15) * 15;
        const rotation = normDeg(deg);
        s.livePlan((p) => ({ ...p, furniture: { ...p.furniture, [f.id]: { ...f, rotation } } }));
        setDragInfo({ text: `${rotation}°`, at: world });
        return;
      }
      case 'bg': {
        if (!it.started) {
          if (!moved(it.startClient)) return;
          it.started = true;
          s.beginGesture();
        }
        const d = sub(world, it.start);
        s.live((doc) => (doc.bg ? { ...doc, bg: { ...doc.bg, cx: it.cx + d.x, cy: it.cy + d.y } } : doc));
        return;
      }
      case 'marquee': {
        if (!it.started && !moved(it.startClient)) return;
        it.started = true;
        setMarquee({ a: it.startClient, b: l });
        return;
      }
      case 'click': {
        if (it.touch && moved(it.startClient)) {
          inter.current = { kind: 'pan', startClient: it.startClient, view: s.view };
          setPanning(true);
          return;
        }
        break;
      }
    }

    // Sin arrastre: vista previa de la herramienta.
    switch (s.tool) {
      case 'select': {
        const h = hitTest(world);
        setHover((prev) => (sameHover(prev, h) ? prev : h));
        break;
      }
      case 'wall': {
        if (chainRef.current && numRef.current && !lengthFocus.current) break;
        const sn = wallSnap(world, e.shiftKey);
        setSnap(sn);
        setGuides(sn.guides);
        break;
      }
      case 'door':
      case 'window':
        setPreview(computePreview(world));
        break;
      case 'furniture':
        setGhost(computeGhost(world, e.shiftKey));
        break;
      case 'fixture':
        setFixtureGhost(computeFixtureGhost(world, e.shiftKey));
        break;
      case 'structure': {
        if (s.structureKind === 'viga') {
          const sn = doSnap(world, beamRef.current, e.shiftKey);
          setSnap(sn);
          setGuides(sn.guides);
        } else setStructGhost(computeStructGhost(world, e.shiftKey));
        break;
      }
      case 'detect':
        setHoverDet(s.detection ? detectedAt(s.detection.result, world, HIT_PX / s.view.zoom) : null);
        break;
      case 'measure': {
        const m = measureRef.current;
        const sn = doSnap(world, m && !m.b ? m.a : null, e.shiftKey);
        setSnap(sn);
        setGuides(sn.guides);
        break;
      }
      case 'calibrate': {
        const sn = doSnap(world, calibRef.current, e.shiftKey);
        setSnap(sn);
        setGuides(sn.guides);
        break;
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    cancelLongPress();
    if (e.pointerType === 'touch') {
      touches.current.delete(e.pointerId);
      if (inter.current.kind === 'pinch') {
        // Al levantar un dedo se acaba el pellizco; el que queda no empieza nada hasta volver a tocar.
        if (touches.current.size < 2) inter.current = { kind: 'none' };
        return;
      }
    }
    const l = local(e);
    const world = toWorld(l);
    const s = useEditor.getState();
    const it = inter.current;
    inter.current = { kind: 'none' };
    setDragInfo(null);
    setGuides([]);
    switch (it.kind) {
      case 'pan':
        setPanning(false);
        return;
      case 'wall':
      case 'opening':
      case 'bg':
      case 'furniture':
      case 'fixture':
      case 'structure':
      case 'rotate':
      case 'rotate-group':
        if (it.started) s.endGesture();
        return;
      case 'locked':
        return;
      case 'label': {
        if (!it.started) return;
        s.endGesture();
        // La estancia sigue seleccionada en su nuevo sitio (si la etiqueta ha caído en una).
        const t = useEditor.getState().doc.plan.rooms[it.tagId];
        if (t) s.select(roomAt(useEditor.getState().doc.plan, t) ? { room: { x: t.x, y: t.y } } : {});
        return;
      }
      case 'node': {
        if (!it.started) return;
        // El que se desliza por un muro bloqueado no se une a otro nudo ni a otro muro al soltarlo.
        const sn = nodeFreedom(useEditor.getState().doc.plan, it.id).kind === 'free' ? it.snap : null;
        if (sn?.target.kind === 'node') {
          const keep = sn.target.id;
          s.livePlan(() => mergeNodes(useEditor.getState().doc.plan, keep, it.id));
          s.select({ nodes: [keep] });
        } else if (sn?.target.kind === 'wall') {
          const t = sn.target;
          s.livePlan(() => {
            const [p, nid] = splitWall(useEditor.getState().doc.plan, t.id, t.point);
            return mergeNodes(p, nid, it.id);
          });
        }
        s.endGesture();
        setSnap(null);
        return;
      }
      case 'marquee': {
        setMarquee(null);
        if (!it.started) {
          const r = s.showRooms ? hitTest(world) : null;
          if (r?.kind === 'room') s.select({ room: world });
          else if (!it.additive) s.select({});
          return;
        }
        // El recuadro es el de la pantalla: se mira dónde cae cada punto en pantalla.
        const x0 = Math.min(it.startClient.x, l.x);
        const x1 = Math.max(it.startClient.x, l.x);
        const y0 = Math.min(it.startClient.y, l.y);
        const y1 = Math.max(it.startClient.y, l.y);
        const inside = (w: Vec) => {
          const p = worldToScreen(w, s.view, s.viewport);
          return p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
        };
        const p = s.doc.plan;
        const walls = Object.values(p.walls).filter((w) => inside(p.nodes[w.a]) && inside(p.nodes[w.b])).map((w) => w.id);
        const openings = Object.values(p.openings).filter((o) => inside(openingCenter(p, o))).map((o) => o.id);
        // Un elemento de un grupo trae a todo su grupo.
        const furniture = s.showFurniture ? expandGroups(p, Object.values(p.furniture).filter((m) => inside(m)).map((m) => m.id)) : [];
        const fixtures = Object.values(p.fixtures).filter((f) => inside(f)).map((f) => f.id);
        const structure = Object.values(p.structure).filter((x) => inside(x)).map((x) => x.id);
        const prev = it.additive ? s.selection : emptySelection();
        s.select({
          walls: [...new Set([...prev.walls, ...walls])],
          openings: [...new Set([...prev.openings, ...openings])],
          nodes: prev.nodes,
          furniture: [...new Set([...prev.furniture, ...furniture])],
          fixtures: [...new Set([...prev.fixtures, ...fixtures])],
          structure: [...new Set([...prev.structure, ...structure])],
        });
        return;
      }
      case 'click':
        if (dist(it.startClient, l) < DRAG_PX * 2) toolClick(world, e.shiftKey);
        return;
    }
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const s = useEditor.getState();
    const world = toWorld(local(e));
    if (s.tool === 'wall') {
      setChain(null);
      return;
    }
    if (s.tool !== 'select') return;
    const hit = hitTest(world);
    if (hit?.kind === 'furniture') {
      // Doble clic en un elemento de un grupo: solo ese elemento.
      if (s.doc.plan.furniture[hit.id]?.group) s.select({ furniture: [hit.id] });
      return;
    }
    if (hit?.kind === 'room' || (hit?.kind === 'label' && hit.room)) {
      s.select({ room: hit.kind === 'room' ? world : hit.at });
      setTimeout(() => window.dispatchEvent(new Event(FOCUS_ROOM_NAME)), 0);
      return;
    }
    if (hit?.kind === 'wall') splitAt(hit.id, world);
  };

  /** Parte el muro por el punto (al centímetro) y selecciona el nudo nuevo. */
  const splitAt = (wallId: Id, world: Vec) => {
    const s = useEditor.getState();
    const f = wallFrame(s.doc.plan, s.doc.plan.walls[wallId]);
    const d = Math.round(projectOnSegment(world, f.a, f.b).tc * f.length);
    let nodeId: Id | null = null;
    s.commitPlan((p) => {
      const [np, nid] = splitWall(p, wallId, add(f.a, mul(f.u, d)));
      nodeId = nid;
      return np;
    });
    if (nodeId) s.select({ nodes: [nodeId] });
  };

  /**
   * Menú contextual en el punto l (de la pantalla): selecciona lo que hay debajo si no lo estaba y
   * ofrece lo que se le puede hacer. Las acciones que no se pueden no salen (la barra de
   * Propiedades sí las enseña, con el porqué).
   */
  const openMenu = (l: Vec, touch = false) => {
    const s = useEditor.getState();
    if (s.tool !== 'select') return;
    const world = toWorld(l);
    const hit = hitTest(world);
    const sel = s.selection;
    const plan = s.doc.plan;
    const items: MenuItem[] = [];
    if (!hit) {
      s.select({});
      setMenu(null);
      return;
    }
    if (hit.kind === 'furniture' || hit.kind === 'rotate') {
      if (!sel.furniture.includes(hit.id)) s.select({ furniture: expandGroups(plan, [hit.id]) });
    } else if (hit.kind === 'rotate-group') {
      // El tirador solo sale con el grupo seleccionado.
    } else if (hit.kind === 'fixture' || hit.kind === 'structure' || hit.kind === 'opening' || hit.kind === 'node') {
      const key = ({ fixture: 'fixtures', structure: 'structure', opening: 'openings', node: 'nodes' } as const)[hit.kind];
      if (!sel[key].includes(hit.id)) s.select({ [key]: [hit.id] });
    } else if (hit.kind === 'wall') {
      if (!sel.walls.includes(hit.id)) s.select({ walls: [hit.id] });
      items.push({ label: 'Partir aquí', title: 'Añade un nudo en este punto del muro (también con doble clic)', onSelect: () => splitAt(hit.id, world) });
    } else if (hit.kind === 'room' || (hit.kind === 'label' && hit.room)) {
      const at = hit.kind === 'room' ? world : hit.at;
      s.select({ room: at });
      items.push({
        label: 'Nombrar estancia',
        title: 'Escribe su nombre en Propiedades (también con doble clic)',
        onSelect: () => {
          useEditor.getState().select({ room: at });
          setTimeout(() => window.dispatchEvent(new Event(FOCUS_ROOM_NAME)), 0);
        },
      });
    } else if (hit.kind === 'label') {
      setMenu(null);
      return;
    }
    // Con un elemento de un grupo: coger el grupo entero o solo ese elemento.
    const fid = hit.kind === 'furniture' || hit.kind === 'rotate' ? hit.id : null;
    const g = fid ? groupOf(plan, fid) : null;
    if (g && fid) {
      const members = groupMembers(plan, g.id);
      const now = useEditor.getState().selection.furniture;
      if (now.length === 1) items.push({ label: 'Seleccionar el grupo', title: `«${g.name}»: todos sus elementos`, onSelect: () => useEditor.getState().select({ furniture: members }) });
      else items.push({ label: 'Seleccionar solo este', title: 'Ctrl+clic (o doble clic) en un elemento del grupo', onSelect: () => useEditor.getState().select({ furniture: [fid] }) });
    }
    const acts = selectionActions(plan, useEditor.getState().selection);
    const rows: [ActionKey, string, string?][] = [
      ['duplicate', 'Duplicar', 'Ctrl+D'],
      ['rotate', 'Girar', 'G'],
      ['mirror', 'Reflejar'],
      ['lock', acts?.lock.pressed ? 'Desbloquear' : 'Bloquear', 'Ctrl+Mayús+L'],
      ['remove', 'Eliminar', 'Supr'],
    ];
    let first = true;
    for (const [key, label, hint] of rows) {
      const info = acts?.[key];
      if (!info?.enabled) continue;
      items.push({ label, hint, title: info.title, separated: first && items.length > 0, onSelect: () => runAction(key) });
      first = false;
    }
    // Con el dedo, un poco apartado para que el dedo no lo tape.
    setMenu(items.length ? { x: l.x + (touch ? 12 : 0), y: l.y + (touch ? 12 : 0), items, touch } : null);
  };

  /** Deja sin hacer lo que estaba empezado (arrastre, recuadro…): el plano vuelve a como estaba. */
  const abortInteraction = () => {
    const s = useEditor.getState();
    if (s.gestureBase) s.cancelGesture();
    if (inter.current.kind === 'pan') setPanning(false);
    inter.current = { kind: 'none' };
    setMarquee(null);
    setDragInfo(null);
    setGuides([]);
  };

  /** Con dos dedos: lo que hacía el primero se deja y se pasa a pellizcar. */
  const startPinch = () => {
    cancelLongPress();
    abortInteraction();
    const [[ia, a], [ib, b]] = [...touches.current.entries()];
    inter.current = { kind: 'pinch', ids: [ia, ib], d0: Math.max(1, dist(a, b)), mid0: mul(add(a, b), 0.5), view: useEditor.getState().view };
  };

  /** Pellizcar: la distancia entre los dedos da el zoom y el punto entre ellos sigue a los dedos. */
  const pinchMove = (it: Extract<Interaction, { kind: 'pinch' }>) => {
    const a = touches.current.get(it.ids[0]);
    const b = touches.current.get(it.ids[1]);
    if (!a || !b) return;
    const s = useEditor.getState();
    const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, (it.view.zoom * dist(a, b)) / it.d0));
    const held = screenToWorld(it.mid0, it.view, s.viewport);
    const off = screenToWorld(mul(add(a, b), 0.5), { x: 0, y: 0, zoom, rot: it.view.rot }, s.viewport);
    s.setView({ ...it.view, zoom, x: held.x - off.x, y: held.y - off.y });
  };

  const cancelLongPress = () => {
    if (longPress.current) clearTimeout(longPress.current.timer);
    if (longPress.current) longPress.current.timer = 0;
  };

  // Rueda: zoom alrededor del cursor.
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      // La rueda sobre una lista que se desplaza (los avisos) o una ventana no acerca el plano.
      if ((e.target as Element | null)?.closest?.('.checks-card, dialog')) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      if (e.shiftKey && !e.ctrlKey) {
        // Con Mayús, la rueda gira la vista: 5° por paso de una rueda normal (algunos navegadores la
        // pasan a horizontal con Mayús).
        const d = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * scale;
        if (d) useEditor.getState().rotateView(Math.max(-45, Math.min(45, d * 0.05)));
        return;
      }
      const k = e.ctrlKey ? 0.01 : 0.0015;
      useEditor.getState().zoomAt({ x: e.clientX - r.left, y: e.clientY - r.top }, Math.exp(-e.deltaY * scale * k));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  /**
   * Tramo de muro con la longitud escrita (tecla o campo), en la dirección de la vista previa: la del
   * ratón al escribir la primera cifra. false: no había longitud.
   */
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const lengthFocus = useRef(false);
  const commitTypedRef = useRef<() => boolean>(() => false);
  commitTypedRef.current = () => {
    const c = chainRef.current;
    const length = Number(numRef.current.replace(',', '.'));
    if (!c || !numRef.current || !(length > 0)) return false;
    const sn = snapRef.current ?? wallSnap(toWorld(lastLocal.current), false);
    let dir = norm(sub(sn.point, c.point));
    if (len(dir) === 0) dir = { x: 1, y: 0 };
    const end = add(c.point, mul(dir, length));
    commitWallTo({ kind: 'free', point: end }, end);
    setNumBuf('');
    return true;
  };

  // ---------------------------------------------------------------------------
  // Teclado propio del lienzo

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target) || document.querySelector('dialog[open]')) return;
      const s = useEditor.getState();
      if (e.key === ' ') {
        // Solo si el foco no está en un botón del panel, para no impedir pulsarlo con la barra.
        const a = document.activeElement;
        if (a === document.body || a === hostRef.current) {
          spaceDown.current = true;
          e.preventDefault();
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const c = chainRef.current;
      if (s.tool === 'wall' && c) {
        if (/^[0-9]$/.test(e.key) || ((e.key === ',' || e.key === '.') && !numRef.current.includes(','))) {
          setNumBuf(numRef.current + (e.key === '.' ? ',' : e.key));
          e.preventDefault();
          return;
        }
        if (e.key === 'Backspace' && numRef.current) {
          setNumBuf(numRef.current.slice(0, -1));
          e.preventDefault();
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          if (!commitTypedRef.current()) setChain(null);
          return;
        }
      }
      if (e.key === 'Escape') {
        if (inter.current.kind !== 'none' && inter.current.kind !== 'click') {
          s.cancelGesture();
          inter.current = { kind: 'none' };
          setMarquee(null);
          setDragInfo(null);
          return;
        }
        if (numRef.current) setNumBuf('');
        else if (chainRef.current) setChain(null);
        else if (beamRef.current) setBeamStart(null);
        else if (measureRef.current) setMeasure(null);
        else if (calibRef.current) setCalibA(null);
        else if (s.tool !== 'select') s.setTool('select');
        else s.select({});
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && s.tool === 'select') {
        e.preventDefault();
        s.deleteSelection();
        return;
      }
      if (e.key === 'g' || e.key === 'G') {
        const step = e.shiftKey ? -90 : 90;
        if (s.tool === 'furniture' && s.placing) {
          ghostRot.current = normDeg(ghostRot.current + step);
          setGhost(computeGhost(toWorld(lastLocal.current), false));
        } else if (s.tool === 'structure' && s.structureKind !== 'viga') {
          structRot.current = normDeg(structRot.current + step);
          setStructGhost(computeStructGhost(toWorld(lastLocal.current), false));
        } else if (s.tool === 'select' && selectionCount(s.selection)) {
          s.rotateSelection(step);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') spaceDown.current = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [wallSnap]);

  // ---------------------------------------------------------------------------
  // Dibujo

  const vp = viewport;
  const vis = visibleBounds(view, vp);
  const transform = `translate(${vp.w / 2} ${vp.h / 2})${view.rot ? ` rotate(${view.rot})` : ''} scale(${view.zoom}) translate(${-view.x} ${-view.y})`;

  const selWalls = selection.walls;
  const hoverWall = tool === 'select' && hover?.kind === 'wall' && !selWalls.includes(hover.id) ? [hover.id] : null;
  const chainWall = selWalls.length === 1 ? selWalls[0] : selection.openings.length === 1 ? plan.openings[selection.openings[0]]?.wallId : null;

  const nodeIds = new Set<Id>();
  for (const id of selWalls) {
    const w = plan.walls[id];
    if (w) nodeIds.add(w.a).add(w.b);
  }
  if (tool === 'select' && hover?.kind === 'node') nodeIds.add(hover.id);
  for (const id of selection.nodes) nodeIds.delete(id);

  const st = useEditor.getState();
  const wallPreview = (() => {
    if (tool !== 'wall' || !chain || !snap) return null;
    const a = chain.point;
    const b = numBuf && Number(numBuf.replace(',', '.')) > 0 ? add(a, mul(norm(sub(snap.point, a)), Number(numBuf.replace(',', '.')))) : snap.point;
    const l = dist(a, b);
    if (l < 0.5) return null;
    const u = norm(sub(b, a));
    const n = { x: -u.y, y: u.x };
    const t = st.wallThickness[st.wallKind] / 2;
    const poly = [add(a, mul(n, t)), add(b, mul(n, t)), add(b, mul(n, -t)), add(a, mul(n, -t))];
    return { a, b, l, poly };
  })();

  const cursorClass = panning ? 'is-panning' : `tool-${tool}`;
  // El grupo seleccionado (si se ha cogido entero) y el que está bajo el cursor.
  const selGroup = showFurniture ? selectedGroup(plan, selection.furniture) : null;
  const selGroupFrame = selGroup ? groupFrame(plan, selGroup.id) : null;
  const hoverGroupId = showFurniture && tool === 'select' && hover?.kind === 'furniture' && !selection.furniture.includes(hover.id) ? (plan.furniture[hover.id]?.group ?? null) : null;
  const hoverGroupFrame = hoverGroupId ? groupFrame(plan, hoverGroupId) : null;

  const roomsResult = showRooms ? detectRooms(plan) : null;
  const selRoom = selection.room ? roomAt(plan, selection.room) : null;
  const hoverRoom = tool === 'select' && hover && (hover.kind === 'room' || hover.kind === 'label') && hover.room && hover.room.key !== selRoom?.key ? hover.room : null;
  const obras = useMemo(() => (obrasPlan ? diffWallsCached(obrasPlan, plan) : null), [obrasPlan, plan]);
  // Pilares, bajantes y patinillos de la versión de referencia que ya no están.
  const removedStructure = useMemo(
    () => (obrasPlan ? Object.values(obrasPlan.structure).filter((e) => !plan.structure[e.id] && onFloor(e)) : []),
    [obrasPlan, plan],
  );
  const structDraft = structureDrafts[structureKind];
  const structPreview: Omit<Structure, 'id'> | null =
    tool === 'structure' && structureKind !== 'viga' && structGhost ? { ...fromDraft(structureKind, structDraft), ...structGhost } : null;

  return (
    <div
      ref={hostRef}
      className={`canvas ${cursorClass}`}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => {
        if (inter.current.kind === 'none') {
          setCursor(null);
          coords.set(null);
          setHover(null);
          setPreview(null);
        }
      }}
      onDoubleClick={onDoubleClick}
      onContextMenu={(e) => {
        e.preventDefault();
        // El navegador también lo lanza tras la pulsación larga: el menú ya está abierto.
        if (longPress.current && Date.now() - longPress.current.opened < 1000) return;
        openMenu(local(e));
      }}
      aria-label="Plano"
    >
      <svg width={vp.w} height={vp.h} className="canvas-svg" data-rot={view.rot}>
        <Defs px={px} />
        <ViewRotation.Provider value={view.rot}>
        <g transform={transform} className="plan-view">
          <GridLayer x0={vis.minX} y0={vis.minY} x1={vis.maxX} y1={vis.maxY} zoom={view.zoom} />
          {bgImage && bg && bgUrl && bgImage.visible && <BackgroundLayer img={bgImage} place={bg} url={bgUrl} />}
          {roomsResult && <RoomsLayer rooms={roomsResult.rooms} />}
          {hoverRoom && <RoomHighlight room={hoverRoom} className="hover-room" px={px} />}
          {selRoom && <RoomHighlight room={selRoom} className="sel-room" px={px} />}
          {obras && <DemolishedLayer segs={obras.demolished} px={px} />}
          {showFurniture && <FurnitureLayer plan={plan} px={px} />}
          <WallsLayer plan={plan} />
          <SeparatorsLayer plan={plan} px={px} />
          <StructureLayer plan={plan} px={px} />
          {removedStructure.map((e) => (
            <StructureHighlight key={e.id} e={e} px={px} className="st-demo" />
          ))}
          {selection.structure.map((id) => plan.structure[id] && <StructureHighlight key={id} e={plan.structure[id]} px={px} className="sel-structure" />)}
          {tool === 'select' && hover?.kind === 'structure' && !selection.structure.includes(hover.id) && plan.structure[hover.id] && (
            <StructureHighlight e={plan.structure[hover.id]} px={px} className="hover-structure" />
          )}
          {[...new Set([...selection.structure, ...(tool === 'select' && hover?.kind === 'structure' ? [hover.id] : [])])].map(
            (id) => plan.structure[id]?.locked && <StructureLock key={`lock-${id}`} e={plan.structure[id]} px={px} />,
          )}
          {structPreview && <StructureSymbol e={structPreview} px={px} className="st-ghost" />}
          {obras && <AddedLayer segs={obras.added} />}
          {hoverWall && <WallHighlight plan={plan} ids={hoverWall} className="hover-wall" px={px} />}
          {selWalls.length > 0 && <WallHighlight plan={plan} ids={selWalls} className="sel-wall" px={px} />}
          {showFurniture &&
            selection.furniture.map(
              (id) => plan.furniture[id] && <FurnitureHighlight key={id} f={plan.furniture[id]} px={px} className="sel-furniture" handle={selection.furniture.length === 1 && tool === 'select' && !plan.furniture[id].locked} />,
            )}
          {showFurniture && tool === 'select' && hover?.kind === 'furniture' && !selection.furniture.includes(hover.id) && plan.furniture[hover.id] && !hoverGroupFrame && (
            <FurnitureHighlight f={plan.furniture[hover.id]} px={px} className="hover-furniture" />
          )}
          {selGroupFrame && <GroupHighlight frame={selGroupFrame} px={px} className="sel-group" handle={tool === 'select' && !selection.furniture.some((id) => plan.furniture[id]?.locked)} />}
          {hoverGroupFrame && <GroupHighlight frame={hoverGroupFrame} px={px} className="hover-group" />}
          {tool === 'furniture' && placing && ghost && <FurnitureSymbol f={{ ...placing, ...ghost }} className="fu-ghost" />}
          <OpeningsLayer plan={plan} px={px} />
          <FixturesLayer plan={plan} px={px} />
          {selection.fixtures.map((id) => plan.fixtures[id] && <FixtureHighlight key={id} f={plan.fixtures[id]} px={px} className="sel-fixture" />)}
          {tool === 'select' && hover?.kind === 'fixture' && !selection.fixtures.includes(hover.id) && plan.fixtures[hover.id] && (
            <FixtureHighlight f={plan.fixtures[hover.id]} px={px} className="hover-fixture" />
          )}
          {tool === 'fixture' && fixtureGhost && <FixtureSymbol f={{ kind: useEditor.getState().fixtureKind, ...fixtureGhost }} px={px} className="fx-ghost" />}
          {detection && <DetectionLayer det={detection.result} excluded={detection.excluded} hover={tool === 'detect' ? hoverDet : null} px={px} />}
          {roomsResult && <RoomLabels rooms={roomsResult.rooms} orphans={roomsResult.orphanTags} plan={plan} px={px} />}
          {selection.openings.map((id) => plan.openings[id] && <OpeningHighlight key={id} plan={plan} opening={plan.openings[id]} px={px} />)}
          {tool === 'select' && hover?.kind === 'opening' && !selection.openings.includes(hover.id) && plan.openings[hover.id] && (
            <OpeningHighlight plan={plan} opening={plan.openings[hover.id]} px={px} />
          )}
          {[...new Set([...selWalls, ...(hoverWall ?? [])])].map((id) => {
            const w = plan.walls[id];
            if (!w?.locked) return null;
            // En medio del tramo macizo más largo, para que no tape una puerta o una ventana.
            const f = wallFrame(plan, w);
            const [s, e] = wallPieces(plan, w).reduce((best, p) => (p[1] - p[0] > best[1] - best[0] ? p : best), [f.length / 2, f.length / 2]);
            return <LockBadge key={`lock-${id}`} at={add(f.a, mul(f.u, (s + e) / 2))} px={px} className="wall-lock" />;
          })}
          {[...new Set([...selection.openings, ...(tool === 'select' && hover?.kind === 'opening' ? [hover.id] : [])])].map(
            (id) => plan.openings[id]?.locked && <LockBadge key={`lock-${id}`} at={openingCenter(plan, plan.openings[id])} px={px} className="opening-lock" />,
          )}
          {showFurniture &&
            [...new Set([...selection.furniture, ...(tool === 'select' && hover?.kind === 'furniture' ? [hover.id] : [])])].map(
              (id) => plan.furniture[id]?.locked && <LockBadge key={`lock-${id}`} at={plan.furniture[id]} px={px} className="furniture-lock" />,
            )}
          {[...new Set([...selection.fixtures, ...(tool === 'select' && hover?.kind === 'fixture' ? [hover.id] : [])])].map(
            (id) => plan.fixtures[id]?.locked && <LockBadge key={`lock-${id}`} at={plan.fixtures[id]} px={px} className="fixture-lock" />,
          )}
          {showDims && <AllDimsLayer plan={plan} px={px} skip={chainWall} />}
          {chainWall && <WallChainDims plan={plan} wallId={chainWall} px={px} />}
          {tool === 'wall' && <NodeDots plan={plan} ids={Object.keys(plan.nodes)} px={px * 0.7} className="node-faint" />}
          <NodeDots plan={plan} ids={nodeIds} px={px} className="node" />
          <NodeDots plan={plan} ids={selection.nodes} px={px * 1.2} className="node-sel" />

          {/* Herramientas */}
          {guides.map((g, i) => (
            <line key={i} x1={g.a.x} y1={g.a.y} x2={g.b.x} y2={g.b.y} className="guide" style={{ strokeWidth: px, strokeDasharray: `${5 * px} ${4 * px}` }} />
          ))}
          {wallPreview && (
            <>
              <path d={polyPath(wallPreview.poly)} className="wall-preview" />
              <Dim a={wallPreview.a} b={wallPreview.b} offset={st.wallThickness[st.wallKind] / 2 + 16 * px} text={`${metres(wallPreview.l)} m`} px={px} className="dim-sel" />
            </>
          )}
          {tool === 'structure' && structureKind === 'viga' && beamStart && (
            <BeamPreview a={beamStart} b={snap?.point ?? cursor ?? beamStart} width={structDraft.depth} drop={structDraft.drop} px={px} />
          )}
          {(tool === 'wall' || tool === 'measure' || tool === 'calibrate' || (tool === 'structure' && structureKind === 'viga') || inter.current.kind === 'node') && snap && snap.kind !== 'free' && (
            <SnapMark p={snap.point} kind={snap.kind} px={px} />
          )}
          {preview && plan.walls[preview.wallId] && (
            <OpeningSymbol
              f={wallFrame(plan, plan.walls[preview.wallId])}
              kind={preview.kind}
              offset={preview.offset}
              width={preview.width}
              thickness={plan.walls[preview.wallId].thickness}
              hinge="a"
              side={preview.side}
              exterior={preview.exterior}
              px={px}
              className={preview.valid ? 'op-preview' : 'op-invalid'}
            />
          )}
          {showChecks && <ChecksLayer issues={issues} px={px} />}
          {measure && (
            <MeasureLine a={measure.a} b={measure.b ?? snap?.point ?? cursor ?? measure.a} px={px} className="measure" />
          )}
          {tool === 'calibrate' && calibA && <MeasureLine a={calibA} b={snap?.point ?? cursor ?? calibA} px={px} className="calib" />}
          {calibration && <MeasureLine a={calibration.a} b={calibration.b} px={px} className="calib" />}
        </g>
        </ViewRotation.Provider>
        {/* El recuadro de selección va en pantalla, derecho aunque la vista esté girada. */}
        {marquee && (
          <rect
            x={Math.min(marquee.a.x, marquee.b.x)}
            y={Math.min(marquee.a.y, marquee.b.y)}
            width={Math.abs(marquee.b.x - marquee.a.x)}
            height={Math.abs(marquee.b.y - marquee.a.y)}
            className="marquee"
            style={{ strokeWidth: 1, strokeDasharray: '4 3' }}
          />
        )}
      </svg>

      {notice && (
        <div className="canvas-notice" role="status">
          <span>{notice}</span>
          <button type="button" className="btn-link" onClick={() => useEditor.getState().setNotice(null)}>
            Cerrar
          </button>
        </div>
      )}
      <EmptyStart />
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} label="Acciones" touch={menu.touch} onClose={() => setMenu(null)} />}
      {obras && <ObrasLegend diff={obras} />}
      {showChecks && <ChecksCard issues={issues} below={!!obras} />}
      {roomsResult && !notice && <AreaBadge rooms={roomsResult.rooms} built={roomsResult.built} />}
      {tool === 'wall' && chain && (
        <WallLength
          value={numBuf}
          onChange={setNumBuf}
          onApply={() => commitTypedRef.current()}
          onCancel={() => (numRef.current ? setNumBuf('') : setChain(null))}
          onFocusChange={(on) => (lengthFocus.current = on)}
        />
      )}
      {tool === 'wall' && chain && numBuf && (
        <div className="num-input" style={{ left: lastLocal.current.x + 16, top: lastLocal.current.y + 16 }}>
          {numBuf} cm
        </div>
      )}
      {dragInfo && (
        <div className="num-input" style={{ left: lastLocal.current.x + 16, top: lastLocal.current.y + 16 }}>
          {dragInfo.text}
        </div>
      )}
      {/* Controles de la vista, juntos: encajar, acercar y alejar, y girar (el plano no cambia). La
          brújula, con la vista girada, va a la izquierda de los botones: al aparecer no los mueve. */}
      <div className="view-controls" role="group" aria-label="Vista del plano" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        {view.rot !== 0 && (
          <button
            type="button"
            className="view-compass"
            title={`Vista girada ${rotLabel(view.rot)} (el plano no cambia): la flecha señala el «arriba» del plano. Pulsa para volver a ponerla derecha.`}
            aria-label={`Vista girada ${rotLabel(view.rot)}. Volver a ponerla derecha`}
            onClick={() => useEditor.getState().setViewRotation(0)}
          >
            <IconNorth deg={view.rot} />
            <span>{rotLabel(view.rot)}</span>
          </button>
        )}
        <div className="view-rot">
          <button type="button" className="icon-btn" title="Encajar el plano en la pantalla (F)" aria-label="Encajar el plano en la pantalla" onClick={() => useEditor.getState().fitView()}>
            <IconFit />
          </button>
          <button type="button" className="icon-btn" title="Acercar (rueda)" aria-label="Acercar" onClick={() => zoomCenter(1.25)}>
            <IconPlus />
          </button>
          <button type="button" className="icon-btn" title="Alejar (rueda)" aria-label="Alejar" onClick={() => zoomCenter(1 / 1.25)}>
            <IconMinus />
          </button>
          <span className="view-sep" aria-hidden="true" />
          <button type="button" className="icon-btn" title="Girar la vista 90° a la izquierda (<) · Mayús + rueda: poco a poco" aria-label="Girar la vista 90° a la izquierda" onClick={() => useEditor.getState().rotateView(-90)}>
            <IconRotateLeft />
          </button>
          <button type="button" className="icon-btn" title="Girar la vista 90° a la derecha (>) · Mayús + rueda: poco a poco" aria-label="Girar la vista 90° a la derecha" onClick={() => useEditor.getState().rotateView(90)}>
            <IconRotateRight />
          </button>
        </div>
      </div>
      <div className="canvas-foot">
        <ScaleBar zoom={view.zoom} />
        <span className="hint">{HINTS[tool]}</span>
        <Coords store={coords} />
      </div>
    </div>
  );
}

function SnapMark({ p, kind, px }: { p: Vec; kind: SnapResult['kind']; px: number }) {
  const r = 5 * px;
  if (kind === 'node') return <rect x={p.x - r} y={p.y - r} width={r * 2} height={r * 2} className="snap-mark" style={{ strokeWidth: 1.5 * px }} />;
  if (kind === 'wall') return <path d={`M${p.x} ${p.y - r}L${p.x + r} ${p.y}L${p.x} ${p.y + r}L${p.x - r} ${p.y}Z`} className="snap-mark" style={{ strokeWidth: 1.5 * px }} />;
  return <circle cx={p.x} cy={p.y} r={r * 0.7} className="snap-mark" style={{ strokeWidth: 1.5 * px }} />;
}

function MeasureLine({ a, b, px, className }: { a: Vec; b: Vec; px: number; className: string }) {
  const view = useViewRotation();
  const l = dist(a, b);
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  return (
    <g className={className} pointerEvents="none">
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} style={{ strokeWidth: 1.5 * px }} />
      <circle cx={a.x} cy={a.y} r={3.5 * px} />
      <circle cx={b.x} cy={b.y} r={3.5 * px} />
      {l > 0.5 && (
        <text x={m.x} y={m.y} dy={-8 * px} transform={uprightAt(view, m.x, m.y)} fontSize={12 * px} style={{ strokeWidth: 3 * px }} className="dim-text measure-text">
          {metres(l)} m
        </text>
      )}
    </g>
  );
}

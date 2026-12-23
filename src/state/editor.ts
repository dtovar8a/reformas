// Estado del editor de un proyecto: el documento (plano y posición del fondo), deshacer y rehacer,
// selección, herramienta, vista, versiones y guardado automático del borrador.

import { create } from 'zustand';
import { dist } from '../model/geometry';
import { newId } from '../model/ids';
import { deleteItems, emptyPlan, emptySelection, kept, planBounds, removeRoomTags, scalePlan, selectionCount, upsertRoomTag, type Selection } from '../model/plan';
import { sanitizeRules, type CheckRules } from '../model/checks';
import { roomAt } from '../model/rooms';
import { newId as newFurnitureId } from '../model/ids';
import { type FurnitureTemplate, type MyFurniture } from '../model/furniture';
import { duplicateSelected, mirrorSelected, rotateSelected, selectionActions } from '../model/actions';
import { expandGroups, groupFurniture, groupMembers, groupsIn, ungroupFurniture } from '../model/groups';
import type { BgImage, BgPlacement, Draft, Id, OpeningKind, Plan, ProjectMeta, Vec, Version, VersionInfo, WallKind, FixtureKind, StructureKind } from '../model/types';
import { defaultDrafts, type StructureDraft } from '../model/structure';
import { allLocked, lockableOf, lockCount, setLocked } from '../model/locks';
import { FORMAT, OPENING_DEFAULTS, WALL_DEFAULTS } from '../model/types';
import { importPlanFile, type DxfChoice } from '../import/importPlan';
import { applyDetection } from '../import/detect/apply';
import { detectRaster, detectVector, vectorSegs, type VectorData } from '../import/detect/detect';
import { loadGray, loadVector } from '../import/detect/load';
import type { Raster } from '../import/detect/raster';
import { DEFAULT_DETECT, type DetectParams, type Detection } from '../import/detect/types';
import { filledWalls } from '../import/detect/vector';
import { planJson, type Repository } from '../storage/repository';
import { bgCorners, fitPoints, MAX_ZOOM, MIN_ZOOM, normRot, screenToWorld, type View, type Viewport } from './viewMath';
import { registerSave } from './pendingSave';

export type Tool = 'select' | 'wall' | 'door' | 'window' | 'furniture' | 'fixture' | 'structure' | 'measure' | 'pan' | 'calibrate' | 'moveBg' | 'detect';

/** De dónde sale la detección: los píxeles de la imagen o las líneas del PDF o DXF. */
export type DetectSource = 'imagen' | 'lineas';

/** Resultado de la detección automática, pendiente de revisar. */
export interface DetectionState {
  result: Detection;
  /** Muros y huecos que el usuario ha quitado. */
  excluded: string[];
  source: DetectSource;
  /** Hay líneas de un PDF o DXF para elegir. */
  hasVector: boolean;
  params: DetectParams;
  /** Umbral de oscuro usado con la imagen (el automático si no se ha tocado). */
  threshold: number | null;
}
/** Pestañas: selection = Propiedades, furniture = Catálogo, finishes = Acabados, surfaces = Medidas. */
export type Panel = 'selection' | 'furniture' | 'finishes' | 'surfaces' | 'background' | 'versions';
export type ViewMode = '2d' | '3d';

export interface View3DOptions {
  /** Qué se ve en 3D: el borrador o una versión guardada. */
  source: 'draft' | Id;
  /** Muros cortados a 120 cm, como en el artefacto. */
  cut: boolean;
  labels: boolean;
  /** Acabados: suelos y paredes con sus colores (si no, los colores de las zonas). */
  finishes: boolean;
}

/** Petición a la vista 3D; seq cambia en cada una para poder repetirla. */
export interface View3DRequest {
  kind: 'general' | 'cenital' | 'image' | 'tour' | 'walk';
  seq: number;
}

export interface Doc {
  plan: Plan;
  bg: BgPlacement | null;
}

const HISTORY_LIMIT = 200;
const SAVE_DELAY = 600;

export const CALIBRATE_NOTICE = 'Fija la escala: haz clic en los dos extremos de una medida que conozcas (una cota, una pared, la barra de escala).';

export interface EditorState {
  repo: Repository | null;
  dir: string | null;
  meta: ProjectMeta | null;
  bgImage: BgImage | null;
  bgUrl: string | null;
  doc: Doc;
  past: Doc[];
  future: Doc[];
  /** Documento al empezar a arrastrar; mientras existe, los cambios no van al historial. */
  gestureBase: Doc | null;
  selection: Selection;
  tool: Tool;
  wallKind: WallKind;
  wallThickness: Record<WallKind, number>;
  doorKind: OpeningKind;
  windowKind: OpeningKind;
  openingWidth: Record<OpeningKind, number>;
  view: View;
  viewport: Viewport;
  showDims: boolean;
  /** Colorea las estancias y muestra sus nombres y superficies. */
  showRooms: boolean;
  /** Versión con la que se comparan las obras (derribos y muro nuevo); null si no se muestran. */
  obrasRef: Id | null;
  /** Plano de esa versión. */
  obrasPlan: Plan | null;
  mode: ViewMode;
  v3d: View3DOptions;
  /** Mueble que se va a colocar con la herramienta de muebles. */
  placing: FurnitureTemplate | null;
  /** Instalación que se pone con su herramienta, y la altura de cada tipo (si se ha cambiado). */
  fixtureKind: FixtureKind;
  fixtureHeight: Partial<Record<FixtureKind, number>>;
  /** Elemento de estructura que se pone con su herramienta, y las medidas elegidas para cada tipo. */
  structureKind: StructureKind;
  structureDrafts: Record<StructureKind, StructureDraft>;
  showFurniture: boolean;
  /** Ventana grande abierta desde la barra de herramientas o un atajo. */
  dialog: 'budget' | 'export' | 'shortcuts' | null;
  /** Comprobaciones orientativas: marcas en el plano y lista de avisos. */
  showChecks: boolean;
  checkRules: CheckRules;
  /** Muebles guardados por el usuario (comunes a todos los proyectos). */
  myFurniture: MyFurniture[];
  v3dRequest: View3DRequest | null;
  versions: VersionInfo[];
  baseVersion: Id | null;
  /** JSON del plano de la versión base, para saber si hay cambios sin guardar como versión. */
  baseJson: string;
  saveState: 'saved' | 'pending' | 'saving' | 'error';
  saveError: string | null;
  panel: Panel;
  notice: string | null;
  /** Dos puntos marcados para fijar la escala, a falta de la medida real. */
  calibration: { a: Vec; b: Vec } | null;
  detection: DetectionState | null;
  detecting: boolean;
}

export interface EditorActions {
  openProject(repo: Repository, dir: string): Promise<void>;
  closeProject(): Promise<void>;
  commit(fn: (doc: Doc) => Doc): void;
  commitPlan(fn: (plan: Plan) => Plan): void;
  beginGesture(): void;
  live(fn: (base: Doc) => Doc): void;
  livePlan(fn: (base: Plan) => Plan): void;
  endGesture(): void;
  cancelGesture(): void;
  undo(): void;
  redo(): void;
  select(sel: Partial<Selection>): void;
  deleteSelection(): void;
  setTool(tool: Tool): void;
  setPanel(panel: Panel): void;
  setNotice(notice: string | null): void;
  /** Aviso que se quita solo al rato (si no lo ha cambiado otro). */
  flashNotice(notice: string, ms?: number): void;
  setViewport(vp: Viewport): void;
  setView(view: View): void;
  zoomAt(screen: Vec, factor: number): void;
  fitView(): void;
  /** Gira la vista 2D (no el plano) alrededor del centro de la pantalla; se guarda con el proyecto. */
  rotateView(deg: number): void;
  setViewRotation(deg: number): void;
  importBackground(file: File, pdfPage?: number, dxf?: DxfChoice): Promise<void>;
  removeBackground(): Promise<void>;
  setBgView(patch: Partial<Pick<BgImage, 'opacity' | 'visible'>>): void;
  setBgPlacement(patch: Partial<BgPlacement>, live?: boolean): void;
  requestCalibration(a: Vec, b: Vec): void;
  calibrate(realCm: number, adjustDrawn: boolean): void;
  cancelCalibration(): void;
  /** Guarda el borrador como versión nueva o, con `replace`, en esa versión (sustituye su plano). */
  saveVersion(name: string, note: string, replace?: Id): Promise<void>;
  openVersion(id: Id): Promise<void>;
  /** Cambia el nombre y la nota de una versión (su plano no). */
  renameVersion(id: Id, name: string, note: string): Promise<void>;
  /** Borra una versión del disco. El borrador no cambia. */
  deleteVersion(id: Id): Promise<void>;
  updateMeta(patch: Partial<Pick<ProjectMeta, 'name' | 'address' | 'notes'>>): void;
  setShowDims(on: boolean): void;
  setShowRooms(on: boolean): void;
  /** Muestra las obras respecto a una versión, o las oculta con null. */
  setObras(ref: Id | null): Promise<void>;
  /** Cambia la versión de referencia (y, si se están viendo las obras, las muestra respecto a ella). */
  setRefVersion(id: Id): Promise<void>;
  setMode(mode: ViewMode): void;
  setV3d(patch: Partial<View3DOptions>): void;
  request3d(kind: View3DRequest['kind']): void;
  /** Elige un mueble para colocarlo (pasa a la herramienta de muebles). */
  startPlacing(template: FurnitureTemplate): void;
  setShowFurniture(on: boolean): void;
  setShowChecks(on: boolean): void;
  setDialog(dialog: EditorState['dialog']): void;
  setCheckRules(rules: CheckRules): void;
  /** Duplica lo seleccionado (actions.ts) y selecciona las copias; si no se puede, lo dice. */
  duplicateSelection(): void;
  /** Gira lo seleccionado 90° (step: -90, al revés); en un hueco solo, le da la vuelta. Lo bloqueado se queda y se avisa. */
  rotateSelection(step?: number): void;
  /** Refleja lo seleccionado: un mueble o un grupo de izquierda a derecha, o las bisagras de un hueco. */
  mirrorSelection(): void;
  /** Agrupa los muebles seleccionados (Ctrl+G); los grupos que hubiera entre ellos se funden. */
  groupSelection(): void;
  /** Deshace los grupos de los muebles seleccionados (Ctrl+Mayús+G). */
  ungroupSelection(): void;
  /**
   * Bloquea o desbloquea lo seleccionado (Ctrl+Mayús+L). Sin decir cuál: si todo está bloqueado, lo
   * desbloquea; si no, lo bloquea entero.
   */
  lockSelection(locked?: boolean): void;
  addMyFurniture(template: FurnitureTemplate): Promise<void>;
  removeMyFurniture(id: Id): Promise<void>;
  /** Detecta muros, puertas y ventanas en el plano de fondo (o repite con otros ajustes). */
  detect(opts?: { params?: Partial<DetectParams>; source?: DetectSource }): Promise<void>;
  /** Quita o vuelve a poner un muro o hueco detectado. */
  toggleDetected(id: string): void;
  /** Pasa lo detectado al plano; replace quita antes los muros que hubiera. */
  applyDetected(replace: boolean): void;
  cancelDetection(): void;
}

const initial = (): EditorState => ({
  repo: null,
  dir: null,
  meta: null,
  bgImage: null,
  bgUrl: null,
  doc: { plan: emptyPlan(), bg: null },
  past: [],
  future: [],
  gestureBase: null,
  selection: emptySelection(),
  tool: 'select',
  wallKind: 'tabique',
  wallThickness: { exterior: WALL_DEFAULTS.exterior.thickness, tabique: WALL_DEFAULTS.tabique.thickness, carga: WALL_DEFAULTS.carga.thickness, separacion: 0 },
  doorKind: 'abatible',
  windowKind: 'ventana',
  openingWidth: Object.fromEntries(Object.entries(OPENING_DEFAULTS).map(([k, v]) => [k, v.width])) as Record<OpeningKind, number>,
  view: { x: 500, y: 400, zoom: 0.8, rot: 0 },
  viewport: { w: 0, h: 0 },
  showDims: true,
  showRooms: true,
  obrasRef: null,
  obrasPlan: null,
  mode: '2d',
  v3d: { source: 'draft', cut: false, labels: true, finishes: true },
  placing: null,
  fixtureKind: 'enchufe',
  fixtureHeight: {},
  structureKind: 'pilar',
  structureDrafts: defaultDrafts(),
  showFurniture: true,
  showChecks: false,
  checkRules: loadRules(),
  dialog: null,
  myFurniture: [],
  v3dRequest: null,
  versions: [],
  baseVersion: null,
  baseJson: planJson(emptyPlan()),
  saveState: 'saved',
  saveError: null,
  panel: 'selection',
  notice: null,
  calibration: null,
  detection: null,
  detecting: false,
});

/** Fichero con las líneas del plano de fondo (PDF vectorial o DXF). */
const VECTOR_FILE = 'plano-trazos.json';

/** Datos ya leídos para detectar, para no volver a leerlos al cambiar los ajustes. */
let rasterCache: { key: string; gray: Raster; factor: number } | null = null;
let vectorCache: { key: string; data: VectorData } | null = null;
/** Al cambiar el plano de fondo: los ficheros nuevos se llaman igual que los de antes. */
const clearDetectCaches = () => {
  rasterCache = null;
  vectorCache = null;
};

/** Planos de las versiones ya leídas, por id. */
const versionPlans = new Map<Id, Plan>();

/** Plano de una versión ya leída (al abrir el proyecto se leen todas). */
export const versionPlan = (id: Id): Plan | undefined => versionPlans.get(id);
let requestSeq = 0;

/** Versión de referencia del proyecto: la elegida o, si no hay o ya no existe, la primera. */
export function refVersion(s: Pick<EditorState, 'meta' | 'versions'>): VersionInfo | null {
  const id = s.meta?.refVersion;
  return (id && s.versions.find((v) => v.id === id)) || s.versions[0] || null;
}
let fitPending = false;
/** Al encajar, lo que se deja libre abajo para los controles de la vista (además del margen). */
const FIT_BOTTOM = 40;
/** Cuenta las aperturas y cierres de proyecto, para descartar una carga que llega tarde. */
let loadSeq = 0;

const info = (v: Version): VersionInfo => {
  const { plan: _plan, ...rest } = v;
  void _plan;
  return rest;
};

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function validSelection(sel: Selection, plan: Plan): Selection {
  return {
    walls: sel.walls.filter((id) => plan.walls[id]),
    openings: sel.openings.filter((id) => plan.openings[id]),
    nodes: sel.nodes.filter((id) => plan.nodes[id]),
    furniture: sel.furniture.filter((id) => plan.furniture[id]),
    fixtures: sel.fixtures.filter((id) => plan.fixtures[id]),
    structure: sel.structure.filter((id) => plan.structure[id]),
    room: sel.room && roomAt(plan, sel.room) ? sel.room : null,
  };
}

const RULES_KEY = 'reformas.comprobaciones';
function loadRules(): CheckRules {
  try {
    return sanitizeRules(JSON.parse(localStorage.getItem(RULES_KEY) ?? 'null'));
  } catch {
    return sanitizeRules(null);
  }
}

export const useEditor = create<EditorState & EditorActions>()((set, get) => ({
  ...initial(),

  async openProject(repo, dir) {
    await get().closeProject();
    const seq = ++loadSeq;
    const bundle = await repo.load(dir);
    versionPlans.clear();
    for (const v of bundle.versions) versionPlans.set(v.id, v.plan);
    const m = bundle.meta.background;
    let bgImage: BgImage | null = null;
    let bgUrl: string | null = null;
    let bg: BgPlacement | null = null;
    if (m) {
      const blob = await repo.readFile(dir, m.file);
      if (blob) {
        bgUrl = URL.createObjectURL(blob);
        bgImage = { file: m.file, widthPx: m.widthPx, heightPx: m.heightPx, opacity: m.opacity, visible: m.visible, source: m.source ?? m.file, ...(m.vector ? { vector: m.vector } : {}) };
        bg = { cx: m.cx, cy: m.cy, cmPerPx: m.cmPerPx, rotation: m.rotation, calibrated: m.calibrated };
      }
    }
    const myFurniture = await repo.loadMyFurniture().catch(() => []);
    const base = bundle.versions.find((v) => v.id === bundle.draft.baseVersion);
    if (seq !== loadSeq) {
      if (bgUrl) URL.revokeObjectURL(bgUrl);
      return;
    }
    set({
      ...initial(),
      viewport: get().viewport,
      repo,
      dir,
      meta: bundle.meta,
      view: { ...initial().view, rot: normRot(bundle.meta.viewRotation ?? 0) },
      bgImage,
      bgUrl,
      doc: { plan: bundle.draft.plan, bg },
      versions: bundle.versions.map(info),
      baseVersion: base?.id ?? null,
      baseJson: planJson(base?.plan ?? emptyPlan()),
      myFurniture,
    });
    get().fitView();
  },

  async closeProject() {
    loadSeq++;
    if (pendingSave()) await flushSave();
    const url = get().bgUrl;
    if (url) URL.revokeObjectURL(url);
    versionPlans.clear();
    set({ ...initial(), viewport: get().viewport });
  },

  commit(fn) {
    const s = get();
    const next = fn(s.doc);
    if (next === s.doc) return;
    set({ doc: next, past: [...s.past, s.doc].slice(-HISTORY_LIMIT), future: [], selection: validSelection(s.selection, next.plan) });
  },

  commitPlan(fn) {
    get().commit((d) => {
      const p = fn(d.plan);
      return p === d.plan ? d : { ...d, plan: p };
    });
  },

  beginGesture() {
    set({ gestureBase: get().doc });
  },

  live(fn) {
    const s = get();
    set({ doc: fn(s.gestureBase ?? s.doc) });
  },

  livePlan(fn) {
    get().live((d) => ({ ...d, plan: fn(d.plan) }));
  },

  endGesture() {
    const s = get();
    if (!s.gestureBase) return;
    if (s.gestureBase !== s.doc) {
      set({ past: [...s.past, s.gestureBase].slice(-HISTORY_LIMIT), future: [], gestureBase: null, selection: validSelection(s.selection, s.doc.plan) });
    } else {
      set({ gestureBase: null });
    }
  },

  cancelGesture() {
    const s = get();
    if (s.gestureBase) set({ doc: s.gestureBase, gestureBase: null });
  },

  undo() {
    const s = get();
    if (s.gestureBase || !s.past.length) return;
    const prev = s.past[s.past.length - 1];
    set({ doc: prev, past: s.past.slice(0, -1), future: [s.doc, ...s.future], selection: validSelection(s.selection, prev.plan) });
  },

  redo() {
    const s = get();
    if (s.gestureBase || !s.future.length) return;
    const next = s.future[0];
    set({ doc: next, past: [...s.past, s.doc], future: s.future.slice(1), selection: validSelection(s.selection, next.plan) });
  },

  select(sel) {
    const selection = { ...emptySelection(), ...sel };
    const any =
      selection.walls.length + selection.openings.length + selection.nodes.length + selection.furniture.length + selection.fixtures.length + selection.structure.length > 0 || selection.room !== null;
    set(any ? { selection, panel: 'selection' } : { selection });
  },

  deleteSelection() {
    const { selection } = get();
    if (!selection.walls.length && !selection.openings.length && !selection.nodes.length && !selection.furniture.length && !selection.fixtures.length && !selection.structure.length) {
      // Con una estancia seleccionada, Suprimir le quita el nombre (los muros se quedan).
      const room = selection.room && roomAt(get().doc.plan, selection.room);
      // Supr quita el nombre y el uso; si tiene acabados, la etiqueta se queda para no perderlos.
      if (room?.tagId)
        get().commitPlan((p) => {
          const tag = p.rooms[room.tagId!];
          const q = removeRoomTags(p, room.extraTags);
          return tag?.finish ? upsertRoomTag(q, { id: tag.id, name: '', use: null })[0] : removeRoomTags(q, [room.tagId!]);
        });
      return;
    }
    // Lo bloqueado no se borra (ni los nudos y muros que se lo llevarían): se queda, seleccionado, y se avisa.
    const plan = get().doc.plan;
    const keep = kept(plan, selection);
    const n = selectionCount(keep);
    const total = selectionCount(selection);
    if (n) {
      get().flashNotice(
        n === total && n === 1
          ? keep.nodes.length
            ? 'Nudo de un muro bloqueado: no se borra (se llevaría el muro).'
            : 'Elemento bloqueado: quítale «Bloquear» en el panel (o pulsa Ctrl+Mayús+L) para borrarlo.'
          : n === 1
            ? 'Un elemento bloqueado se queda: desbloquéalo para borrarlo.'
            : `${n} elementos bloqueados se quedan: desbloquéalos para borrarlos.`,
      );
      if (n === total) return;
    }
    get().commitPlan((p) => deleteItems(p, selection));
    set({ selection: n ? { ...emptySelection(), ...keep } : emptySelection() });
  },

  setTool(tool) {
    // Las herramientas dibujan en el plano: si se elige una desde la vista 3D, se vuelve a 2D.
    // Las de muebles, instalaciones y estructura enseñan el catálogo.
    const catalog = tool === 'furniture' || tool === 'fixture' || tool === 'structure';
    set({
      tool,
      notice: tool === 'calibrate' ? CALIBRATE_NOTICE : null,
      calibration: null,
      mode: '2d',
      ...(catalog ? { panel: 'furniture' as Panel } : {}),
      ...(tool === 'furniture' ? {} : { placing: null }),
    });
    // Al dejar de colocar muebles, el panel pasa a la selección (el último mueble colocado).
    const s = get();
    if (tool === 'select' && s.panel === 'furniture' && s.selection.furniture.length) set({ panel: 'selection' });
  },

  startPlacing(template) {
    set({ tool: 'furniture', placing: template, panel: 'furniture', mode: '2d', notice: null, calibration: null });
  },

  setShowFurniture(on) {
    set({ showFurniture: on });
  },

  setShowChecks(on) {
    set({ showChecks: on });
  },

  setDialog(dialog) {
    set({ dialog });
  },

  setCheckRules(rules) {
    try {
      localStorage.setItem(RULES_KEY, JSON.stringify(rules));
    } catch {
      // Sin almacenamiento local: valen hasta cerrar.
    }
    set({ checkRules: rules });
  },

  duplicateSelection() {
    const s = get();
    const a = selectionActions(s.doc.plan, s.selection);
    if (!a) return;
    if (!a.duplicate.enabled) {
      s.flashNotice(`${a.duplicate.title}.`);
      return;
    }
    let copies: Partial<Selection> = {};
    s.commitPlan((p) => {
      const r = duplicateSelected(p, s.selection);
      if (!r) return p;
      copies = r[1];
      return r[0];
    });
    get().select(copies);
  },

  rotateSelection(step = 90) {
    const s = get();
    const a = selectionActions(s.doc.plan, s.selection);
    if (!a) return;
    if (!a.rotate.enabled) {
      s.flashNotice(a.rotate.title.endsWith('.') ? a.rotate.title : `${a.rotate.title}.`);
      return;
    }
    let lockedOut = false;
    s.commitPlan((p) => {
      const r = rotateSelected(p, s.selection, step);
      lockedOut = r.lockedOut;
      return r.plan;
    });
    if (lockedOut) s.flashNotice('Lo bloqueado no gira: quítale «Bloquear» (o pulsa Ctrl+Mayús+L) para girarlo.');
  },

  mirrorSelection() {
    const s = get();
    const a = selectionActions(s.doc.plan, s.selection);
    if (!a) return;
    if (!a.mirror.enabled) {
      s.flashNotice(a.mirror.title.endsWith('.') ? a.mirror.title : `${a.mirror.title}.`);
      return;
    }
    s.commitPlan((p) => mirrorSelected(p, s.selection));
  },

  groupSelection() {
    const s = get();
    const ids = s.selection.furniture;
    if (expandGroups(s.doc.plan, ids).length < 2) return;
    let gid: Id | null = null;
    s.commitPlan((p) => {
      const [np, g] = groupFurniture(p, ids);
      gid = g;
      return np;
    });
    if (gid) get().select({ furniture: groupMembers(get().doc.plan, gid) });
  },

  ungroupSelection() {
    const s = get();
    const gids = groupsIn(s.doc.plan, s.selection.furniture);
    if (!gids.length) return;
    // Siguen seleccionados, ya sueltos.
    s.commitPlan((p) => ungroupFurniture(p, gids));
  },

  lockSelection(locked) {
    const s = get();
    const l = lockableOf(s.doc.plan, s.selection);
    if (!lockCount(l)) return;
    const to = locked ?? !allLocked(s.doc.plan, l);
    s.commitPlan((p) => setLocked(p, l, to));
  },

  async addMyFurniture(template) {
    const s = get();
    if (!s.repo) return;
    const list = [...s.myFurniture, { ...template, id: newFurnitureId('mm') }];
    await s.repo.saveMyFurniture(list);
    set({ myFurniture: list });
  },

  async removeMyFurniture(id) {
    const s = get();
    if (!s.repo) return;
    const list = s.myFurniture.filter((m) => m.id !== id);
    await s.repo.saveMyFurniture(list);
    set({ myFurniture: list });
  },

  async detect(opts = {}) {
    const s = get();
    if (!s.repo || !s.dir || !s.bgImage || !s.doc.bg || s.detecting) return;
    const { repo, dir, bgImage } = s;
    const bg = s.doc.bg;
    const prev = s.detection;
    const params: DetectParams = { ...DEFAULT_DETECT, ...prev?.params, ...opts.params };
    const hasVector = !!bgImage.vector;
    set({ detecting: true });
    // Deja que se pinte el aviso de «Detectando…» antes de ponerse a calcular.
    await new Promise((r) => setTimeout(r, 30));
    try {
      const vector = async (): Promise<VectorData> => {
        const key = `${dir}/${bgImage.vector}`;
        if (vectorCache?.key !== key) {
          const blob = await repo.readFile(dir, bgImage.vector!);
          if (!blob) throw new Error('No se encuentran las líneas guardadas del plano.');
          vectorCache = { key, data: await loadVector(blob) };
        }
        return vectorCache.data;
      };
      const raster = async () => {
        const key = `${dir}/${bgImage.file}/${bg.cmPerPx}`;
        if (rasterCache?.key !== key) {
          const blob = await repo.readFile(dir, bgImage.file);
          if (!blob) throw new Error('No se encuentra la imagen del plano.');
          rasterCache = { key, ...(await loadGray(blob, bgImage.widthPx, bgImage.heightPx, bg.cmPerPx)) };
        }
        const r = detectRaster(rasterCache.gray, rasterCache.factor, bgImage.widthPx, bgImage.heightPx, bg, params);
        return { result: r.detection, threshold: r.threshold };
      };
      let source: DetectSource;
      let result: Detection;
      let threshold: number | null = null;
      if (opts.source ?? prev?.source) {
        source = hasVector ? (opts.source ?? prev!.source) : 'imagen';
        if (source === 'lineas') result = detectVector(await vector(), bg, params);
        else ({ result, threshold } = await raster());
      } else if (hasVector) {
        // Primera vez con líneas: de un DXF, siempre las líneas; de un PDF, las líneas si los muros son
        // rellenos y, si no, lo que encuentre más muros.
        const v = await vector();
        source = 'lineas';
        result = detectVector(v, bg, params);
        if (v.kind === 'pdf' && !filledWalls(vectorSegs(v, bg))) {
          const r = await raster();
          if (r.result.walls.length >= result.walls.length) ({ source, result, threshold } = { source: 'imagen', ...r });
        }
      } else {
        source = 'imagen';
        ({ result, threshold } = await raster());
      }
      set({
        detection: { result, excluded: [], source, hasVector, params, threshold },
        detecting: false,
        tool: 'detect',
        panel: 'background',
        mode: '2d',
        notice: null,
        calibration: null,
        placing: null,
        selection: emptySelection(),
      });
    } catch (e) {
      set({ detecting: false });
      throw e;
    }
  },

  toggleDetected(id) {
    const d = get().detection;
    if (!d) return;
    const excluded = d.excluded.includes(id) ? d.excluded.filter((x) => x !== id) : [...d.excluded, id];
    set({ detection: { ...d, excluded } });
  },

  applyDetected(replace) {
    const d = get().detection;
    if (!d) return;
    const excluded = new Set(d.excluded);
    get().commitPlan((p) => applyDetection(p, d.result, excluded, replace));
    set({ detection: null, tool: 'select', selection: emptySelection() });
  },

  cancelDetection() {
    set({ detection: null, tool: get().tool === 'detect' ? 'select' : get().tool });
  },

  setPanel(panel) {
    set({ panel });
  },

  setNotice(notice) {
    clearTimeout(noticeTimer);
    set({ notice });
  },

  flashNotice(notice, ms = 4500) {
    // Un aviso nuevo anula el plazo del anterior: si no, el de antes (con el mismo texto) lo quitaría antes de tiempo.
    clearTimeout(noticeTimer);
    set({ notice });
    noticeTimer = setTimeout(() => {
      if (get().notice === notice) set({ notice: null });
    }, ms);
  },

  setViewport(vp) {
    set({ viewport: vp });
    if (fitPending && vp.w > 0 && vp.h > 0) get().fitView();
  },

  setView(view) {
    set({ view: { ...view, zoom: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.zoom)) } });
  },

  zoomAt(screen, factor) {
    const { view, viewport } = get();
    const world = screenToWorld(screen, view, viewport);
    const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.zoom * factor));
    // El punto bajo el cursor no se mueve: el centro es ese punto menos lo que dista del centro de la pantalla.
    const off = screenToWorld(screen, { x: 0, y: 0, zoom, rot: view.rot }, viewport);
    set({ view: { ...view, zoom, x: world.x - off.x, y: world.y - off.y } });
  },

  fitView() {
    const { viewport, doc, bgImage } = get();
    if (viewport.w <= 0 || viewport.h <= 0) {
      fitPending = true;
      return;
    }
    fitPending = false;
    const pts: Vec[] = [];
    const b = planBounds(doc.plan);
    if (b) pts.push({ x: b.minX, y: b.minY }, { x: b.maxX, y: b.minY }, { x: b.maxX, y: b.maxY }, { x: b.minX, y: b.maxY });
    if (bgImage && doc.bg && bgImage.visible) pts.push(...bgCorners(bgImage, doc.bg));
    if (!pts.length) pts.push({ x: 0, y: 0 }, { x: 1200, y: 0 }, { x: 1200, y: 900 }, { x: 0, y: 900 });
    // Abajo quedan libres los controles de la vista, la escala y la ayuda.
    set({ view: fitPoints(pts, viewport, get().view.rot, 48, FIT_BOTTOM) });
  },

  rotateView(deg) {
    get().setViewRotation(get().view.rot + deg);
  },

  setViewRotation(deg) {
    const { view, meta } = get();
    // A centésimas de grado (sin restos como 53,129999…), entre 0 y 360.
    const r = Math.round(normRot(deg) * 100) / 100;
    const rot = r >= 360 ? 0 : r;
    if (rot === view.rot) return;
    // Gira alrededor del centro de la pantalla: el punto del centro (view.x, view.y) se queda.
    set({ view: { ...view, rot }, ...(meta ? { meta: { ...meta, viewRotation: rot } } : {}) });
  },

  async importBackground(file, pdfPage = 1, dxf) {
    const s = get();
    if (!s.repo || !s.dir) return;
    const img = await importPlanFile(file, pdfPage, dxf);
    clearDetectCaches();
    const name = `plano.${img.ext}`;
    await s.repo.writeFile(s.dir, name, img.blob);
    if (s.bgImage && s.bgImage.file !== name) await s.repo.removeFile(s.dir, s.bgImage.file).catch(() => undefined);
    let vector: string | undefined;
    if (img.vector) {
      vector = VECTOR_FILE;
      await s.repo.writeFile(s.dir, vector, new Blob([JSON.stringify(img.vector)], { type: 'application/json' }));
    } else if (s.bgImage?.vector) await s.repo.removeFile(s.dir, s.bgImage.vector).catch(() => undefined);
    if (s.bgUrl) URL.revokeObjectURL(s.bgUrl);
    const b = planBounds(s.doc.plan);
    const span = b ? Math.max(b.maxX - b.minX, b.maxY - b.minY) : 1200;
    // Un DXF trae la escala; una imagen o un PDF, no (hay que fijarla).
    const known = img.cmPerPx;
    const cmPerPx = known ?? span / Math.max(img.width, img.height);
    const bg: BgPlacement = {
      cx: b ? (b.minX + b.maxX) / 2 : (img.width * cmPerPx) / 2,
      cy: b ? (b.minY + b.maxY) / 2 : (img.height * cmPerPx) / 2,
      cmPerPx,
      rotation: 0,
      calibrated: !!known,
    };
    // El historial se vacía: los pasos anteriores se refieren a otra imagen.
    set({
      bgImage: { file: name, widthPx: img.width, heightPx: img.height, opacity: 0.6, visible: true, source: img.source, ...(vector ? { vector } : {}) },
      bgUrl: URL.createObjectURL(img.blob),
      doc: { ...s.doc, bg },
      past: [],
      future: [],
      tool: known ? 'select' : 'calibrate',
      panel: 'background',
      notice: known ? null : CALIBRATE_NOTICE,
      calibration: null,
      detection: null,
    });
    get().fitView();
  },

  async removeBackground() {
    const s = get();
    if (!s.repo || !s.dir || !s.bgImage) return;
    await s.repo.removeFile(s.dir, s.bgImage.file).catch(() => undefined);
    if (s.bgImage.vector) await s.repo.removeFile(s.dir, s.bgImage.vector).catch(() => undefined);
    if (s.bgUrl) URL.revokeObjectURL(s.bgUrl);
    clearDetectCaches();
    set({ bgImage: null, bgUrl: null, doc: { ...s.doc, bg: null }, past: [], future: [], tool: s.tool === 'calibrate' || s.tool === 'moveBg' || s.tool === 'detect' ? 'select' : s.tool, notice: null, detection: null });
  },

  setBgView(patch) {
    const img = get().bgImage;
    if (img) set({ bgImage: { ...img, ...patch } });
  },

  setBgPlacement(patch, live = false) {
    const apply = (d: Doc): Doc => (d.bg ? { ...d, bg: { ...d.bg, ...patch } } : d);
    if (live) {
      if (!get().gestureBase) get().beginGesture();
      get().live(apply);
    } else {
      get().commit(apply);
    }
  },

  requestCalibration(a, b) {
    set({ calibration: { a, b } });
  },

  calibrate(realCm, adjustDrawn) {
    const c = get().calibration;
    if (!c) return;
    const measured = dist(c.a, c.b);
    if (measured < 1e-6 || !(realCm > 0)) return;
    const k = realCm / measured;
    const a = c.a;
    get().commit((d) => ({
      plan: adjustDrawn ? scalePlan(d.plan, a, k) : d.plan,
      bg: d.bg ? { ...d.bg, cx: a.x + (d.bg.cx - a.x) * k, cy: a.y + (d.bg.cy - a.y) * k, cmPerPx: d.bg.cmPerPx * k, calibrated: true } : null,
    }));
    set({ calibration: null, tool: 'select', notice: null });
    get().fitView();
  },

  cancelCalibration() {
    set({ calibration: null });
  },

  async saveVersion(name, note, replace) {
    const s = get();
    if (!s.repo || !s.dir) return;
    if (replace) {
      const old = s.versions.find((v) => v.id === replace);
      if (!old) throw new Error('No se encuentra la versión.');
      const v: Version = { ...old, format: FORMAT, name: name.trim() || old.name, note: note.trim(), edited: new Date().toISOString(), plan: s.doc.plan };
      await s.repo.saveVersion(s.dir, v);
      versionPlans.set(v.id, v.plan);
      const now = get();
      set({
        versions: now.versions.map((x) => (x.id === v.id ? info(v) : x)),
        baseVersion: v.id,
        baseJson: planJson(v.plan),
        // Las obras que se miran respecto a esa versión, con su plano nuevo.
        ...(now.obrasRef === v.id ? { obrasPlan: v.plan } : {}),
      });
      return;
    }
    const number = s.versions.reduce((m, v) => Math.max(m, v.number), 0) + 1;
    const v: Version = {
      format: FORMAT,
      id: newId('v'),
      number,
      name: name.trim() || (number === 1 ? 'Estado actual' : `Versión ${number}`),
      note: note.trim(),
      date: new Date().toISOString(),
      parent: s.baseVersion,
      plan: s.doc.plan,
    };
    await s.repo.saveVersion(s.dir, v);
    versionPlans.set(v.id, v.plan);
    set({ versions: [...get().versions, info(v)], baseVersion: v.id, baseJson: planJson(v.plan) });
  },

  async openVersion(id) {
    const s = get();
    if (!s.repo || !s.dir) return;
    if (!versionPlans.has(id)) for (const v of await s.repo.listVersions(s.dir)) versionPlans.set(v.id, v.plan);
    const plan = versionPlans.get(id);
    if (!plan) throw new Error('No se encuentra la versión.');
    get().commit((d) => ({ ...d, plan }));
    set({ baseVersion: id, baseJson: planJson(plan), selection: emptySelection() });
  },

  async renameVersion(id, name, note) {
    const s = get();
    if (!s.repo || !s.dir) return;
    const old = s.versions.find((v) => v.id === id);
    if (!old) throw new Error('No se encuentra la versión.');
    if (!versionPlans.has(id)) for (const v of await s.repo.listVersions(s.dir)) versionPlans.set(v.id, v.plan);
    const plan = versionPlans.get(id);
    if (!plan) throw new Error('No se encuentra la versión.');
    const v: Version = { ...old, format: FORMAT, name: name.trim() || old.name, note: note.trim(), plan };
    await s.repo.saveVersion(s.dir, v);
    set({ versions: get().versions.map((x) => (x.id === id ? info(v) : x)) });
  },

  async deleteVersion(id) {
    const s = get();
    if (!s.repo || !s.dir) return;
    const gone = s.versions.find((v) => v.id === id);
    if (!gone) return;
    if (!versionPlans.size || s.versions.some((v) => !versionPlans.has(v.id))) for (const v of await s.repo.listVersions(s.dir)) versionPlans.set(v.id, v.plan);
    await s.repo.removeVersion(s.dir, gone.number);
    // Las que partían de ella pasan a partir de la suya.
    const children = s.versions.filter((v) => v.parent === id);
    for (const c of children) {
      const plan = versionPlans.get(c.id);
      if (plan) await s.repo.saveVersion(s.dir, { ...c, parent: gone.parent, plan });
    }
    versionPlans.delete(id);
    const now = get();
    const versions = now.versions.filter((v) => v.id !== id).map((v) => (v.parent === id ? { ...v, parent: gone.parent } : v));
    set({
      versions,
      // El borrador que partía de ella ya no parte de ninguna: lo que tiene no está en ninguna versión.
      ...(now.baseVersion === id ? { baseVersion: null, baseJson: planJson(emptyPlan()) } : {}),
      ...(now.v3d.source === id ? { v3d: { ...now.v3d, source: 'draft' } } : {}),
    });
    // Si era la de referencia, pasa a serlo la primera que quede; las obras se ven respecto a ella o se dejan de ver.
    const m = get().meta;
    if (m?.refVersion === id) {
      const { refVersion: _gone, ...rest } = m;
      set({ meta: rest });
    }
    if (now.obrasRef === id) await get().setObras(refVersion(get())?.id ?? null);
  },

  updateMeta(patch) {
    const m = get().meta;
    if (m) set({ meta: { ...m, ...patch } });
  },

  setMode(mode) {
    set({ mode, ...(mode === '3d' ? { calibration: null, notice: null } : {}) });
  },

  setV3d(patch) {
    set({ v3d: { ...get().v3d, ...patch } });
  },

  request3d(kind) {
    // Un número que no se repite ni al cambiar de proyecto: la vista 3D atiende cada petición una vez.
    set({ v3dRequest: { kind, seq: ++requestSeq } });
  },

  setShowDims(on) {
    set({ showDims: on });
  },

  setShowRooms(on) {
    set({ showRooms: on });
  },

  async setRefVersion(id) {
    const s = get();
    if (!s.meta || !s.versions.some((v) => v.id === id)) return;
    set({ meta: { ...s.meta, refVersion: id } });
    if (s.obrasRef && s.obrasRef !== id) await get().setObras(id);
  },

  async setObras(ref) {
    const s = get();
    if (!ref) {
      set({ obrasRef: null, obrasPlan: null });
      return;
    }
    if (!versionPlans.has(ref) && s.repo && s.dir) for (const v of await s.repo.listVersions(s.dir)) versionPlans.set(v.id, v.plan);
    const plan = versionPlans.get(ref);
    if (plan && get().dir === s.dir) set({ obrasRef: ref, obrasPlan: plan });
  },
}));

/** Plazo del último aviso pasajero (flashNotice). */
let noticeTimer: ReturnType<typeof setTimeout> | undefined;

// ---------------------------------------------------------------------------
// Guardado automático del borrador y de los datos del proyecto

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let saveChain: Promise<void> = Promise.resolve();

export const pendingSave = (): boolean => saveTimer !== undefined;
registerSave({ pending: () => pendingSave(), flush: () => flushSave() });

export function flushSave(): Promise<void> {
  if (saveTimer !== undefined) clearTimeout(saveTimer);
  saveTimer = undefined;
  const s = useEditor.getState();
  if (!s.repo || !s.dir || !s.meta) return saveChain;
  const { repo, dir } = s;
  const now = new Date().toISOString();
  const draft: Draft = { format: FORMAT, plan: s.doc.plan, baseVersion: s.baseVersion, modified: now };
  const meta: ProjectMeta = { ...s.meta, modified: now, background: s.bgImage && s.doc.bg ? { ...s.bgImage, ...s.doc.bg } : null };
  useEditor.setState({ saveState: 'saving' });
  saveChain = saveChain.then(async () => {
    try {
      await repo.saveDraft(dir, draft);
      await repo.saveMeta(dir, meta);
      if (useEditor.getState().dir === dir && saveTimer === undefined) useEditor.setState({ saveState: 'saved', saveError: null });
    } catch (e) {
      useEditor.setState({ saveState: 'error', saveError: message(e) });
    }
  });
  return saveChain;
}

useEditor.subscribe((s, prev) => {
  if (!s.repo || !s.dir || s.dir !== prev.dir) return;
  const changed =
    s.doc.plan !== prev.doc.plan || s.doc.bg !== prev.doc.bg || s.baseVersion !== prev.baseVersion || s.bgImage !== prev.bgImage || s.meta !== prev.meta;
  if (!changed) return;
  if (saveTimer !== undefined) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void flushSave(), SAVE_DELAY);
  if (s.saveState !== 'pending') useEditor.setState({ saveState: 'pending' });
});

/** ¿Hay cambios respecto a la versión de la que parte el borrador? */
/** Texto de cada plano, para comparar con la versión de partida sin convertirlo varias veces. */
const jsonOf = new WeakMap<Plan, string>();

export function isDirty(s: Pick<EditorState, 'doc' | 'baseJson'>): boolean {
  let json = jsonOf.get(s.doc.plan);
  if (json === undefined) jsonOf.set(s.doc.plan, (json = planJson(s.doc.plan)));
  return json !== s.baseJson;
}

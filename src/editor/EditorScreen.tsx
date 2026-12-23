// Pantalla del editor de un proyecto.

import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import './testHooks';
import type { OpeningKind, WallKind, StructureKind, DownpipeUse } from '../model/types';
import { DOWNPIPE_USES, STRUCTURES, type StructureDraft } from '../model/structure';
import { DOOR_KINDS, OPENING_DEFAULTS, WALL_DEFAULTS, WINDOW_KINDS } from '../model/types';
import { refVersion, useEditor, type Panel, type Tool, type ViewMode } from '../state/editor';
import type { Repository } from '../storage/repository';
import { IconBack, IconColumn, IconDoor, IconHand, IconMeasure, IconMore, IconPlug, IconRedo, IconSelect, IconSofa, IconUndo, IconWall, IconWindow } from '../ui/icons';
import { FIXTURES } from '../model/fixtures';
import { BudgetDialog } from './BudgetDialog';
import { exportItems, ExportMenu } from './ExportMenu';
import { Menu } from '../ui/Menu';
import { ShortcutsDialog } from './ShortcutsDialog';

const ExportDialog = lazy(() => import('./ExportDialog'));
import { NumberField } from '../ui/NumberField';
import { SyncBadge, syncNow } from '../ui/SyncBadge';
import { nextTheme, ThemeToggle, useThemeLabel } from '../ui/theme';
import { BackgroundPanel } from './BackgroundPanel';
import { CalibrateDialog } from './CalibrateDialog';
import { CatalogPanel } from './CatalogPanel';
import { FinishesPanel } from './FinishesPanel';
import { isTyping } from '../ui/keys';
import { lockableOf, lockCount } from '../model/locks';
import { selectionCount } from '../model/plan';
import { Canvas } from './Canvas';
import { PropertiesPanel } from './PropertiesPanel';
import { SurfacesPanel } from './SurfacesPanel';
import { SaveVersionDialog, VersionsPanel, useDirty } from './VersionsPanel';

// Three.js solo se descarga al abrir la vista 3D.
const View3D = lazy(() => import('../three/View3D'));

const TOOLS: { tool: Tool; label: string; key: string; icon: ReactNode }[] = [
  { tool: 'select', label: 'Seleccionar', key: 'V', icon: <IconSelect /> },
  { tool: 'wall', label: 'Muro', key: 'T', icon: <IconWall /> },
  { tool: 'door', label: 'Puerta', key: 'P', icon: <IconDoor /> },
  { tool: 'window', label: 'Ventana', key: 'N', icon: <IconWindow /> },
  { tool: 'furniture', label: 'Mueble', key: 'M', icon: <IconSofa /> },
  { tool: 'fixture', label: 'Instalación', key: 'I', icon: <IconPlug /> },
  { tool: 'structure', label: 'Estructura', key: 'S', icon: <IconColumn /> },
  { tool: 'measure', label: 'Medir', key: 'R', icon: <IconMeasure /> },
  { tool: 'pan', label: 'Mano', key: 'H', icon: <IconHand /> },
];

const KEY_TOOL: Record<string, Tool> = { v: 'select', t: 'wall', p: 'door', n: 'window', m: 'furniture', i: 'fixture', s: 'structure', r: 'measure', h: 'pan' };

/** Texto de por qué no se pueden ver las obras todavía. */
const NO_VERSIONS_NOTICE = 'Guarda una versión para ver las obras: se comparan con ella derribos y muros nuevos.';

/** Enciende la vista de obras respecto a la versión de referencia, o la apaga. Sin versiones, dice por qué no se puede. */
function toggleObras() {
  const s = useEditor.getState();
  const ref = refVersion(s);
  if (s.obrasRef) void s.setObras(null);
  else if (ref) void s.setObras(ref.id);
  else s.flashNotice(NO_VERSIONS_NOTICE);
}

export function EditorScreen({ repo, dir, onBack }: { repo: Repository; dir: string; onBack: () => void }) {
  const meta = useEditor((s) => s.meta);
  const loadedDir = useEditor((s) => s.dir);
  const calibrating = useEditor((s) => !!s.calibration);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    setError(null);
    void (async () => {
      // Con GitHub: antes, lo último de otro dispositivo (sin esperar mucho si no hay conexión). Mientras
      // está abierto, lo que llegue para este proyecto espera a que se cierre.
      await repo.fs.refresh?.(4000);
      if (!alive) return;
      repo.fs.setActive?.(dir);
      await useEditor.getState().openProject(repo, dir);
    })().catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
      void useEditor
        .getState()
        .closeProject()
        .finally(() => repo.fs.setActive?.(null));
    };
  }, [repo, dir]);

  // Atajos generales.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const s = useEditor.getState();
      const k = e.key.toLowerCase();
      const t = e.target as HTMLElement | null;
      if (t && isTyping(t)) {
        // Guardar y duplicar valen también desde un campo: al salir de él se aplica lo escrito.
        if (!(e.ctrlKey || e.metaKey) || !(k === 's' || (k === 'd' && selectionCount(s.selection)))) return;
        t.blur();
      }
      if (e.ctrlKey || e.metaKey) {
        if (k === 'z' && !e.shiftKey) s.undo();
        else if (k === 'y' || (k === 'z' && e.shiftKey)) s.redo();
        else if (k === 's') setSaving(true);
        else if (k === 'p') s.setDialog('export');
        else if (k === 'd' && selectionCount(s.selection)) s.duplicateSelection();
        else if (k === 'g' && s.selection.furniture.length) {
          if (e.shiftKey) s.ungroupSelection();
          else s.groupSelection();
        } else if (k === 'l' && e.shiftKey && lockCount(lockableOf(s.doc.plan, s.selection))) s.lockSelection();
        else return;
        e.preventDefault();
        return;
      }
      if (e.altKey) return;
      if (KEY_TOOL[k]) {
        // En 3D, una letra no cambia de vista por sorpresa (S, de estructura, o M al mirar): lo dice.
        if (s.mode === '3d') s.flashNotice(`«${TOOLS.find((t) => t.tool === KEY_TOOL[k])!.label}» dibuja en el plano: pulsa 2, o su botón de la izquierda, para volver a 2D.`);
        else s.setTool(KEY_TOOL[k]);
      } else if (k === 'c') s.setShowDims(!s.showDims);
      else if (k === 'e') s.setShowRooms(!s.showRooms);
      else if (k === 'o') toggleObras();
      else if (k === 'a' && s.mode === '2d') s.setShowChecks(!s.showChecks);
      else if ((e.key === '<' || e.key === '>') && s.mode === '2d') s.rotateView(e.key === '<' ? -90 : 90);
      else if (k === 'f') {
        if (s.mode === '3d') s.request3d('general');
        else s.fitView();
      } else if (k === '2' || k === '3') s.setMode(k === '2' ? '2d' : '3d');
      else if (e.key === '?') s.setDialog('shortcuts');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (error) {
    return (
      <div className="screen-message">
        <p className="error">{error}</p>
        <button type="button" className="btn" onClick={onBack}>
          Volver a los proyectos
        </button>
      </div>
    );
  }
  if (!meta || loadedDir !== dir) return <div className="screen-message muted">Abriendo el proyecto…</div>;

  return (
    <div className="editor">
      <Header repo={repo} onBack={onBack} onSave={() => setSaving(true)} />
      <div className="editor-body">
        <Toolbar />
        <main className="editor-main">
          <OptionsBar />
          <Stage />
        </main>
        <SidePanel onSave={() => setSaving(true)} />
      </div>
      <Dialogs />
      {saving && <SaveVersionDialog onClose={() => setSaving(false)} />}
      {calibrating && <CalibrateDialog />}
    </div>
  );
}

function Stage() {
  const mode = useEditor((s) => s.mode);
  if (mode === '2d') return <Canvas />;
  return (
    <Suspense fallback={<div className="v3d v3d-failed muted">Cargando la vista 3D…</div>}>
      <View3D />
    </Suspense>
  );
}

function Header({ repo, onBack, onSave }: { repo: Repository; onBack: () => void; onSave: () => void }) {
  const meta = useEditor((s) => s.meta)!;
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const saveState = useEditor((s) => s.saveState);
  const saveError = useEditor((s) => s.saveError);
  const dirty = useDirty();
  const status = saveState === 'error' ? `Error al guardar: ${saveError}` : saveState === 'saved' ? 'Borrador guardado' : 'Guardando…';
  return (
    <header className="editor-head">
      <button type="button" className="btn btn-ghost head-back" onClick={onBack} aria-label="Proyectos" title="Volver a los proyectos">
        <IconBack /> <span className="head-back-label">Proyectos</span>
      </button>
      <div className="editor-title">
        <span className="eyebrow">Proyecto</span>
        <h1>{meta.name}</h1>
        {meta.address && <span className="muted small">{meta.address}</span>}
      </div>
      <div className="head-actions">
        <ModeSwitch />
        <button type="button" className="icon-btn" title="Deshacer (Ctrl+Z)" aria-label="Deshacer" disabled={!canUndo} onClick={() => useEditor.getState().undo()}>
          <IconUndo />
        </button>
        <button type="button" className="icon-btn" title="Rehacer (Ctrl+Y)" aria-label="Rehacer" disabled={!canRedo} onClick={() => useEditor.getState().redo()}>
          <IconRedo />
        </button>
        <span className={`save-state ${saveState === 'error' ? 'error' : ''}`} role="status">
          {status}
        </span>
        <SyncBadge fs={repo.fs} className="head-sync" inEditor />
        <ExportMenu />
        <button type="button" className={`btn head-save ${dirty ? 'btn-primary' : ''}`} onClick={onSave} title="Ctrl+S">
          Guardar versión
        </button>
        <button type="button" className="icon-btn shortcuts-btn" title="Atajos de teclado (?)" aria-label="Atajos de teclado" onClick={() => useEditor.getState().setDialog('shortcuts')}>
          ?
        </button>
        <ThemeToggle className="head-theme" />
        <HeadMenu repo={repo} onSave={onSave} dirty={dirty} />
      </div>
    </header>
  );
}

/**
 * Menú ⋮ de las pantallas estrechas (tableta en vertical y móvil): lo que no cabe en la cabecera.
 * Guardar versión, exportar, atajos y tema. En pantallas anchas no se ve.
 */
function HeadMenu({ repo, onSave, dirty }: { repo: Repository; onSave: () => void; dirty: boolean }) {
  const theme = useThemeLabel();
  const items = [
    { label: dirty ? 'Guardar versión (hay cambios)' : 'Guardar versión', hint: 'Ctrl+S', onSelect: onSave },
    ...(repo.fs.kind === 'github' ? [{ label: 'Sincronizar ahora con GitHub', onSelect: () => syncNow(repo.fs) }] : []),
    ...exportItems().map((it, i) => ({ ...it, label: <>Exportar: {it.label}</>, separated: i === 0 })),
    { label: 'Atajos de teclado', hint: '?', separated: true, onSelect: () => useEditor.getState().setDialog('shortcuts') },
    { label: `${theme} (cambiar)`, onSelect: nextTheme },
  ];
  return <Menu label={<IconMore />} ariaLabel="Más opciones" title="Guardar versión, exportar, atajos y tema" items={items} className={`head-more${dirty ? ' is-dirty' : ''}`} />;
}

/** Diálogos de la pantalla: presupuesto, plano a escala y atajos. */
function Dialogs() {
  const dialog = useEditor((s) => s.dialog);
  const close = () => useEditor.getState().setDialog(null);
  return (
    <>
      {dialog === 'budget' && <BudgetDialog onClose={close} />}
      {dialog === 'export' && (
        <Suspense fallback={null}>
          <ExportDialog onClose={close} />
        </Suspense>
      )}
      {dialog === 'shortcuts' && <ShortcutsDialog onClose={close} />}
    </>
  );
}

/** Solo las herramientas de dibujo. Desde 3D, elegir una vuelve al plano (lo dice su título). */
function Toolbar() {
  const tool = useEditor((s) => s.tool);
  const is3d = useEditor((s) => s.mode === '3d');
  return (
    <nav className="toolbar" aria-label="Herramientas">
      {TOOLS.map((t) => (
        <button
          key={t.tool}
          type="button"
          className={`tool ${tool === t.tool && !is3d ? 'is-on' : ''}`}
          aria-pressed={tool === t.tool && !is3d}
          title={is3d ? `${t.label} (${t.key}) · vuelve a 2D` : `${t.label} (${t.key})`}
          onClick={() => useEditor.getState().setTool(t.tool)}
        >
          {t.icon}
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  );
}

function Seg<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string; title?: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" title={o.title} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Medidas del elemento de estructura elegido en el Catálogo. */
function StructureOptions({ kind, draft, onDraft }: { kind: StructureKind; draft: StructureDraft; onDraft: (d: Partial<StructureDraft>) => void }) {
  return (
    <>
      <span className="options-kind" title="Se elige en el Catálogo">
        {STRUCTURES[kind].label}
      </span>
      {(kind === 'pilar' || kind === 'patinillo') && (
        <>
          <NumberField label="Ancho" unit="cm" min={5} max={300} value={draft.width} onCommit={(v) => onDraft({ width: v })} />
          <NumberField label="Fondo" unit="cm" min={5} max={300} value={draft.depth} onCommit={(v) => onDraft({ depth: v })} />
        </>
      )}
      {kind === 'pilar-redondo' && <NumberField label="Diámetro" unit="cm" min={5} max={200} value={draft.width} onCommit={(v) => onDraft({ width: v })} />}
      {kind === 'viga' && (
        <>
          <NumberField label="Ancho" unit="cm" min={5} max={200} value={draft.depth} onCommit={(v) => onDraft({ depth: v })} />
          <NumberField label="Canto" unit="cm" min={1} max={200} value={draft.drop} onCommit={(v) => onDraft({ drop: v })} />
        </>
      )}
      {kind === 'bajante' && (
        <>
          <label className="field-inline">
            <span>Uso</span>
            <select aria-label="Uso de la bajante" value={draft.use} onChange={(e) => onDraft({ use: e.target.value as DownpipeUse })}>
              {(Object.keys(DOWNPIPE_USES) as DownpipeUse[]).map((u) => (
                <option key={u} value={u}>
                  {DOWNPIPE_USES[u].label}
                </option>
              ))}
            </select>
          </label>
          <NumberField label="Ø" unit="cm" min={3} max={50} value={draft.width} onCommit={(v) => onDraft({ width: v })} />
          <label className="check">
            <input type="checkbox" checked={draft.boxed} onChange={(e) => onDraft({ boxed: e.target.checked })} />
            <span>Forrada</span>
          </label>
          {draft.boxed && <NumberField label="Caja" unit="cm" min={draft.width} max={100} value={draft.box} onCommit={(v) => onDraft({ box: v })} />}
        </>
      )}
    </>
  );
}

function OptionsBar() {
  const tool = useEditor((s) => s.tool);
  const wallKind = useEditor((s) => s.wallKind);
  const wallThickness = useEditor((s) => s.wallThickness);
  const doorKind = useEditor((s) => s.doorKind);
  const windowKind = useEditor((s) => s.windowKind);
  const openingWidth = useEditor((s) => s.openingWidth);
  const fixtureKind = useEditor((s) => s.fixtureKind);
  const fixtureHeight = useEditor((s) => s.fixtureHeight);
  const structureKind = useEditor((s) => s.structureKind);
  const structureDrafts = useEditor((s) => s.structureDrafts);
  const showDims = useEditor((s) => s.showDims);
  const showRooms = useEditor((s) => s.showRooms);
  const showFurniture = useEditor((s) => s.showFurniture);
  const showChecks = useEditor((s) => s.showChecks);
  const obrasOn = useEditor((s) => !!s.obrasRef);
  const hasVersions = useEditor((s) => s.versions.length > 0);
  const mode = useEditor((s) => s.mode);
  const set = useEditor.setState;
  const opKind = tool === 'door' ? doorKind : windowKind;

  if (mode === '3d') return <Options3D />;

  return (
    <div className="options-bar">
      <div className="options-left">
        {tool === 'wall' && (
          <>
            <Seg<WallKind>
              label="Tipo de muro"
              value={wallKind}
              onChange={(k) => set({ wallKind: k })}
              options={(Object.keys(WALL_DEFAULTS) as WallKind[]).map((k) => ({ value: k, label: WALL_DEFAULTS[k].label }))}
            />
            {wallKind === 'separacion' ? (
              <span className="muted small">Divide estancias sin muro.</span>
            ) : (
              <NumberField label="Grosor" unit="cm" min={1} max={200} value={wallThickness[wallKind]} onCommit={(v) => set({ wallThickness: { ...wallThickness, [wallKind]: v } })} />
            )}
          </>
        )}
        {(tool === 'door' || tool === 'window') && (
          <>
            {/* Un desplegable, como en Propiedades: los mismos nombres y siempre en una línea. */}
            <label className="field-inline">
              <span>Tipo</span>
              <select
                aria-label={tool === 'door' ? 'Tipo de puerta' : 'Tipo de ventana'}
                value={opKind}
                onChange={(e) => {
                  const k = e.target.value as OpeningKind;
                  set(tool === 'door' ? { doorKind: k } : { windowKind: k });
                }}
              >
                {(tool === 'door' ? DOOR_KINDS : WINDOW_KINDS).map((k) => (
                  <option key={k} value={k}>
                    {OPENING_DEFAULTS[k].label}
                  </option>
                ))}
              </select>
            </label>
            <NumberField label="Ancho" unit="cm" min={10} max={2000} value={openingWidth[opKind]} onCommit={(v) => set({ openingWidth: { ...openingWidth, [opKind]: v } })} />
          </>
        )}
        {tool === 'fixture' && (
          <>
            <span className="options-kind" title="Se elige en el Catálogo">
              {FIXTURES[fixtureKind].label}
            </span>
            {FIXTURES[fixtureKind].mount !== 'suelo' && (
              <NumberField
                label="Altura"
                unit="cm"
                min={0}
                max={400}
                value={fixtureHeight[fixtureKind] ?? FIXTURES[fixtureKind].height}
                onCommit={(v) => set({ fixtureHeight: { ...fixtureHeight, [fixtureKind]: v } })}
              />
            )}
          </>
        )}
        {tool === 'structure' && (
          <StructureOptions
            kind={structureKind}
            draft={structureDrafts[structureKind]}
            onDraft={(d) => set({ structureDrafts: { ...structureDrafts, [structureKind]: { ...structureDrafts[structureKind], ...d } } })}
          />
        )}
        {/* Cómo se usa cada herramienta va abajo, al pie del plano; el mueble que se coloca, en su panel. */}
        {(tool === 'calibrate' || tool === 'moveBg') && <span className="muted small">{tool === 'calibrate' ? 'Fijando la escala del plano de fondo' : 'Moviendo el plano de fondo'}</span>}
      </div>
      <div className="options-right">
        <label className="check" title="Cotas (C)">
          <input type="checkbox" checked={showDims} onChange={(e) => useEditor.getState().setShowDims(e.target.checked)} />
          Cotas
        </label>
        <label className="check" title="Estancias (E)">
          <input type="checkbox" checked={showRooms} onChange={(e) => useEditor.getState().setShowRooms(e.target.checked)} />
          Estancias
        </label>
        <label className="check">
          <input type="checkbox" checked={showFurniture} onChange={(e) => useEditor.getState().setShowFurniture(e.target.checked)} />
          Muebles
        </label>
        <label className="check" title={hasVersions ? 'Derribos y muros nuevos respecto a la versión de referencia (O)' : NO_VERSIONS_NOTICE}>
          <input type="checkbox" checked={obrasOn} onChange={toggleObras} />
          Obras
        </label>
        <label className="check" title="Avisos orientativos: puertas, pasillos, superficies, luz, muebles y estructura (A)">
          <input type="checkbox" checked={showChecks} onChange={(e) => useEditor.getState().setShowChecks(e.target.checked)} />
          Avisos
        </label>
      </div>
    </div>
  );
}

function ModeSwitch() {
  const mode = useEditor((s) => s.mode);
  return (
    <div className="seg mode-switch" role="group" aria-label="Vista">
      {(['2d', '3d'] as ViewMode[]).map((m) => (
        <button key={m} type="button" aria-pressed={mode === m} title={`Vista ${m.toUpperCase()} (${m[0]})`} onClick={() => useEditor.getState().setMode(m)}>
          {m.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

function Options3D() {
  const v3d = useEditor((s) => s.v3d);
  const versions = useEditor((s) => s.versions);
  const obrasOn = useEditor((s) => !!s.obrasRef);
  const showFurniture = useEditor((s) => s.showFurniture);
  const st = useEditor.getState();
  return (
    <div className="options-bar">
      <div className="options-left">
        <label className="field-inline">
          <span>Ver</span>
          <select className="v3d-source" aria-label="Ver" value={v3d.source} onChange={(e) => st.setV3d({ source: e.target.value })}>
            <option value="draft">Borrador</option>
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                v{v.number} · {v.name}
              </option>
            ))}
          </select>
        </label>
        <div className="seg" role="group" aria-label="Cámara">
          <button type="button" onClick={() => st.request3d('general')} title="Vista general (F)">
            General
          </button>
          <button type="button" onClick={() => st.request3d('cenital')} title="Desde arriba">
            Cenital
          </button>
          <button
            type="button"
            onClick={() => st.request3d('tour')}
            aria-label="Visita virtual"
            title="Visita virtual: recorre la vivienda desde la puerta de entrada, con una vista dentro de cada estancia; se puede grabar como vídeo"
          >
            Visita
          </button>
          <button
            type="button"
            onClick={() => st.request3d('walk')}
            aria-label="Paseo libre"
            title="Paseo libre en primera persona: anda con W A S D o las flechas (con Ctrl, ← → van de lado y ↑ ↓ miran arriba o abajo; o con el mando en una pantalla táctil) y mira arrastrando. Empieza en la estancia seleccionada o, si no hay, al entrar"
          >
            Paseo
          </button>
        </div>
      </div>
      <div className="options-right">
        <label className="check" title="Corta los muros a 120 cm para ver el interior">
          <input type="checkbox" checked={v3d.cut} onChange={(e) => st.setV3d({ cut: e.target.checked })} />
          Muros bajos
        </label>
        <label className="check" title="Suelos y paredes con los acabados de cada estancia">
          <input type="checkbox" checked={v3d.finishes} onChange={(e) => st.setV3d({ finishes: e.target.checked })} />
          Acabados
        </label>
        <label className="check">
          <input type="checkbox" checked={showFurniture} onChange={(e) => st.setShowFurniture(e.target.checked)} />
          Muebles
        </label>
        <label className="check">
          <input type="checkbox" checked={v3d.labels} onChange={(e) => st.setV3d({ labels: e.target.checked })} />
          Nombres
        </label>
        <label className="check" title={versions.length ? 'Derribos y muros nuevos respecto a la versión de referencia (O)' : NO_VERSIONS_NOTICE}>
          <input type="checkbox" checked={obrasOn} onChange={toggleObras} />
          Obras
        </label>
      </div>
    </div>
  );
}

const PANELS: { id: Panel; label: string }[] = [
  { id: 'selection', label: 'Propiedades' },
  { id: 'furniture', label: 'Catálogo' },
  { id: 'finishes', label: 'Acabados' },
  { id: 'surfaces', label: 'Medidas' },
  { id: 'versions', label: 'Versiones' },
  { id: 'background', label: 'Plano de fondo' },
];

/**
 * Altura del panel cuando va abajo, como una hoja (tableta en vertical y móvil): solo las pestañas,
 * media pantalla o casi entera. Se recuerda en el navegador.
 */
type Sheet = 'peek' | 'half' | 'full';
const SHEET_KEY = 'reformas.panel';
const SHEET_NEXT: Record<Sheet, Sheet> = { peek: 'half', half: 'full', full: 'peek' };
const SHEET_LABEL: Record<Sheet, string> = { peek: 'Abrir el panel', half: 'Agrandar el panel', full: 'Recoger el panel' };
const storedSheet = (): Sheet => {
  const v = localStorage.getItem(SHEET_KEY);
  return v === 'peek' || v === 'full' ? v : 'half';
};

/** El tirador de la hoja: un toque cambia de altura; arrastrarlo la cambia a mano y se queda en la más cercana. */
function useSheet() {
  const [sheet, setSheetState] = useState<Sheet>(storedSheet);
  const [dragH, setDragH] = useState<number | null>(null);
  const ref = useRef<HTMLElement>(null);
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);
  const setSheet = (s: Sheet) => {
    setSheetState(s);
    localStorage.setItem(SHEET_KEY, s);
  };
  const handle = {
    onPointerDown: (e: React.PointerEvent) => {
      const el = ref.current;
      if (!el) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      drag.current = { y: e.clientY, h: el.offsetHeight, moved: false };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current;
      const box = ref.current?.parentElement;
      if (!d || !box) return;
      const dy = d.y - e.clientY;
      if (!d.moved && Math.abs(dy) < 6) return;
      d.moved = true;
      setDragH(Math.max(60, Math.min(box.clientHeight - 60, d.h + dy)));
    },
    onPointerUp: () => {
      const d = drag.current;
      const box = ref.current?.parentElement;
      drag.current = null;
      if (!d?.moved || !box || !ref.current) return;
      skipClick.current = true;
      const frac = ref.current.offsetHeight / box.clientHeight;
      setSheet(frac < 0.28 ? 'peek' : frac < 0.68 ? 'half' : 'full');
      setDragH(null);
    },
    onClick: () => {
      if (skipClick.current) {
        skipClick.current = false;
        return;
      }
      setSheet(SHEET_NEXT[sheet]);
    },
  };
  return { sheet, setSheet, dragH, ref, handle };
}

function SidePanel({ onSave }: { onSave: () => void }) {
  const panel = useEditor((s) => s.panel);
  const versions = useEditor((s) => s.versions.length);
  // Plano de fondo, solo si hay uno o se está importando (para importarlo: el proyecto vacío o Propiedades).
  const hasBg = useEditor((s) => !!s.bgImage || s.panel === 'background');
  const { sheet, setSheet, dragH, ref, handle } = useSheet();
  return (
    <aside ref={ref} className={`side sheet-${sheet}${dragH !== null ? ' is-dragging' : ''}`} style={dragH !== null ? { height: dragH } : undefined}>
      <button type="button" className="sheet-handle" aria-label={SHEET_LABEL[sheet]} title={SHEET_LABEL[sheet]} aria-expanded={sheet !== 'peek'} {...handle}>
        <span aria-hidden="true" />
      </button>
      <div className="tabs" role="tablist">
        {PANELS.filter((p) => p.id !== 'background' || hasBg).map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={panel === p.id}
            className="tab"
            onClick={() => {
              useEditor.getState().setPanel(p.id);
              // Con la hoja recogida, una pestaña la abre.
              if (sheet === 'peek') setSheet('half');
            }}
          >
            {p.label}
            {p.id === 'versions' && versions > 0 && <span className="badge">{versions}</span>}
          </button>
        ))}
      </div>
      <div className="side-body" role="tabpanel">
        {panel === 'selection' && <PropertiesPanel />}
        {panel === 'furniture' && <CatalogPanel />}
        {panel === 'finishes' && <FinishesPanel />}
        {panel === 'surfaces' && <SurfacesPanel />}
        {panel === 'background' && <BackgroundPanel />}
        {panel === 'versions' && <VersionsPanel onSave={onSave} />}
      </div>
    </aside>
  );
}

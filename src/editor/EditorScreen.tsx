// Pantalla del editor de un proyecto.

import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import './testHooks';
import type { OpeningKind, WallKind, FixtureKind, StructureKind, DownpipeUse } from '../model/types';
import { DOWNPIPE_USES, STRUCTURES, type StructureDraft } from '../model/structure';
import { DOOR_KINDS, OPENING_DEFAULTS, STRUCTURE_KINDS, WALL_DEFAULTS, WINDOW_KINDS } from '../model/types';
import { useEditor, type Panel, type Tool, type ViewMode } from '../state/editor';
import type { Repository } from '../storage/repository';
import { IconAlert, IconBack, IconBudget, IconColumn, IconPrint, IconDoor, IconFit, IconHand, IconMeasure, IconPlug, IconRedo, IconSelect, IconSofa, IconUndo, IconWall, IconWindow } from '../ui/icons';
import { FIXTURE_GROUPS, FIXTURE_ORDER, FIXTURES } from '../model/fixtures';
import { BudgetDialog } from './BudgetDialog';

const ExportDialog = lazy(() => import('./ExportDialog'));
import { catalogItem } from '../furniture/catalog';
import { NumberField } from '../ui/NumberField';
import { ThemeToggle } from '../ui/theme';
import { BackgroundPanel } from './BackgroundPanel';
import { CalibrateDialog } from './CalibrateDialog';
import { FurniturePanel } from './FurniturePanel';
import { isTyping } from '../ui/keys';
import { lockableOf, lockCount } from '../model/locks';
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

/** Enciende la vista de obras respecto a la primera versión (el estado de partida), o la apaga. */
function toggleObras() {
  const s = useEditor.getState();
  if (s.obrasRef) void s.setObras(null);
  else if (s.versions.length) void s.setObras(s.versions[0].id);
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
    useEditor
      .getState()
      .openProject(repo, dir)
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
      void useEditor.getState().closeProject();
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
        if (!(e.ctrlKey || e.metaKey) || !(k === 's' || (k === 'd' && s.selection.furniture.length))) return;
        t.blur();
      }
      if (e.ctrlKey || e.metaKey) {
        if (k === 'z' && !e.shiftKey) s.undo();
        else if (k === 'y' || (k === 'z' && e.shiftKey)) s.redo();
        else if (k === 's') setSaving(true);
        else if (k === 'p') s.setDialog('export');
        else if (k === 'd' && s.selection.furniture.length) s.duplicateSelection();
        else if (k === 'g' && s.selection.furniture.length) {
          if (e.shiftKey) s.ungroupSelection();
          else s.groupSelection();
        } else if (k === 'l' && e.shiftKey && lockCount(lockableOf(s.doc.plan, s.selection))) s.lockSelection();
        else return;
        e.preventDefault();
        return;
      }
      if (e.altKey) return;
      if (KEY_TOOL[k]) s.setTool(KEY_TOOL[k]);
      else if (k === 'c') s.setShowDims(!s.showDims);
      else if (k === 'e') s.setShowRooms(!s.showRooms);
      else if (k === 'o') toggleObras();
      else if (k === 'a' && s.mode === '2d') s.setShowChecks(!s.showChecks);
      else if ((e.key === '<' || e.key === '>') && s.mode === '2d') s.rotateView(e.key === '<' ? -90 : 90);
      else if (k === 'f') {
        if (s.mode === '3d') s.request3d('general');
        else s.fitView();
      } else if (k === '2' || k === '3') s.setMode(k === '2' ? '2d' : '3d');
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
      <Header onBack={onBack} onSave={() => setSaving(true)} />
      <div className="editor-body">
        <Toolbar />
        <main className="editor-main">
          <OptionsBar />
          <Stage />
        </main>
        <SidePanel onSave={() => setSaving(true)} />
      </div>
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

function Header({ onBack, onSave }: { onBack: () => void; onSave: () => void }) {
  const meta = useEditor((s) => s.meta)!;
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const saveState = useEditor((s) => s.saveState);
  const saveError = useEditor((s) => s.saveError);
  const dirty = useDirty();
  const status = saveState === 'error' ? `Error al guardar: ${saveError}` : saveState === 'saved' ? 'Borrador guardado' : 'Guardando…';
  return (
    <header className="editor-head">
      <button type="button" className="btn btn-ghost" onClick={onBack}>
        <IconBack /> Proyectos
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
        <button type="button" className={`btn ${dirty ? 'btn-primary' : ''}`} onClick={onSave} title="Ctrl+S">
          Guardar versión
        </button>
        <ThemeToggle />
      </div>
    </header>
  );
}

function Toolbar() {
  const tool = useEditor((s) => s.tool);
  const is3d = useEditor((s) => s.mode === '3d');
  const showChecks = useEditor((s) => s.showChecks);
  const dialog = useEditor((s) => s.dialog);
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
      <span className="toolbar-gap" />
      <button
        type="button"
        className={`tool tool-toggle ${showChecks && !is3d ? 'is-on' : ''}`}
        aria-pressed={showChecks && !is3d}
        title="Comprobaciones orientativas: puertas, pasillos, superficies, luz y muebles (A)"
        onClick={() => {
          const s = useEditor.getState();
          if (is3d) {
            s.setMode('2d');
            s.setShowChecks(true);
          } else s.setShowChecks(!showChecks);
        }}
      >
        <IconAlert />
        <span>Avisos</span>
      </button>
      <button type="button" className="tool" title="Mediciones y presupuesto" onClick={() => useEditor.getState().setDialog('budget')}>
        <IconBudget />
        <span>Presupuesto</span>
      </button>
      <button type="button" className="tool" title="Plano a escala para imprimir, PDF o PNG (Ctrl+P)" onClick={() => useEditor.getState().setDialog('export')}>
        <IconPrint />
        <span>Exportar</span>
      </button>
      {dialog === 'budget' && <BudgetDialog onClose={() => useEditor.getState().setDialog(null)} />}
      {dialog === 'export' && (
        <Suspense fallback={null}>
          <ExportDialog onClose={() => useEditor.getState().setDialog(null)} />
        </Suspense>
      )}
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

/** Tipo de elemento de estructura y sus medidas. */
function StructureOptions({ kind, draft, onKind, onDraft }: { kind: StructureKind; draft: StructureDraft; onKind: (k: StructureKind) => void; onDraft: (d: Partial<StructureDraft>) => void }) {
  return (
    <>
      <label className="field-inline">
        <span>Tipo</span>
        <select aria-label="Tipo de elemento" value={kind} onChange={(e) => onKind(e.target.value as StructureKind)}>
          {STRUCTURE_KINDS.map((k) => (
            <option key={k} value={k}>
              {STRUCTURES[k].label}
            </option>
          ))}
        </select>
      </label>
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
  const placing = useEditor((s) => s.placing);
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
            <Seg<OpeningKind>
              label={tool === 'door' ? 'Tipo de puerta' : 'Tipo de ventana'}
              value={opKind}
              onChange={(k) => set(tool === 'door' ? { doorKind: k } : { windowKind: k })}
              options={(tool === 'door' ? DOOR_KINDS : WINDOW_KINDS).map((k) => ({ value: k, label: OPENING_DEFAULTS[k].short ?? OPENING_DEFAULTS[k].label, title: OPENING_DEFAULTS[k].short && OPENING_DEFAULTS[k].label }))}
            />
            <NumberField label="Ancho" unit="cm" min={10} max={2000} value={openingWidth[opKind]} onCommit={(v) => set({ openingWidth: { ...openingWidth, [opKind]: v } })} />
          </>
        )}
        {tool === 'fixture' && (
          <>
            <label className="field-inline">
              <span>Tipo</span>
              <select aria-label="Tipo de instalación" value={fixtureKind} onChange={(e) => set({ fixtureKind: e.target.value as FixtureKind })}>
                {FIXTURE_GROUPS.map((g) => (
                  <optgroup key={g} label={g}>
                    {FIXTURE_ORDER.filter((k) => FIXTURES[k].group === g).map((k) => (
                      <option key={k} value={k}>
                        {FIXTURES[k].label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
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
            onKind={(k) => set({ structureKind: k })}
            onDraft={(d) => set({ structureDrafts: { ...structureDrafts, [structureKind]: { ...structureDrafts[structureKind], ...d } } })}
          />
        )}
        {tool === 'furniture' && (
          <span className="muted small">
            {placing ? (
              <>
                Colocando <strong>{placing.label || catalogItem(placing.type).name}</strong> ({placing.width} × {placing.depth} cm) · G gira · Mayús: sin imán
              </>
            ) : (
              'Elige un mueble en el catálogo de la derecha.'
            )}
          </span>
        )}
        {tool === 'select' && <span className="muted small">Selecciona un muro, un hueco, un nudo, un mueble o una estancia para ver sus datos.</span>}
        {tool === 'measure' && <span className="muted small">La medida no se guarda: es solo para comprobar.</span>}
        {tool === 'pan' && <span className="muted small">También puedes desplazar con la rueda pulsada o con la barra espaciadora.</span>}
        {(tool === 'calibrate' || tool === 'moveBg') && <span className="muted small">{tool === 'calibrate' ? 'Fijando la escala del plano de fondo.' : 'Moviendo el plano de fondo.'}</span>}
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
        <label className="check" title={hasVersions ? 'Obras respecto a una versión (O)' : 'Guarda una versión para ver las obras'}>
          <input type="checkbox" checked={obrasOn} disabled={!hasVersions} onChange={toggleObras} />
          Obras
        </label>
        <button type="button" className="icon-btn" title="Encajar el plano (F)" aria-label="Encajar el plano en la pantalla" onClick={() => useEditor.getState().fitView()}>
          <IconFit />
        </button>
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
          <select value={v3d.source} onChange={(e) => st.setV3d({ source: e.target.value })}>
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
        <button type="button" className="btn btn-small" onClick={() => st.request3d('image')} aria-label="Guardar imagen" title="Guardar lo que se ve como imagen PNG">
          Imagen
        </button>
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
        <label className="check" title={versions.length ? 'Obras respecto a una versión (O)' : 'Guarda una versión para ver las obras'}>
          <input type="checkbox" checked={obrasOn} disabled={!versions.length} onChange={toggleObras} />
          Obras
        </label>
      </div>
    </div>
  );
}

const PANELS: { id: Panel; label: string }[] = [
  { id: 'selection', label: 'Selección' },
  { id: 'furniture', label: 'Muebles' },
  { id: 'surfaces', label: 'Superficies' },
  { id: 'background', label: 'Fondo' },
  { id: 'versions', label: 'Versiones' },
];

function SidePanel({ onSave }: { onSave: () => void }) {
  const panel = useEditor((s) => s.panel);
  const versions = useEditor((s) => s.versions.length);
  const hasBg = useEditor((s) => !!s.bgImage);
  return (
    <aside className="side">
      <div className="tabs" role="tablist">
        {PANELS.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={panel === p.id} className="tab" onClick={() => useEditor.getState().setPanel(p.id)}>
            {p.label}
            {p.id === 'versions' && versions > 0 && <span className="badge">{versions}</span>}
            {p.id === 'background' && !hasBg && <span className="badge badge-dot" aria-label="sin plano" />}
          </button>
        ))}
      </div>
      <div className="side-body" role="tabpanel">
        {panel === 'selection' && <PropertiesPanel />}
        {panel === 'furniture' && <FurniturePanel />}
        {panel === 'surfaces' && <SurfacesPanel />}
        {panel === 'background' && <BackgroundPanel />}
        {panel === 'versions' && <VersionsPanel onSave={onSave} />}
      </div>
    </aside>
  );
}

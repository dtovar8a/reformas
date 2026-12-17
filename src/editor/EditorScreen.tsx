// Pantalla del editor de un proyecto.

import { useEffect, useState, type ReactNode } from 'react';
import type { OpeningKind, WallKind } from '../model/types';
import { DOOR_KINDS, OPENING_DEFAULTS, WALL_DEFAULTS, WINDOW_KINDS } from '../model/types';
import { useEditor, type Panel, type Tool } from '../state/editor';
import type { Repository } from '../storage/repository';
import { IconBack, IconDoor, IconFit, IconHand, IconMeasure, IconRedo, IconSelect, IconUndo, IconWall, IconWindow } from '../ui/icons';
import { NumberField } from '../ui/NumberField';
import { ThemeToggle } from '../ui/theme';
import { BackgroundPanel } from './BackgroundPanel';
import { CalibrateDialog } from './CalibrateDialog';
import { Canvas } from './Canvas';
import { PropertiesPanel } from './PropertiesPanel';
import { SurfacesPanel } from './SurfacesPanel';
import { SaveVersionDialog, VersionsPanel, useDirty } from './VersionsPanel';

const TOOLS: { tool: Tool; label: string; key: string; icon: ReactNode }[] = [
  { tool: 'select', label: 'Seleccionar', key: 'V', icon: <IconSelect /> },
  { tool: 'wall', label: 'Muro', key: 'T', icon: <IconWall /> },
  { tool: 'door', label: 'Puerta', key: 'P', icon: <IconDoor /> },
  { tool: 'window', label: 'Ventana', key: 'N', icon: <IconWindow /> },
  { tool: 'measure', label: 'Medir', key: 'R', icon: <IconMeasure /> },
  { tool: 'pan', label: 'Mano', key: 'H', icon: <IconHand /> },
];

const KEY_TOOL: Record<string, Tool> = { v: 'select', t: 'wall', p: 'door', n: 'window', r: 'measure', h: 'pan' };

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
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (document.querySelector('dialog[open]')) return;
      const s = useEditor.getState();
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (k === 'z' && !e.shiftKey) s.undo();
        else if (k === 'y' || (k === 'z' && e.shiftKey)) s.redo();
        else if (k === 's') setSaving(true);
        else return;
        e.preventDefault();
        return;
      }
      if (e.altKey) return;
      if (KEY_TOOL[k]) s.setTool(KEY_TOOL[k]);
      else if (k === 'c') s.setShowDims(!s.showDims);
      else if (k === 'e') s.setShowRooms(!s.showRooms);
      else if (k === 'o') toggleObras();
      else if (k === 'f') s.fitView();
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
          <Canvas />
        </main>
        <SidePanel onSave={() => setSaving(true)} />
      </div>
      {saving && <SaveVersionDialog onClose={() => setSaving(false)} />}
      {calibrating && <CalibrateDialog />}
    </div>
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
  return (
    <nav className="toolbar" aria-label="Herramientas">
      {TOOLS.map((t) => (
        <button
          key={t.tool}
          type="button"
          className={`tool ${tool === t.tool ? 'is-on' : ''}`}
          aria-pressed={tool === t.tool}
          title={`${t.label} (${t.key})`}
          onClick={() => useEditor.getState().setTool(t.tool)}
        >
          {t.icon}
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  );
}

function Seg<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function OptionsBar() {
  const tool = useEditor((s) => s.tool);
  const wallKind = useEditor((s) => s.wallKind);
  const wallThickness = useEditor((s) => s.wallThickness);
  const doorKind = useEditor((s) => s.doorKind);
  const windowKind = useEditor((s) => s.windowKind);
  const openingWidth = useEditor((s) => s.openingWidth);
  const showDims = useEditor((s) => s.showDims);
  const showRooms = useEditor((s) => s.showRooms);
  const obrasOn = useEditor((s) => !!s.obrasRef);
  const hasVersions = useEditor((s) => s.versions.length > 0);
  const set = useEditor.setState;
  const opKind = tool === 'door' ? doorKind : windowKind;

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
              options={(tool === 'door' ? DOOR_KINDS : WINDOW_KINDS).map((k) => ({ value: k, label: OPENING_DEFAULTS[k].label }))}
            />
            <NumberField label="Ancho" unit="cm" min={10} max={2000} value={openingWidth[opKind]} onCommit={(v) => set({ openingWidth: { ...openingWidth, [opKind]: v } })} />
          </>
        )}
        {tool === 'select' && <span className="muted small">Selecciona un muro, una puerta, una ventana, un nudo o una estancia para ver sus datos.</span>}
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

const PANELS: { id: Panel; label: string }[] = [
  { id: 'selection', label: 'Selección' },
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
        {panel === 'surfaces' && <SurfacesPanel />}
        {panel === 'background' && <BackgroundPanel />}
        {panel === 'versions' && <VersionsPanel onSave={onSave} />}
      </div>
    </aside>
  );
}

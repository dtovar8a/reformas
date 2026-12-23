// Exportar el plano: hoja A4 o A3 a escala, con vista previa. Imprimir (o guardar en PDF desde el
// diálogo de impresión) o descargar en PNG. Se carga aparte, con el renderizador de React a texto.
// Abajo, el proyecto entero en un .zip (como «Exportar» en la lista de proyectos).

import { useMemo, useState } from 'react';
import type { Id } from '../model/types';
import { flushSave, useEditor, versionPlan } from '../state/editor';
import { exportProjects } from '../storage/transfer';
import { rotLabel } from '../state/viewMath';
import { Dialog } from '../ui/Dialog';
import { downloadBlob } from '../ui/download';
import { layoutSheet, PAPERS, printSheet, SCALES, sheetCss, sheetPng, SheetMarkup, type Orientation, type Paper, type SheetInput, type SheetOptions } from './exportSheet';

export default function ExportDialog({ onClose }: { onClose: () => void }) {
  const draft = useEditor((s) => s.doc.plan);
  const versions = useEditor((s) => s.versions);
  const meta = useEditor((s) => s.meta);
  const obrasRef = useEditor((s) => s.obrasRef);
  // Con la vista 2D girada, la hoja sale girada igual (se puede quitar).
  const viewRot = useEditor((s) => s.view.rot);
  const [source, setSource] = useState<'draft' | Id>('draft');
  const [opts, setOpts] = useState<SheetOptions>(() => {
    const s = useEditor.getState();
    return { paper: 'A4', orientation: 'auto', scale: 0, dims: s.showDims, rooms: s.showRooms, furniture: s.showFurniture, fixtures: true, rotation: s.view.rot };
  });
  const [obras, setObras] = useState(!!obrasRef);
  const [today] = useState(() => new Date().toISOString());
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<SheetOptions>) => setOpts((o) => ({ ...o, ...patch }));

  const version = versions.find((v) => v.id === source);
  const plan = (version && versionPlan(version.id)) || draft;
  const refId = obrasRef ?? versions[0]?.id ?? null;
  const refPlan = obras && refId && refId !== source ? (versionPlan(refId) ?? null) : null;
  const sourceLabel = version ? `v${version.number} · ${version.name}` : 'Borrador';
  const name = meta?.name ?? 'Reforma';
  const css = useMemo(() => sheetCss(), []);
  const input: SheetInput = useMemo(
    () => ({ plan, refPlan, opts, info: { project: name, address: meta?.address ?? '', source: sourceLabel, date: today } }),
    [plan, refPlan, opts, name, meta?.address, sourceLabel, today],
  );
  const layout = useMemo(() => layoutSheet(input.plan, input.opts), [input]);
  // El SVG de la hoja lo da SheetMarkup (más abajo) al dibujarla fuera de la página.
  const [svg, setSvg] = useState<string | null>(null);
  const sheet = layout && svg ? { svg, layout } : null;
  const preview = useMemo(() => (sheet ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sheet.svg)}` : null), [sheet]);
  const file = `${name} - ${sourceLabel.replace(' · ', ' ')} - 1-${layout?.scale ?? ''}`;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      useEditor.setState({ notice: `No se ha podido exportar: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Exportar el plano"
      xl
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" disabled={!sheet || busy} onClick={() => run(async () => downloadBlob(await sheetPng(sheet!.svg, sheet!.layout), `${file}.png`))}>
            Descargar PNG
          </button>
          <button type="button" className="btn btn-primary" disabled={!sheet || busy} onClick={() => run(() => printSheet(sheet!.svg, sheet!.layout, file))}>
            Imprimir o guardar en PDF
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cerrar
          </button>
        </>
      }
    >
      <div className="export-grid">
        <div className="export-options">
          <label className="field">
            <span className="field-label">Plano</span>
            <select value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="draft">Borrador</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.number} · {v.name}
                </option>
              ))}
            </select>
          </label>
          <div className="export-row">
            <label className="field">
              <span className="field-label">Hoja</span>
              <select value={opts.paper} onChange={(e) => set({ paper: e.target.value as Paper })}>
                {(Object.keys(PAPERS) as Paper[]).map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Orientación</span>
              <select value={opts.orientation} onChange={(e) => set({ orientation: e.target.value as Orientation })}>
                <option value="auto">Automática</option>
                <option value="h">Horizontal</option>
                <option value="v">Vertical</option>
              </select>
            </label>
          </div>
          <label className="field">
            <span className="field-label">Escala</span>
            <select value={opts.scale} onChange={(e) => set({ scale: Number(e.target.value) })}>
              <option value={0}>{layout?.bestScale ? `La mayor que cabe (1:${layout.bestScale})` : 'La mayor que cabe'}</option>
              {SCALES.map((n) => (
                <option key={n} value={n}>
                  1:{n}
                </option>
              ))}
            </select>
          </label>
          {layout && !layout.fits && (
            <p className="warn-box small" role="alert">
              A 1:{layout.scale} el plano no cabe en un {opts.paper}
              {layout.bestScale ? `: la mayor escala que cabe es 1:${layout.bestScale}` : ''}
              {opts.paper === 'A4' ? ', o prueba con un A3.' : '.'}
            </p>
          )}
          <fieldset className="export-show">
            <legend className="field-label">Mostrar</legend>
            <label className="check">
              <input type="checkbox" checked={opts.dims} onChange={(e) => set({ dims: e.target.checked })} />
              Cotas
            </label>
            <label className="check">
              <input type="checkbox" checked={opts.rooms} onChange={(e) => set({ rooms: e.target.checked })} />
              Estancias
            </label>
            <label className="check">
              <input type="checkbox" checked={opts.furniture} onChange={(e) => set({ furniture: e.target.checked })} />
              Muebles
            </label>
            <label className="check">
              <input type="checkbox" checked={opts.fixtures} onChange={(e) => set({ fixtures: e.target.checked })} />
              Instalaciones
            </label>
            <label className="check" title={versions.length ? 'Derribos y muro nuevo respecto a la versión de las obras' : 'Guarda una versión para ver las obras'}>
              <input type="checkbox" checked={obras} disabled={!versions.length} onChange={(e) => setObras(e.target.checked)} />
              Obras
            </label>
          </fieldset>
          {viewRot !== 0 && (
            <label className="check" title="Como en la vista 2D. Sin marcar, el plano sale derecho, sin girar.">
              <input type="checkbox" checked={!!opts.rotation} onChange={(e) => set({ rotation: e.target.checked ? viewRot : 0 })} />
              Girado como en pantalla ({rotLabel(viewRot)})
            </label>
          )}
          <p className="muted small">Para el PDF, elige «Guardar como PDF» en el diálogo de impresión. Imprime al 100 % (tamaño real) para que la escala sea exacta.</p>
          <div className="export-project">
            <span className="field-label">Proyecto entero</span>
            <p className="muted small">
              Todo el proyecto (borrador, versiones, plano de fondo y presupuesto, con tus muebles y tus precios) en un .zip, para guardar una copia o llevarlo a otro sitio. Se
              importa en la lista de proyectos, con «Importar…».
            </p>
            <button
              type="button"
              className="btn btn-small"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const s = useEditor.getState();
                  if (!s.repo || !s.dir) return;
                  // Lo último, ya guardado.
                  await flushSave();
                  downloadBlob(await exportProjects(s.repo, [s.dir]), `${name}.zip`);
                })
              }
            >
              Descargar el proyecto (.zip)
            </button>
          </div>
        </div>
        <div className="export-preview">
          {preview && layout ? (
            <img src={preview} alt={`Vista previa: ${opts.paper} ${layout.orientation === 'h' ? 'horizontal' : 'vertical'} a 1:${layout.scale}`} data-testid="sheet-preview" />
          ) : (
            <p className="muted">El plano está vacío.</p>
          )}
          {layout && <SheetMarkup input={input} layout={layout} css={css} onSvg={setSvg} />}
        </div>
      </div>
    </Dialog>
  );
}

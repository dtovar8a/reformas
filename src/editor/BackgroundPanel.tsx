// Panel del plano de fondo: importar, fijar la escala, girar, mover, transparencia.

import { useRef, useState } from 'react';
import { num2 } from '../model/format';
import { ACCEPT, isPdf, pdfPageCount } from '../import/importPlan';
import { useEditor } from '../state/editor';
import { Confirm, Dialog } from '../ui/Dialog';
import { NumberField } from '../ui/NumberField';

export function BackgroundPanel() {
  const img = useEditor((s) => s.bgImage);
  const bg = useEditor((s) => s.doc.bg);
  const tool = useEditor((s) => s.tool);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ file: File; pages: number } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const st = useEditor.getState;

  const doImport = async (file: File, page = 1) => {
    setBusy(true);
    setError(null);
    try {
      await st().importBackground(file, page);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (isPdf(file)) {
      setBusy(true);
      try {
        const pages = await pdfPageCount(file);
        setBusy(false);
        if (pages > 1) {
          setPdf({ file, pages });
          return;
        }
      } catch (e) {
        setBusy(false);
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
    }
    await doImport(file);
  };

  const picker = (
    <input
      ref={fileRef}
      type="file"
      accept={ACCEPT}
      hidden
      data-testid="bg-file"
      onChange={(e) => {
        void onFile(e.target.files?.[0]);
        e.target.value = '';
      }}
    />
  );

  if (!img || !bg) {
    return (
      <section className="panel-section">
        <h3 className="panel-title">Plano de fondo</h3>
        <p className="muted">
          Importa el plano de la vivienda (imagen o PDF) para calcarlo. Después fija la escala marcando una medida que conozcas, y dibuja los muros, las puertas y
          las ventanas encima.
        </p>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? 'Importando…' : 'Importar plano'}
        </button>
        <p className="muted small">PNG, JPG, WebP, GIF, BMP, SVG o PDF. De un PDF se usa una página como imagen.</p>
        {error && <p className="error small">{error}</p>}
        {picker}
        {pdf && <PdfPageDialog pages={pdf.pages} onCancel={() => setPdf(null)} onPick={(n) => { const f = pdf.file; setPdf(null); void doImport(f, n); }} />}
      </section>
    );
  }

  return (
    <section className="panel-section">
      <h3 className="panel-title">Plano de fondo</h3>
      <p className="muted small file-name" title={img.source}>
        {img.source} · {img.widthPx} × {img.heightPx} px
      </p>
      {bg.calibrated ? (
        <p className="ok small">Escala fijada: 1 px de la imagen = {num2(bg.cmPerPx)} cm.</p>
      ) : (
        <p className="warn small">Escala sin fijar. Las medidas no serán reales hasta que la fijes.</p>
      )}
      <div className="btn-row">
        <button type="button" className={`btn ${tool === 'calibrate' ? 'is-on' : bg.calibrated ? '' : 'btn-primary'}`} onClick={() => st().setTool(tool === 'calibrate' ? 'select' : 'calibrate')}>
          {tool === 'calibrate' ? 'Cancelar' : bg.calibrated ? 'Volver a fijar la escala' : 'Fijar la escala'}
        </button>
        <button type="button" className={`btn ${tool === 'moveBg' ? 'is-on' : ''}`} onClick={() => st().setTool(tool === 'moveBg' ? 'select' : 'moveBg')}>
          Mover
        </button>
      </div>

      <h4 className="panel-sub">Giro</h4>
      <div className="range-row">
        <input
          type="range"
          min={-45}
          max={45}
          step={0.1}
          value={bg.rotation - quarterOf(bg.rotation)}
          aria-label="Giro fino del plano de fondo"
          onChange={(e) => st().setBgPlacement({ rotation: quarterOf(bg.rotation) + Number(e.target.value) }, true)}
          onPointerUp={() => st().endGesture()}
          onKeyUp={() => st().endGesture()}
          onBlur={() => st().endGesture()}
        />
        <NumberField label="" unit="°" value={Math.round(bg.rotation * 10) / 10} onCommit={(v) => st().setBgPlacement({ rotation: v })} />
      </div>
      <div className="btn-row">
        <button type="button" className="btn btn-small" onClick={() => st().setBgPlacement({ rotation: bg.rotation - 90 })}>
          −90°
        </button>
        <button type="button" className="btn btn-small" onClick={() => st().setBgPlacement({ rotation: bg.rotation + 90 })}>
          +90°
        </button>
        <button type="button" className="btn btn-small" onClick={() => st().setBgPlacement({ rotation: 0 })}>
          Sin giro
        </button>
      </div>

      <h4 className="panel-sub">Vista</h4>
      <label className="field">
        <span className="field-label">Opacidad {Math.round(img.opacity * 100)} %</span>
        <input type="range" min={0.1} max={1} step={0.05} value={img.opacity} onChange={(e) => st().setBgView({ opacity: Number(e.target.value) })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={img.visible} onChange={(e) => st().setBgView({ visible: e.target.checked })} />
        Mostrar el plano de fondo
      </label>

      <div className="btn-row spaced">
        <button type="button" className="btn" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? 'Importando…' : 'Reemplazar plano'}
        </button>
        <button type="button" className="btn btn-danger-quiet" onClick={() => setConfirmRemove(true)}>
          Quitar
        </button>
      </div>
      {error && <p className="error small">{error}</p>}
      {picker}
      {pdf && <PdfPageDialog pages={pdf.pages} onCancel={() => setPdf(null)} onPick={(n) => { const f = pdf.file; setPdf(null); void doImport(f, n); }} />}
      {confirmRemove && (
        <Confirm
          title="Quitar el plano de fondo"
          text="Se borra la imagen del proyecto. Los muros, puertas y ventanas dibujados se quedan."
          confirm="Quitar"
          danger
          onCancel={() => setConfirmRemove(false)}
          onConfirm={() => {
            setConfirmRemove(false);
            void st().removeBackground();
          }}
        />
      )}
    </section>
  );
}

/**
 * Cuarto de vuelta más cercano al giro (45° cuenta hacia el cero). El deslizador ajusta el giro fino,
 * entre -45° y 45°, alrededor de ese cuarto de vuelta.
 */
function quarterOf(rotation: number): number {
  return Math.sign(rotation) * Math.floor(Math.abs(rotation) / 90 + 0.5 - 1e-9) * 90;
}

function PdfPageDialog({ pages, onPick, onCancel }: { pages: number; onPick: (n: number) => void; onCancel: () => void }) {
  const [page, setPage] = useState(1);
  return (
    <Dialog
      title="¿Qué página del PDF?"
      onClose={onCancel}
      onSubmit={() => onPick(page)}
      footer={
        <>
          <button type="button" className="btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Importar
          </button>
        </>
      }
    >
      <p>El PDF tiene {pages} páginas. Elige la del plano.</p>
      <NumberField label="Página" min={1} max={pages} value={page} onCommit={(v) => setPage(Math.round(v))} />
    </Dialog>
  );
}

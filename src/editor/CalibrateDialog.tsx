import { useState } from 'react';
import { dist } from '../model/geometry';
import { metres } from '../model/format';
import { useEditor } from '../state/editor';
import { Dialog } from '../ui/Dialog';

/** Lee una longitud: "350" o "350 cm" son centímetros; "3,5 m" son metros. */
export function parseLength(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, '').replace(',', '.');
  const m = /^(\d+(?:\.\d+)?)(cm|m)?$/.exec(t);
  if (!m) return null;
  const v = Number(m[1]);
  if (!(v > 0)) return null;
  return m[2] === 'm' ? v * 100 : v;
}

export function CalibrateDialog() {
  const calibration = useEditor((s) => s.calibration);
  const hasWalls = useEditor((s) => Object.keys(s.doc.plan.walls).length > 0);
  const hasBg = useEditor((s) => !!s.doc.bg);
  const [text, setText] = useState('');
  const [adjust, setAdjust] = useState(true);
  const [error, setError] = useState<string | null>(null);
  if (!calibration) return null;
  const measured = dist(calibration.a, calibration.b);
  const cancel = () => useEditor.getState().cancelCalibration();
  const apply = () => {
    const v = parseLength(text);
    if (v === null) {
      setError('Escribe la medida, por ejemplo 350 (cm) o 3,5 m.');
      return;
    }
    useEditor.getState().calibrate(v, hasWalls && (adjust || !hasBg));
  };
  return (
    <Dialog
      title="Fijar la escala"
      onClose={cancel}
      onSubmit={apply}
      footer={
        <>
          <button type="button" className="btn" onClick={cancel}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Aplicar
          </button>
        </>
      }
    >
      <p>
        Entre los dos puntos hay ahora <strong>{metres(measured)} m</strong>. ¿Cuánto mide en realidad?
      </p>
      <label className="field">
        <span className="field-label">Medida real</span>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="350 cm o 3,5 m" autoFocus inputMode="decimal" />
      </label>
      {hasWalls && hasBg && (
        <label className="check">
          <input type="checkbox" checked={adjust} onChange={(e) => setAdjust(e.target.checked)} />
          Ajustar también los muros ya dibujados
        </label>
      )}
      {error && <p className="error small">{error}</p>}
    </Dialog>
  );
}

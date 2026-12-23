// Panel de la detección automática: qué se ha encontrado, ajustes para repetirla y pasar al plano.

import { useEffect, useState } from 'react';
import { DOOR_KINDS, isWindowKind } from '../model/types';
import { useEditor, type DetectSource } from '../state/editor';
import { NumberField } from '../ui/NumberField';
import { Help } from '../ui/Help';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function DetectPanel() {
  const d = useEditor((s) => s.detection)!;
  const detecting = useEditor((s) => s.detecting);
  const hasWalls = useEditor((s) => Object.keys(s.doc.plan.walls).length > 0);
  const vectorKind = useEditor((s) => (s.bgImage?.source.toLowerCase().endsWith('.dxf') ? 'DXF' : 'PDF'));
  const [replace, setReplace] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [thr, setThr] = useState(d.params.threshold ?? d.threshold ?? 128);
  useEffect(() => setThr(d.params.threshold ?? d.threshold ?? 128), [d.params.threshold, d.threshold]);
  const st = useEditor.getState;

  const off = new Set(d.excluded);
  const walls = d.result.walls.filter((w) => !off.has(w.id));
  const keptWalls = new Set(walls.map((w) => w.id));
  const ops = d.result.openings.filter((o) => !off.has(o.id) && keptWalls.has(o.wallId));
  const doors = ops.filter((o) => DOOR_KINDS.includes(o.kind)).length;
  const windows = ops.filter((o) => isWindowKind(o.kind)).length;
  const pillars = (d.result.pillars ?? []).filter((c) => !off.has(c.id)).length;
  const removed = d.excluded.length;

  const run = async (opts: Parameters<ReturnType<typeof st>['detect']>[0]) => {
    setError(null);
    try {
      await st().detect(opts);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="panel-section">
      <h3 className="panel-title">Detección automática</h3>
      <p className="det-summary">
        <strong>{plural(walls.length, 'muro', 'muros')}</strong> · {plural(doors, 'puerta o paso', 'puertas y pasos')} · {plural(windows, 'ventana', 'ventanas')}
        {pillars > 0 && ` · ${plural(pillars, 'pilar', 'pilares')}`}
        {removed > 0 && <span className="muted"> · {plural(removed, 'quitado', 'quitados')}</span>}
      </p>
      <Help summary="Revisa lo encontrado sobre el plano de fondo antes de pasarlo.">
        Haz clic en un muro, una puerta o una ventana para quitarlo (queda en discontinuo) o volver a ponerlo. Después se corrige todo con las herramientas de siempre.
      </Help>
      {detecting && <p className="muted small">Detectando…</p>}

      {d.hasVector && (
        <div className="seg seg-block" role="group" aria-label="Detectar a partir de">
          {(
            [
              ['lineas', `Líneas del ${vectorKind}`],
              ['imagen', 'Imagen'],
            ] as [DetectSource, string][]
          ).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={d.source === k} disabled={detecting} onClick={() => void run({ source: k })}>
              {label}
            </button>
          ))}
        </div>
      )}

      <h4 className="panel-sub">Ajustes</h4>
      <div className="field-row">
        <NumberField label="Grosor mínimo" unit="cm" min={2} max={60} value={d.params.minThickness} onCommit={(v) => void run({ params: { minThickness: v } })} />
        <NumberField label="Grosor máximo" unit="cm" min={5} max={120} value={d.params.maxThickness} onCommit={(v) => void run({ params: { maxThickness: v } })} />
      </div>
      {d.source === 'imagen' && (
        <label className="field">
          <span className="field-label">
            Umbral de oscuro {thr} {d.params.threshold === null && '(automático)'}
          </span>
          <input
            type="range"
            min={20}
            max={250}
            step={1}
            value={thr}
            aria-label="Umbral de oscuro"
            onChange={(e) => setThr(Number(e.target.value))}
            onPointerUp={() => void run({ params: { threshold: thr } })}
            onKeyUp={() => void run({ params: { threshold: thr } })}
          />
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={d.params.openings} onChange={(e) => void run({ params: { openings: e.target.checked } })} />
        Buscar puertas y ventanas en los huecos
      </label>
      <Help summary="Lo más fino que el grosor mínimo (texto, cotas, muebles) no se toma por muro.">
        {d.source === 'imagen'
          ? 'De la imagen solo se sacan muros horizontales y verticales: los inclinados se dibujan a mano.'
          : 'Una línea de mueble o de cota muy pegada a un muro puede salir como muro: quítala con un clic.'}
      </Help>

      {hasWalls && (
        <div className="radio-list" role="radiogroup" aria-label="Qué hacer con lo ya dibujado">
          <label className="check">
            <input type="radio" name="det-mode" checked={!replace} onChange={() => setReplace(false)} />
            Añadir a lo ya dibujado
          </label>
          <label className="check">
            <input type="radio" name="det-mode" checked={replace} onChange={() => setReplace(true)} />
            Sustituir lo ya dibujado (muros, puertas y ventanas)
          </label>
        </div>
      )}
      <div className="btn-row">
        <button type="button" className="btn btn-primary" disabled={detecting || walls.length === 0} onClick={() => st().applyDetected(replace)}>
          Pasar al plano
        </button>
        <button type="button" className="btn" disabled={detecting} onClick={() => st().cancelDetection()}>
          Descartar
        </button>
      </div>
      {error && <p className="error small">{error}</p>}
    </section>
  );
}

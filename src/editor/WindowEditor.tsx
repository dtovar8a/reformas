// Cómo es una ventana o balconera: cómo abre, cuántas hojas tiene y la persiana (abierta, entreabierta
// o cerrada, y su color). No son medidas: se cambian también con la ventana bloqueada.

import type { Opening, Shutter } from '../model/types';
import { leafCount, MAX_LEAVES, SHUTTER_COLORS, SHUTTER_DEFAULT, SHUTTER_POSITIONS, WINDOW_TYPES, windowType } from '../model/windows';
import { Swatches } from '../ui/Swatches';

export function WindowEditor({ o, onChange }: { o: Opening; onChange: (patch: Partial<Omit<Opening, 'id'>>) => void }) {
  const type = windowType(o);
  const n = leafCount(o);
  const shutter = o.shutter;
  const setShutter = (s: Shutter) => onChange({ shutter: s.color && s.color !== SHUTTER_DEFAULT ? s : { position: s.position } });
  return (
    <div className="window-editor">
      <div className="field">
        <span className="field-label">Apertura</span>
        <div className="seg seg-tight" role="group" aria-label="Apertura de la ventana">
          {WINDOW_TYPES.map((t) => (
            <button key={t.id} type="button" title={t.hint} aria-pressed={type === t.id} onClick={() => onChange({ windowType: t.id })}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="field-label">Hojas</span>
        <div className="seg seg-tight" role="group" aria-label="Hojas de la ventana">
          {Array.from({ length: MAX_LEAVES }, (_, i) => i + 1).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={n === k}
              disabled={type === 'corredera' && k === 1}
              title={type === 'corredera' && k === 1 ? 'Una corredera tiene al menos dos hojas' : `${k} ${k === 1 ? 'hoja' : 'hojas'}`}
              onClick={() => onChange({ leaves: k })}
            >
              {k}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="field-label">Persiana</span>
        <div className="seg seg-tight" role="group" aria-label="Persiana">
          <button type="button" aria-pressed={!shutter} onClick={() => shutter && onChange({ shutter: undefined })}>
            Sin persiana
          </button>
          <button type="button" aria-pressed={!!shutter} onClick={() => !shutter && onChange({ shutter: { position: 'abierta' } })}>
            Con persiana
          </button>
        </div>
      </div>
      {shutter && (
        <>
          <div className="field">
            <span className="field-label">Posición de la persiana</span>
            <div className="seg seg-tight" role="group" aria-label="Posición de la persiana">
              {SHUTTER_POSITIONS.map((p) => (
                <button key={p.id} type="button" aria-pressed={shutter.position === p.id} onClick={() => setShutter({ ...shutter, position: p.id })}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="field-label">Color de la persiana</span>
            <Swatches colors={SHUTTER_COLORS} value={shutter.color ?? SHUTTER_DEFAULT} label="Color de la persiana" onPick={(color) => setShutter({ ...shutter, color })} />
          </div>
        </>
      )}
    </div>
  );
}

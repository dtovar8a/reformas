// Leyenda de la vista de obras, sobre el lienzo: con qué versión se compara (la de referencia del
// proyecto, la misma de Versiones) y cuánto muro se derriba y se levanta.

import type { WallDiff } from '../model/diff';
import { metres } from '../model/format';
import { useEditor } from '../state/editor';

export function ObrasLegend({ diff }: { diff: WallDiff }) {
  const versions = useEditor((s) => s.versions);
  const ref = useEditor((s) => s.obrasRef);
  const setObras = useEditor((s) => s.setObras);
  const setRefVersion = useEditor((s) => s.setRefVersion);
  return (
    <div className="obras-legend" role="group" aria-label="Obras" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <label className="obras-ref">
        <span>Comparar con</span>
        <select aria-label="Comparar con" value={ref ?? ''} onChange={(e) => void setRefVersion(e.target.value)}>
          {versions.map((v) => (
            <option key={v.id} value={v.id}>
              v{v.number} · {v.name}
            </option>
          ))}
        </select>
      </label>
      <span className="obras-item">
        <i className="swatch swatch-demo" aria-hidden="true" />
        Derribo <strong>{metres(diff.demolishedLength)} m</strong>
      </span>
      <span className="obras-item">
        <i className="swatch swatch-new" aria-hidden="true" />
        Muro nuevo <strong>{metres(diff.addedLength)} m</strong>
      </span>
      <button type="button" className="btn-link" aria-label="Cerrar la vista de obras" onClick={() => void setObras(null)}>
        Cerrar
      </button>
    </div>
  );
}

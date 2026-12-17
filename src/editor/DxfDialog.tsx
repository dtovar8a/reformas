// Ventana para importar un DXF: unidades del dibujo y capas que se ven y que pueden ser muros.

import { useMemo, useState } from 'react';
import { defaultLayers, extents, guessUnits, UNIT_CM, UNIT_LABEL, type DxfDrawing, type DxfUnit } from '../import/dxf';
import { num2 } from '../model/format';
import { Dialog } from '../ui/Dialog';

export interface DxfPick {
  layers: Set<number>;
  walls: Set<number>;
  unit: DxfUnit;
}

const UNITS: DxfUnit[] = ['mm', 'cm', 'm', 'in', 'ft'];

export function DxfDialog({ name, drawing, onCancel, onImport }: { name: string; drawing: DxfDrawing; onCancel: () => void; onImport: (p: DxfPick) => void }) {
  const [unit, setUnit] = useState<DxfUnit>(() => guessUnits(drawing));
  const initial = useMemo(() => defaultLayers(drawing), [drawing]);
  const [visible, setVisible] = useState<Set<number>>(initial.visible);
  const [walls, setWalls] = useState<Set<number>>(initial.walls);
  const rows = useMemo(
    () =>
      drawing.layers
        .map((l, i) => ({ ...l, i }))
        .filter((l) => l.count > 0)
        .sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true })),
    [drawing],
  );
  const size = useMemo(() => {
    const e = extents(drawing, visible);
    if (!e) return null;
    const k = UNIT_CM[unit] / 100;
    return { w: (e.maxX - e.minX) * k, h: (e.maxY - e.minY) * k };
  }, [drawing, visible, unit]);
  const odd = size && (Math.max(size.w, size.h) > 150 || Math.max(size.w, size.h) < 2);
  const wallCount = [...walls].filter((i) => visible.has(i)).length;

  const toggle = (set: Set<number>, i: number, on: boolean) => {
    const n = new Set(set);
    if (on) n.add(i);
    else n.delete(i);
    return n;
  };

  return (
    <Dialog
      wide
      title="Importar DXF"
      onClose={onCancel}
      onSubmit={() => {
        if (visible.size) onImport({ layers: visible, walls: new Set([...walls].filter((i) => visible.has(i))), unit });
      }}
      footer={
        <>
          <button type="button" className="btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={!visible.size}>
            Importar
          </button>
        </>
      }
    >
      <p className="muted small file-name" title={name}>
        {name}
      </p>
      <div className="field-row">
        <label className="field">
          <span className="field-label">Unidades del dibujo</span>
          <select value={unit} onChange={(e) => setUnit(e.target.value as DxfUnit)} aria-label="Unidades del dibujo">
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {UNIT_LABEL[u]}
              </option>
            ))}
          </select>
        </label>
        <div className="field">
          <span className="field-label">Tamaño</span>
          <p className={`dxf-size ${odd ? 'warn' : ''}`} data-testid="dxf-size">
            {size ? `${num2(size.w)} × ${num2(size.h)} m` : 'Sin capas a la vista'}
          </p>
        </div>
      </div>
      <p className="muted small">
        {drawing.units ? 'Las unidades vienen del fichero.' : 'El fichero no dice sus unidades: se han deducido por el tamaño del dibujo.'}
        {odd ? ' Ese tamaño no parece el de una vivienda: revisa las unidades.' : ''}
      </p>

      <div className="dxf-layers" role="table" aria-label="Capas del DXF">
        <div className="dxf-row dxf-head" role="row">
          <span role="columnheader">Capa</span>
          <span role="columnheader">Trazos</span>
          <span role="columnheader">Se ve</span>
          <span role="columnheader">Muros</span>
        </div>
        {rows.map((l) => (
          <div key={l.i} className={`dxf-row ${visible.has(l.i) ? '' : 'is-off'}`} role="row">
            <span role="cell" className="dxf-name" title={l.name}>
              {l.name}
              {l.off ? <em className="muted"> (apagada)</em> : null}
            </span>
            <span role="cell" className="dxf-count">
              {l.count}
            </span>
            <span role="cell">
              <input type="checkbox" aria-label={`Ver la capa ${l.name}`} checked={visible.has(l.i)} onChange={(e) => setVisible(toggle(visible, l.i, e.target.checked))} />
            </span>
            <span role="cell">
              <input
                type="checkbox"
                aria-label={`La capa ${l.name} tiene muros`}
                checked={walls.has(l.i) && visible.has(l.i)}
                disabled={!visible.has(l.i)}
                onChange={(e) => setWalls(toggle(walls, l.i, e.target.checked))}
              />
            </span>
          </div>
        ))}
      </div>
      <p className="muted small">
        Se dibujan como fondo las capas que se ven, con la escala del fichero. Las capas de muros son las que se usan para buscar los muros; el resto de las que se ven
        (puertas, ventanas) solo para reconocer los huecos. Las cotas, los textos y las tramas no se dibujan.
        {visible.size && !wallCount ? ' Marca al menos una capa de muros para poder detectarlos.' : ''}
      </p>
    </Dialog>
  );
}

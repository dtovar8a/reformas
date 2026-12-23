// Pestaña Acabados: los acabados generales de la vivienda. El suelo y el techo de todas las
// estancias (menos las de uso Exterior) y el aspecto de todas las puertas. Cada estancia (sus
// acabados) y cada puerta, en Propiedades, puede cambiarlos.

import { CEILING_COLORS, FLOOR_ORDER, FLOORS } from '../model/finishes';
import { DOOR_DEFAULT } from '../model/doors';
import { setGeneral } from '../model/plan';
import type { FloorKind, GeneralFinish } from '../model/types';
import { useEditor } from '../state/editor';
import { Help } from '../ui/Help';
import { Swatches } from '../ui/Swatches';
import { DoorLookEditor } from './DoorLookEditor';

export function FinishesPanel() {
  return (
    <section className="panel-section">
      <h3 className="panel-title">Acabados generales</h3>
      <GeneralFinishEditor />
    </section>
  );
}

function GeneralFinishEditor() {
  const plan = useEditor((s) => s.doc.plan);
  const g = plan.general ?? {};
  const save = (patch: Partial<GeneralFinish>) => useEditor.getState().commitPlan((p) => setGeneral(p, { ...p.general, ...patch }));
  return (
    <div className="general-finish">
      <Help summary="Valen para todas las estancias y todas las puertas.">
        Salvo terrazas y balcones (uso Exterior). Lo que elijas en una estancia o en una puerta, en Propiedades, manda sobre esto: lo no elegido dice «Como en
        Acabados».
      </Help>
      <label className="field">
        <span className="field-label">Suelo</span>
        <select aria-label="Suelo general" value={g.floor ?? ''} onChange={(e) => save({ floor: (e.target.value || undefined) as FloorKind | undefined, floorColor: undefined })}>
          <option value="">Sin definir</option>
          {FLOOR_ORDER.map((k) => (
            <option key={k} value={k}>
              {FLOORS[k].label}
            </option>
          ))}
        </select>
      </label>
      {g.floor && (
        <Swatches
          label="Color del suelo general"
          colors={[{ label: FLOORS[g.floor].label, color: FLOORS[g.floor].color }]}
          value={g.floorColor ?? FLOORS[g.floor].color}
          onPick={(c) => save({ floorColor: c === FLOORS[g.floor!].color ? undefined : c })}
        />
      )}
      <div className="field">
        <span className="field-label">Color del techo</span>
        <div className="finish-row">
          <Swatches label="Color del techo general" colors={CEILING_COLORS} value={g.ceilingColor} onPick={(c) => save({ ceilingColor: c })} />
          {g.ceilingColor && (
            <button type="button" className="btn-link small" onClick={() => save({ ceilingColor: undefined })}>
              Sin pintar
            </button>
          )}
        </div>
      </div>
      <h4 className="panel-sub">Puertas</h4>
      <DoorLookEditor look={g.door} inherited={DOOR_DEFAULT} general={false} onChange={(door) => save({ door })} />
    </div>
  );
}

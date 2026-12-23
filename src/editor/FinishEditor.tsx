// Acabados de una estancia: suelo, pintura de las paredes, alicatado, color del techo y falso techo,
// con sus medidas.

import { CEILING_COLORS, finishAreas, FLOOR_ORDER, FLOORS, PAINT_COLORS, TILE_COLORS, TILE_HEIGHTS } from '../model/finishes';
import { num2 } from '../model/format';
import type { Room } from '../model/rooms';
import { ceilingHeight } from '../model/structure';
import type { FloorKind, Plan, RoomFinish } from '../model/types';
import { NumberField } from '../ui/NumberField';
import { Swatches } from '../ui/Swatches';

const m2 = (v: number) => `${num2(Math.round(v * 100) / 100)} m²`;

export function FinishEditor({ plan, room, save }: { plan: Plan; room: Room; save: (finish: RoomFinish) => void }) {
  // Lo de la estancia (lo que se edita); room.finish ya lleva lo de General para medir y dibujar.
  const f = (room.tagId ? plan.rooms[room.tagId]?.finish : null) ?? {};
  const g = room.use === 'exterior' ? undefined : plan.general;
  const set = (patch: Partial<RoomFinish>) => {
    const next: RoomFinish = { ...f, ...patch };
    for (const k of Object.keys(next) as (keyof RoomFinish)[]) if (next[k] === undefined || next[k] === '') delete next[k];
    save(next);
  };
  const areas = finishAreas(plan, room);
  const tile = f.tile ?? 0;
  return (
    <div className="finish-editor">
      <h4 className="panel-sub">Acabados</h4>
      <label className="field">
        <span className="field-label">Suelo</span>
        <select
          aria-label="Suelo"
          value={f.floor ?? ''}
          onChange={(e) => set({ floor: (e.target.value || undefined) as FloorKind | undefined, floorColor: undefined })}
        >
          <option value="">{g?.floor ? `Como en Acabados (${FLOORS[g.floor].label})` : 'Sin definir'}</option>
          {FLOOR_ORDER.map((k) => (
            <option key={k} value={k}>
              {FLOORS[k].label}
            </option>
          ))}
        </select>
      </label>
      {f.floor && (
        <Swatches
          label="Color del suelo"
          colors={[{ label: FLOORS[f.floor].label, color: FLOORS[f.floor].color }]}
          value={f.floorColor ?? FLOORS[f.floor].color}
          onPick={(c) => set({ floorColor: c === FLOORS[f.floor!].color ? undefined : c })}
        />
      )}
      <div className="field">
        <span className="field-label">Pintura de las paredes</span>
        <div className="finish-row">
          <Swatches label="Pintura" colors={PAINT_COLORS} value={f.paint} onPick={(c) => set({ paint: c })} />
          {f.paint && (
            <button type="button" className="btn-link small" onClick={() => set({ paint: undefined })}>
              Sin pintar
            </button>
          )}
        </div>
      </div>
      <label className="field">
        <span className="field-label">Alicatado</span>
        <select aria-label="Alicatado" value={tile} onChange={(e) => set({ tile: Number(e.target.value) || undefined, tileColor: Number(e.target.value) ? (f.tileColor ?? TILE_COLORS[0].color) : undefined })}>
          {TILE_HEIGHTS.map((h) => (
            <option key={h.value} value={h.value}>
              {h.label}
            </option>
          ))}
        </select>
      </label>
      {tile > 0 && <Swatches label="Color del alicatado" colors={TILE_COLORS} value={f.tileColor} onPick={(c) => set({ tileColor: c })} />}
      <div className="field">
        <span className="field-label">Color del techo</span>
        <div className="finish-row">
          <Swatches label="Color del techo" colors={CEILING_COLORS} value={f.ceilingColor ?? g?.ceilingColor} onPick={(c) => set({ ceilingColor: c })} />
          {f.ceilingColor && (
            <button type="button" className="btn-link small" onClick={() => set({ ceilingColor: undefined })}>
              {g?.ceilingColor ? 'Como en Acabados' : 'Sin pintar'}
            </button>
          )}
        </div>
        <span className="muted small">
          {!f.ceilingColor && g?.ceilingColor ? 'El de General. ' : ''}Se ve desde dentro: en la visita virtual y en el paseo.
        </span>
      </div>
      <label className="check">
        <input type="checkbox" checked={!!f.ceiling} onChange={(e) => set({ ceiling: e.target.checked ? Math.max(200, ceilingHeight(plan) - 10) : undefined })} />
        <span>Falso techo</span>
      </label>
      {f.ceiling && <NumberField label="Altura libre" unit="cm" min={150} max={ceilingHeight(plan)} value={f.ceiling} onCommit={(v) => set({ ceiling: v })} />}
      {(room.finish?.floor || f.paint || tile > 0 || f.ceiling || room.finish?.ceilingColor) && (
        <dl className="room-stats">
          {room.finish?.floor && (
            <>
              <dt>Suelo</dt>
              <dd>{m2(room.area)}</dd>
            </>
          )}
          {f.paint && (
            <>
              <dt>Pintura (paredes)</dt>
              <dd>{m2(areas.paint)}</dd>
            </>
          )}
          {room.finish?.ceilingColor && (
            <>
              <dt>Pintura (techo)</dt>
              <dd>{m2(room.area)}</dd>
            </>
          )}
          {tile > 0 && (
            <>
              <dt>Alicatado</dt>
              <dd>{m2(areas.tile)}</dd>
            </>
          )}
          {f.ceiling && (
            <>
              <dt>Falso techo</dt>
              <dd>{m2(room.area)}</dd>
            </>
          )}
          {areas.skirting > 0 && (
            <>
              <dt>Rodapié</dt>
              <dd>{num2(Math.round(areas.skirting * 100) / 100)} m</dd>
            </>
          )}
        </dl>
      )}
    </div>
  );
}

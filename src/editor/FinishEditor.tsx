// Acabados de una estancia: suelo, pintura de las paredes y alicatado, con sus medidas.

import { finishAreas, FLOOR_ORDER, FLOORS, PAINT_COLORS, TILE_COLORS, TILE_HEIGHTS } from '../model/finishes';
import { num2 } from '../model/format';
import type { Room } from '../model/rooms';
import type { FloorKind, Plan, RoomFinish } from '../model/types';

const m2 = (v: number) => `${num2(Math.round(v * 100) / 100)} m²`;

function Swatches({ colors, value, onPick, label }: { colors: { label: string; color: string }[]; value: string | undefined; onPick: (c: string) => void; label: string }) {
  const custom = value && !colors.some((c) => c.color === value) ? value : null;
  return (
    <div className="finish-swatches" role="radiogroup" aria-label={label}>
      {colors.map((c) => (
        <button key={c.color} type="button" role="radio" aria-checked={value === c.color} title={c.label} aria-label={c.label} style={{ background: c.color }} onClick={() => onPick(c.color)} />
      ))}
      <label className={`finish-custom ${custom ? 'is-on' : ''}`} title="Otro color" style={custom ? { background: custom } : undefined}>
        <input type="color" aria-label={`${label}: otro color`} value={value ?? '#ffffff'} onChange={(e) => onPick(e.target.value)} />
        <span aria-hidden="true">+</span>
      </label>
    </div>
  );
}

export function FinishEditor({ plan, room, save }: { plan: Plan; room: Room; save: (finish: RoomFinish) => void }) {
  const f = room.finish ?? {};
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
          <option value="">Sin definir</option>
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
      {(f.floor || f.paint || tile > 0) && (
        <dl className="room-stats">
          {f.floor && (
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
          {tile > 0 && (
            <>
              <dt>Alicatado</dt>
              <dd>{m2(areas.tile)}</dd>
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

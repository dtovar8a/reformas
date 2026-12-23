// Aspecto de una puerta: diseño y color de la hoja, manilla y su acabado. En cada puerta, lo que no se
// elige es «Como en Acabados»; en la pestaña Acabados, lo que no se elige es lo de serie.

import { DOOR_COLORS, DOOR_HANDLES, DOOR_STYLES, HANDLE_FINISHES, compactLook, type DoorLookFull } from '../model/doors';
import type { DoorLook } from '../model/types';
import { Swatches } from '../ui/Swatches';

export function DoorLookEditor({
  look,
  inherited,
  general,
  onChange,
  showStyle = true,
  sliding = false,
}: {
  /** Lo elegido aquí. */
  look: DoorLook | undefined;
  /** Lo que vale si aquí no se elige nada. */
  inherited: DoorLookFull;
  /** En una puerta, true: lo no elegido viene de Acabados; en Acabados, false: es lo de serie. */
  general: boolean;
  onChange: (look: DoorLook | undefined) => void;
  /** La doble exterior acristalada no tiene diseño que elegir. */
  showStyle?: boolean;
  /** Corredera o empotrada: las manillas y los pomos son uñeros. */
  sliding?: boolean;
}) {
  const own = look ?? {};
  const set = (patch: Partial<DoorLook>) => onChange(compactLook({ ...own, ...patch }));
  const from = general ? 'Como en Acabados' : 'De serie';
  const label = <T extends { id: string; label: string }>(list: T[], id: string) => list.find((x) => x.id === id)?.label ?? id;
  const style = own.style ?? inherited.style;
  const color = own.color ?? inherited.color;
  return (
    <div className="door-look">
      {showStyle && (
        <label className="field">
          <span className="field-label">Diseño</span>
          <select aria-label="Diseño de la puerta" value={own.style ?? ''} onChange={(e) => set({ style: (e.target.value || undefined) as DoorLook['style'] })}>
            <option value="">
              {from} ({label(DOOR_STYLES, inherited.style)})
            </option>
            {DOOR_STYLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <span className="muted small">{DOOR_STYLES.find((s) => s.id === style)?.hint}</span>
        </label>
      )}
      <div className="field">
        <span className="field-label">Color</span>
        <div className="finish-row">
          <Swatches label="Color de la puerta" colors={DOOR_COLORS} value={color} onPick={(c) => set({ color: c })} />
          {own.color && (
            <button type="button" className="btn-link small" onClick={() => set({ color: undefined })}>
              {general ? 'Como en Acabados' : 'El del tema'}
            </button>
          )}
        </div>
        {!color && <span className="muted small">Sin elegir: el color de las puertas del tema.</span>}
      </div>
      <label className="field">
        <span className="field-label">Manilla</span>
        <select aria-label="Manilla" value={own.handle ?? ''} onChange={(e) => set({ handle: (e.target.value || undefined) as DoorLook['handle'] })}>
          <option value="">
            {from} ({label(DOOR_HANDLES, inherited.handle)})
          </option>
          {DOOR_HANDLES.map((h) => (
            <option key={h.id} value={h.id}>
              {h.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field-label">Acabado de la manilla</span>
        <select aria-label="Acabado de la manilla" value={own.handleFinish ?? ''} onChange={(e) => set({ handleFinish: (e.target.value || undefined) as DoorLook['handleFinish'] })}>
          <option value="">
            {from} ({label(HANDLE_FINISHES, inherited.handleFinish)})
          </option>
          {HANDLE_FINISHES.map((h) => (
            <option key={h.id} value={h.id}>
              {h.label}
            </option>
          ))}
        </select>
      </label>
      {sliding && <p className="muted small">En las correderas, las manillas y los pomos se cambian por un uñero; en las empotradas, también el tirador.</p>}
    </div>
  );
}

// Rótulo del plano con la superficie útil y la construida; un clic abre el detalle en Superficies.

import { sqm } from '../model/format';
import { summarize, type Room } from '../model/rooms';
import { useEditor } from '../state/editor';

export function AreaBadge({ rooms, built }: { rooms: Room[]; built: number }) {
  if (!rooms.length) return null;
  const sum = summarize(rooms);
  return (
    <button
      type="button"
      className="area-badge"
      data-testid="area-badge"
      title="Ver el detalle en Superficies"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={() => useEditor.getState().setPanel('surfaces')}
    >
      <span className="area-badge-cell">
        <span className="area-badge-label">Útil</span>
        <strong data-testid="area-util">{sqm(sum.interior)}</strong>
      </span>
      <span className="area-badge-cell">
        <span className="area-badge-label">Construida</span>
        <strong data-testid="area-built">{sqm(built)}</strong>
      </span>
      <span className="area-badge-sub">
        {rooms.length} {rooms.length === 1 ? 'estancia' : 'estancias'}
        {sum.exterior > 0 && ` · exterior ${sqm(sum.exterior)}`}
      </span>
    </button>
  );
}

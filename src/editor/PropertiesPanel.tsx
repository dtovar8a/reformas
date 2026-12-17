// Panel de la selección: propiedades del muro, del hueco o del nudo seleccionado.

import { useState } from 'react';
import { add, mul } from '../model/geometry';
import { cm0, metres } from '../model/format';
import {
  canJoinAtNode,
  clampOffset,
  fitsOpening,
  joinAtNode,
  moveNodes,
  openingRange,
  setWallLength,
  splitWall,
  updateOpening,
  updateWalls,
  wallFrame,
  wallsAtNode,
} from '../model/plan';
import type { Id, OpeningKind, WallKind } from '../model/types';
import { DOOR_KINDS, OPENING_DEFAULTS, WALL_DEFAULTS, WINDOW_KINDS, isWindowKind } from '../model/types';
import { useEditor } from '../state/editor';
import { NumberField } from '../ui/NumberField';

export function PropertiesPanel() {
  const sel = useEditor((s) => s.selection);
  const plan = useEditor((s) => s.doc.plan);
  const total = sel.walls.length + sel.openings.length + sel.nodes.length;

  if (sel.openings.length === 1 && total === 1 && plan.openings[sel.openings[0]]) return <OpeningProps id={sel.openings[0]} />;
  if (sel.walls.length > 0 && sel.walls.length === total) return <WallProps ids={sel.walls} />;
  if (sel.nodes.length === 1 && total === 1 && plan.nodes[sel.nodes[0]]) return <NodeProps id={sel.nodes[0]} />;
  if (total > 0) {
    return (
      <section className="panel-section">
        <h3 className="panel-title">{total} elementos seleccionados</h3>
        <DeleteButton />
      </section>
    );
  }
  return <Help />;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function DeleteButton({ label = 'Eliminar' }: { label?: string }) {
  return (
    <button type="button" className="btn btn-danger-quiet" onClick={() => useEditor.getState().deleteSelection()}>
      {label}
    </button>
  );
}

function Help() {
  const plan = useEditor((s) => s.doc.plan);
  const walls = Object.keys(plan.walls).length;
  const ops = Object.values(plan.openings);
  const doors = ops.filter((o) => !isWindowKind(o.kind)).length;
  const windows = ops.length - doors;
  return (
    <section className="panel-section">
      <h3 className="panel-title">Nada seleccionado</h3>
      <p className="muted">
        {plural(walls, 'muro', 'muros')} · {plural(doors, 'puerta o paso', 'puertas y pasos')} · {plural(windows, 'ventana', 'ventanas')}
      </p>
      <h4 className="panel-sub">Atajos</h4>
      <dl className="shortcuts">
        <dt>V</dt>
        <dd>Seleccionar</dd>
        <dt>T</dt>
        <dd>Muro o tabique</dd>
        <dt>P</dt>
        <dd>Puerta</dd>
        <dt>N</dt>
        <dd>Ventana</dd>
        <dt>R</dt>
        <dd>Medir</dd>
        <dt>H o espacio</dt>
        <dd>Desplazar el plano</dd>
        <dt>C</dt>
        <dd>Mostrar u ocultar cotas</dd>
        <dt>F</dt>
        <dd>Encajar el plano en la pantalla</dd>
        <dt>Ctrl+Z / Ctrl+Y</dt>
        <dd>Deshacer / rehacer</dd>
        <dt>Ctrl+S</dt>
        <dd>Guardar versión</dd>
        <dt>Supr</dt>
        <dd>Borrar la selección</dd>
      </dl>
    </section>
  );
}

// ---------------------------------------------------------------------------

function WallProps({ ids }: { ids: Id[] }) {
  const plan = useEditor((s) => s.doc.plan);
  const wallThickness = useEditor((s) => s.wallThickness);
  const walls = ids.map((id) => plan.walls[id]).filter(Boolean);
  if (!walls.length) return null;
  const first = walls[0];
  const single = walls.length === 1;
  const same = <K extends 'kind' | 'thickness' | 'height'>(k: K) => walls.every((w) => w[k] === first[k]);
  const commit = useEditor.getState().commitPlan;
  const f = wallFrame(plan, first);

  return (
    <section className="panel-section">
      <h3 className="panel-title">{single ? 'Muro' : `${walls.length} muros`}</h3>
      <label className="field">
        <span className="field-label">Tipo</span>
        <select
          value={same('kind') ? first.kind : ''}
          onChange={(e) => {
            const kind = e.target.value as WallKind;
            commit((p) => updateWalls(p, ids, { kind, thickness: wallThickness[kind] }));
          }}
        >
          {!same('kind') && <option value="">Varios</option>}
          {(Object.keys(WALL_DEFAULTS) as WallKind[]).map((k) => (
            <option key={k} value={k}>
              {WALL_DEFAULTS[k].label}
            </option>
          ))}
        </select>
      </label>
      <div className="field-row">
        <NumberField label="Grosor" unit="cm" min={1} max={200} value={first.thickness} onCommit={(v) => commit((p) => updateWalls(p, ids, { thickness: v }))} />
        <NumberField label="Altura" unit="cm" min={10} max={1000} value={first.height} onCommit={(v) => commit((p) => updateWalls(p, ids, { height: v }))} />
      </div>
      {single && (
        <NumberField label="Longitud (eje)" unit="cm" min={1} max={100000} value={Math.round(f.length * 10) / 10} onCommit={(v) => commit((p) => setWallLength(p, first.id, v))} />
      )}
      {!same('thickness') && <p className="muted small">Los muros tienen grosores distintos; el campo muestra el del primero.</p>}
      <div className="btn-row">
        {single && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              let nodeId: Id | null = null;
              commit((p) => {
                const [np, nid] = splitWall(p, first.id, add(f.a, mul(f.u, f.length / 2)));
                nodeId = nid;
                return np;
              });
              if (nodeId) useEditor.getState().select({ nodes: [nodeId] });
            }}
          >
            Partir en dos
          </button>
        )}
        <DeleteButton />
      </div>
      {single && <p className="muted small">Doble clic sobre el muro para partirlo en un punto concreto. Al arrastrarlo, se mueve en perpendicular y los muros unidos se estiran.</p>}
    </section>
  );
}

// ---------------------------------------------------------------------------

function OpeningProps({ id }: { id: Id }) {
  const plan = useEditor((s) => s.doc.plan);
  const [error, setError] = useState<string | null>(null);
  const o = plan.openings[id];
  const wall = plan.walls[o.wallId];
  const f = wallFrame(plan, wall);
  const [s, e] = openingRange(o);
  const commit = useEditor.getState().commitPlan;
  const isWindow = isWindowKind(o.kind);
  const tryUpdate = (offset: number, width: number) => {
    if (!fitsOpening(plan, wall.id, offset, width, id)) {
      setError(width > f.length ? 'No cabe en el muro.' : 'Se montaría sobre otro hueco o se saldría del muro.');
      return;
    }
    setError(null);
    commit((p) => updateOpening(p, id, { offset, width }));
  };

  return (
    <section className="panel-section">
      <h3 className="panel-title">{isWindow ? 'Ventana' : o.kind === 'paso' ? 'Paso' : 'Puerta'}</h3>
      <label className="field">
        <span className="field-label">Tipo</span>
        <select
          value={o.kind}
          onChange={(ev) => {
            const kind = ev.target.value as OpeningKind;
            const d = OPENING_DEFAULTS[kind];
            commit((p) => updateOpening(p, id, { kind, sill: d.sill, head: d.head, entry: isWindowKind(kind) || kind === 'paso' ? false : o.entry }));
          }}
        >
          <optgroup label="Puertas">
            {DOOR_KINDS.map((k) => (
              <option key={k} value={k}>
                {OPENING_DEFAULTS[k].label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Ventanas">
            {WINDOW_KINDS.map((k) => (
              <option key={k} value={k}>
                {OPENING_DEFAULTS[k].label}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <NumberField label="Ancho" unit="cm" min={10} max={2000} value={o.width} onCommit={(w) => tryUpdate(clampOffset(f.length, w, o.offset), w)} />
      <div className="field-row">
        <NumberField label="Desde el inicio" unit="cm" min={0} max={f.length} value={Math.round(s * 10) / 10} onCommit={(v) => tryUpdate(v + o.width / 2, o.width)} />
        <NumberField label="Hasta el final" unit="cm" min={0} max={f.length} value={Math.round((f.length - e) * 10) / 10} onCommit={(v) => tryUpdate(f.length - v - o.width / 2, o.width)} />
      </div>
      <div className="field-row">
        {isWindow && <NumberField label="Antepecho" unit="cm" min={0} max={o.head - 1} value={o.sill} onCommit={(v) => commit((p) => updateOpening(p, id, { sill: v }))} />}
        <NumberField label="Altura del dintel" unit="cm" min={o.sill + 1} max={wall.height} value={o.head} onCommit={(v) => commit((p) => updateOpening(p, id, { head: v }))} />
      </div>
      {error && <p className="error small">{error}</p>}
      {(o.kind === 'abatible' || o.kind === 'corredera') && (
        <label className="check">
          <input type="checkbox" checked={!!o.entry} onChange={(ev) => commit((p) => updateOpening(p, id, { entry: ev.target.checked }))} />
          Puerta de entrada a la vivienda
        </label>
      )}
      <div className="btn-row">
        {o.kind !== 'paso' && !isWindow && (
          <button type="button" className="btn" onClick={() => commit((p) => updateOpening(p, id, { hinge: o.hinge === 'a' ? 'b' : 'a' }))}>
            {o.kind === 'abatible' ? 'Cambiar bisagras de lado' : 'Recoger hacia el otro lado'}
          </button>
        )}
        {(o.kind === 'abatible' || o.kind === 'corredera') && (
          <button type="button" className="btn" onClick={() => commit((p) => updateOpening(p, id, { side: o.side === 1 ? -1 : 1 }))}>
            {o.kind === 'abatible' ? 'Abrir hacia el otro lado' : 'Pasar la hoja al otro lado'}
          </button>
        )}
        <DeleteButton />
      </div>
      <p className="muted small">Arrastra el hueco para deslizarlo por el muro. Muro de {metres(f.length)} m.</p>
    </section>
  );
}

// ---------------------------------------------------------------------------

function NodeProps({ id }: { id: Id }) {
  const plan = useEditor((s) => s.doc.plan);
  const n = plan.nodes[id];
  const count = wallsAtNode(plan, id).length;
  const commit = useEditor.getState().commitPlan;
  const joinable = canJoinAtNode(plan, id);
  return (
    <section className="panel-section">
      <h3 className="panel-title">Nudo</h3>
      <p className="muted">
        Une {count} {count === 1 ? 'muro' : 'muros'}. Arrástralo para moverlo; si lo sueltas sobre otro nudo, se unen.
      </p>
      <div className="field-row">
        <NumberField label="X" unit="cm" value={Math.round(n.x * 10) / 10} onCommit={(v) => commit((p) => moveNodes(p, { [id]: { x: v, y: n.y } }))} />
        <NumberField label="Y" unit="cm" value={Math.round(n.y * 10) / 10} onCommit={(v) => commit((p) => moveNodes(p, { [id]: { x: n.x, y: v } }))} />
      </div>
      <div className="btn-row">
        {joinable && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              commit((p) => joinAtNode(p, id));
              useEditor.getState().select({});
            }}
          >
            Unir los dos muros en uno
          </button>
        )}
        <DeleteButton label={`Eliminar nudo y ${count === 1 ? 'su muro' : `sus ${cm0(count)} muros`}`} />
      </div>
    </section>
  );
}

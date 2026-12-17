// Panel de la selección: propiedades del muro, del hueco, del nudo o de la estancia seleccionada.

import { useEffect, useRef, useState } from 'react';
import { add, mul } from '../model/geometry';
import { cm0, metres, num2 } from '../model/format';
import {
  canJoinAtNode,
  clampOffset,
  deleteItems,
  fitsOpening,
  joinAtNode,
  moveNodes,
  openingRange,
  openingsOfWall,
  removeRoomTags,
  setWallLength,
  splitWall,
  updateOpening,
  updateWalls,
  upsertRoomTag,
  wallFrame,
  wallsAtNode,
} from '../model/plan';
import { detectRooms, roomAt, type Room } from '../model/rooms';
import { rotateFurniture, templateOf, updateFurniture } from '../model/furniture';
import { catalogItem } from '../furniture/catalog';
import type { Id, OpeningKind, RoomUse, WallKind, RoomFinish, Fixture, FixtureKind } from '../model/types';
import { DOOR_KINDS, DOUBLE_EXTERIOR, OPENING_DEFAULTS, ROOM_NAMES, ROOM_USES, ROOM_USE_ORDER, WALL_DEFAULTS, WINDOW_KINDS, isSeparator, isWindowKind, useForName } from '../model/types';
import { FinishEditor } from './FinishEditor';
import { FIXTURE_GROUPS, FIXTURE_ORDER, FIXTURES } from '../model/fixtures';
import { useEditor } from '../state/editor';
import { NumberField } from '../ui/NumberField';
import { FOCUS_ROOM_NAME } from './Canvas';

export function PropertiesPanel() {
  const sel = useEditor((s) => s.selection);
  const plan = useEditor((s) => s.doc.plan);
  const total = sel.walls.length + sel.openings.length + sel.nodes.length + sel.furniture.length + sel.fixtures.length;
  const room = total === 0 && sel.room ? roomAt(plan, sel.room) : null;
  if (room) return <RoomProps room={room} />;
  if (sel.furniture.length === 1 && total === 1 && plan.furniture[sel.furniture[0]]) return <FurnitureProps id={sel.furniture[0]} />;
  if (sel.furniture.length > 1 && sel.furniture.length === total) return <FurnitureGroupProps ids={sel.furniture} />;
  if (sel.fixtures.length === 1 && total === 1 && plan.fixtures[sel.fixtures[0]]) return <FixtureProps id={sel.fixtures[0]} />;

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
  const all = Object.values(plan.walls);
  const walls = all.filter((w) => !isSeparator(w)).length;
  const seps = all.length - walls;
  const ops = Object.values(plan.openings);
  const doors = ops.filter((o) => !isWindowKind(o.kind)).length;
  const windows = ops.length - doors;
  const rooms = detectRooms(plan).rooms.length;
  const furniture = Object.keys(plan.furniture).length;
  const fixtures = Object.keys(plan.fixtures).length;
  return (
    <section className="panel-section">
      <h3 className="panel-title">Nada seleccionado</h3>
      <p className="muted">
        {plural(walls, 'muro', 'muros')}
        {seps > 0 && ` · ${plural(seps, 'separación', 'separaciones')}`} · {plural(doors, 'puerta o paso', 'puertas y pasos')} · {plural(windows, 'ventana', 'ventanas')} ·{' '}
        {plural(rooms, 'estancia', 'estancias')} · {plural(furniture, 'mueble', 'muebles')}
        {fixtures > 0 && ` · ${plural(fixtures, 'punto de instalación', 'puntos de instalación')}`}
      </p>
      <p className="muted small">Haz clic dentro de una estancia para ponerle nombre y uso, o doble clic para escribir el nombre directamente.</p>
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
        <dt>M</dt>
        <dd>Muebles (catálogo)</dd>
        <dt>I</dt>
        <dd>Instalaciones (enchufes, luces, agua…)</dd>
        <dt>G · Mayús+G</dt>
        <dd>Girar el mueble 90°</dd>
        <dt>Ctrl+D</dt>
        <dd>Duplicar los muebles seleccionados</dd>
        <dt>R</dt>
        <dd>Medir</dd>
        <dt>H o espacio</dt>
        <dd>Desplazar el plano</dd>
        <dt>C</dt>
        <dd>Mostrar u ocultar cotas</dd>
        <dt>E</dt>
        <dd>Mostrar u ocultar estancias</dd>
        <dt>A</dt>
        <dd>Comprobaciones (avisos orientativos)</dd>
        <dt>O</dt>
        <dd>Ver las obras respecto a una versión</dd>
        <dt>F</dt>
        <dd>Encajar el plano en la pantalla</dd>
        <dt>Ctrl+Z / Ctrl+Y</dt>
        <dd>Deshacer / rehacer</dd>
        <dt>Ctrl+S</dt>
        <dd>Guardar versión</dd>
        <dt>Ctrl+P</dt>
        <dd>Exportar el plano (imprimir, PDF o PNG)</dd>
        <dt>Supr</dt>
        <dd>Borrar la selección</dd>
        <dt>Espacio · ← → · Esc</dt>
        <dd>En la visita virtual (3D): pausa, estancia anterior o siguiente, salir</dd>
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
  const allSeparators = walls.every(isSeparator);

  return (
    <section className="panel-section">
      <h3 className="panel-title">{single ? (allSeparators ? 'Separación' : 'Muro') : `${walls.length} muros`}</h3>
      <label className="field">
        <span className="field-label">Tipo</span>
        <select
          value={same('kind') ? first.kind : ''}
          onChange={(e) => {
            const kind = e.target.value as WallKind;
            commit((p) => {
              const next = updateWalls(p, ids, { kind, thickness: wallThickness[kind] || WALL_DEFAULTS[kind].thickness });
              // Una separación no tiene muro donde poner puertas ni ventanas.
              return kind === 'separacion' ? deleteItems(next, { openings: ids.flatMap((id) => openingsOfWall(next, id).map((o) => o.id)) }) : next;
            });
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
      {!allSeparators && (
        <div className="field-row">
          <NumberField label="Grosor" unit="cm" min={1} max={200} value={first.thickness} onCommit={(v) => commit((p) => updateWalls(p, ids, { thickness: v }))} />
          <NumberField label="Altura" unit="cm" min={10} max={1000} value={first.height} onCommit={(v) => commit((p) => updateWalls(p, ids, { height: v }))} />
        </div>
      )}
      {allSeparators && (
        <p className="muted small">
          Una separación divide dos estancias sin muro (por ejemplo, el salón y una cocina abierta). No resta superficie, no admite puertas ni ventanas y no cuenta
          como obra.
        </p>
      )}
      {single && (
        <NumberField label="Longitud (eje)" unit="cm" min={1} max={100000} value={Math.round(f.length * 10) / 10} onCommit={(v) => commit((p) => setWallLength(p, first.id, v))} />
      )}
      {!allSeparators && !same('thickness') && <p className="muted small">Los muros tienen grosores distintos; el campo muestra el del primero.</p>}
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
            commit((p) =>
              updateOpening(p, id, { kind, sill: d.sill, head: d.head, entry: isWindowKind(kind) || kind === 'paso' ? false : o.entry, exterior: undefined }),
            );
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
      {o.kind === 'doble' && (
        <div className="seg seg-block" role="group" aria-label="Puerta doble">
          {([false, true] as const).map((ext) => (
            <button
              key={String(ext)}
              type="button"
              aria-pressed={!!o.exterior === ext}
              title={ext ? 'A terraza o balcón: acristalada' : undefined}
              onClick={() => {
                if (!!o.exterior === ext) return;
                // El dintel cambia con el tipo si sigue en su medida de siempre.
                const from = ext ? OPENING_DEFAULTS.doble.head : DOUBLE_EXTERIOR.head;
                const to = ext ? DOUBLE_EXTERIOR.head : OPENING_DEFAULTS.doble.head;
                commit((p) => updateOpening(p, id, { exterior: ext || undefined, head: o.head === from ? Math.min(to, wall.height) : o.head, entry: ext ? false : o.entry }));
              }}
            >
              {ext ? 'Exterior' : 'Interior'}
            </button>
          ))}
        </div>
      )}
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
      {(o.kind === 'abatible' || o.kind === 'corredera' || (o.kind === 'doble' && !o.exterior)) && (
        <label className="check">
          <input type="checkbox" checked={!!o.entry} onChange={(ev) => commit((p) => updateOpening(p, id, { entry: ev.target.checked }))} />
          Puerta de entrada a la vivienda
        </label>
      )}
      <div className="btn-row">
        {o.kind !== 'paso' && o.kind !== 'doble' && !isWindow && (
          <button type="button" className="btn" onClick={() => commit((p) => updateOpening(p, id, { hinge: o.hinge === 'a' ? 'b' : 'a' }))}>
            {o.kind === 'abatible' ? 'Cambiar bisagras de lado' : 'Recoger hacia el otro lado'}
          </button>
        )}
        {(o.kind === 'abatible' || o.kind === 'doble' || o.kind === 'corredera') && (
          <button type="button" className="btn" onClick={() => commit((p) => updateOpening(p, id, { side: o.side === 1 ? -1 : 1 }))}>
            {o.kind === 'corredera' ? 'Pasar la hoja al otro lado' : 'Abrir hacia el otro lado'}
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

// ---------------------------------------------------------------------------

function RoomProps({ room }: { room: Room }) {
  const plan = useEditor((s) => s.doc.plan);
  const commit = useEditor.getState().commitPlan;
  const tag = room.tagId ? plan.rooms[room.tagId] : null;
  const [name, setName] = useState(room.name);
  const inputRef = useRef<HTMLInputElement>(null);

  // El campo se pone al día si cambia la estancia o se deshace.
  useEffect(() => setName(room.name), [room.name, room.key]);
  useEffect(() => {
    const focus = () => {
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener(FOCUS_ROOM_NAME, focus);
    return () => window.removeEventListener(FOCUS_ROOM_NAME, focus);
  }, []);

  /** Cambia la etiqueta de la estancia, creándola en el sitio del nombre si no la tiene. */
  const save = (patch: { name?: string; use?: RoomUse | null; finish?: RoomFinish }) => {
    commit((p) => upsertRoomTag(p, { ...(tag ? { id: tag.id } : { x: Math.round(room.labelAt.x), y: Math.round(room.labelAt.y) }), ...patch })[0]);
  };

  const commitName = () => {
    const next = name.trim();
    if (next === room.name) return;
    // El uso sigue al nombre mientras no se haya elegido otro a mano.
    const auto = room.use === null || room.use === useForName(room.name);
    const use = auto ? (useForName(next) ?? room.use) : room.use;
    save({ name: next, use });
  };

  return (
    <section className="panel-section">
      <h3 className="panel-title">Estancia</h3>
      <label className="field">
        <span className="field-label">Nombre</span>
        <input
          ref={inputRef}
          type="text"
          list="room-names"
          value={name}
          placeholder="Sin nombre"
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commitName();
              (e.target as HTMLInputElement).blur();
            } else if (e.key === 'Escape') {
              setName(room.name);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <datalist id="room-names">
          {ROOM_NAMES.map(([n]) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      </label>
      <div className="field">
        <span className="field-label">Uso</span>
        <div className="use-grid" role="radiogroup" aria-label="Uso">
          {ROOM_USE_ORDER.map((u) => (
            <button
              key={u}
              type="button"
              role="radio"
              aria-checked={room.use === u}
              className={`use-option ${room.use === u ? 'is-on' : ''}`}
              title={ROOM_USES[u].hint}
              onClick={() => save({ use: room.use === u ? null : u })}
            >
              <i className={`swatch zone-${u}`} aria-hidden="true" />
              {ROOM_USES[u].label}
            </button>
          ))}
        </div>
      </div>
      <FinishEditor plan={plan} room={room} save={(finish) => save({ finish })} />
      <h4 className="panel-sub">Medidas</h4>
      <dl className="room-stats">
        <dt>Superficie útil</dt>
        <dd className="room-stat-main">{num2(Math.round(room.area * 100) / 100)} m²</dd>
        <dt>Hasta los ejes de los muros</dt>
        <dd>{num2(Math.round(room.axisArea * 100) / 100)} m²</dd>
        <dt>Perímetro útil</dt>
        <dd>{metres(room.perimeter)} m</dd>
      </dl>
      {room.extraTags.length > 0 && (
        <div className="warn-box small">
          <p>
            En esta estancia hay {room.extraTags.length === 1 ? 'otro nombre' : `otros ${room.extraTags.length} nombres`} (
            {room.extraTags.map((id) => plan.rooms[id]?.name || 'sin nombre').join(', ')}). Suele pasar al quitar el tabique que las separaba.
          </p>
          <button type="button" className="btn" onClick={() => commit((p) => removeRoomTags(p, room.extraTags))}>
            Quedarse solo con «{room.name || 'sin nombre'}»
          </button>
        </div>
      )}
      <div className="btn-row">{tag && <DeleteButton label="Quitar nombre y uso" />}</div>
      <p className="muted small">
        Arrastra el nombre para moverlo dentro de la estancia. Para dividirla sin muro (salón y cocina abiertos), dibuja una separación: muro de tipo Separación.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------

function FixtureProps({ id }: { id: Id }) {
  const plan = useEditor((s) => s.doc.plan);
  const commit = useEditor.getState().commitPlan;
  const f = plan.fixtures[id];
  const def = FIXTURES[f.kind];
  const update = (patch: Partial<Fixture>) => commit((p) => ({ ...p, fixtures: { ...p.fixtures, [id]: { ...p.fixtures[id], ...patch } } }));
  return (
    <section className="panel-section">
      <h3 className="panel-title">Instalación</h3>
      <label className="field">
        <span className="field-label">Tipo</span>
        <select
          aria-label="Tipo"
          value={f.kind}
          onChange={(e) => {
            const kind = e.target.value as FixtureKind;
            // La altura sigue al tipo si no se había cambiado.
            update({ kind, height: f.height === def.height ? FIXTURES[kind].height : f.height });
          }}
        >
          {FIXTURE_GROUPS.map((g) => (
            <optgroup key={g} label={g}>
              {FIXTURE_ORDER.filter((k) => FIXTURES[k].group === g).map((k) => (
                <option key={k} value={k}>
                  {FIXTURES[k].label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {def.mount !== 'suelo' && <NumberField label={def.mount === 'techo' ? 'Altura (techo)' : 'Altura desde el suelo'} unit="cm" min={0} max={400} value={f.height} onCommit={(v) => update({ height: v })} />}
      <div className="btn-row">
        <DeleteButton />
      </div>
      <p className="muted small">Arrástrala para moverla: las de pared se vuelven a pegar a la pared (Mayús, sin imán).</p>
    </section>
  );
}

function FurnitureProps({ id }: { id: Id }) {
  const plan = useEditor((s) => s.doc.plan);
  const commit = useEditor.getState().commitPlan;
  const f = plan.furniture[id];
  const item = catalogItem(f.type);
  const [label, setLabel] = useState(f.label);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    setLabel(f.label);
    setSaved(null);
  }, [f.label, id]);
  const set = (patch: Parameters<typeof updateFurniture>[2]) => commit((p) => updateFurniture(p, [id], patch));
  const commitLabel = () => {
    if (label.trim() !== f.label) set({ label: label.trim() });
  };
  const save = async () => {
    try {
      await useEditor.getState().addMyFurniture(templateOf(f));
      setSaved(`Guardado en mis muebles como «${f.label || item.name}».`);
    } catch (e) {
      setSaved(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="panel-section">
      {f.label && <span className="eyebrow">{item.name}</span>}
      <h3 className="panel-title">{f.label || item.name}</h3>
      <label className="field">
        <span className="field-label">Nombre propio</span>
        <input
          type="text"
          value={label}
          placeholder={item.name}
          maxLength={60}
          onChange={(e) => setLabel(e.target.value)}
          onBlur={commitLabel}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
      </label>
      <div className="field-row">
        <NumberField label="Ancho" unit="cm" min={1} max={2000} value={f.width} onCommit={(v) => set({ width: v })} />
        <NumberField label="Fondo" unit="cm" min={1} max={2000} value={f.depth} onCommit={(v) => set({ depth: v })} />
      </div>
      <div className="field-row">
        <NumberField label="Alto" unit="cm" min={1} max={500} value={f.height} onCommit={(v) => set({ height: v })} />
        <NumberField label="Desde el suelo" unit="cm" min={0} max={400} value={f.elevation} onCommit={(v) => set({ elevation: v })} />
      </div>
      <NumberField label="Giro" unit="°" min={-360} max={360} value={Math.round(f.rotation * 10) / 10} onCommit={(v) => set({ rotation: v })} />
      <div className="btn-row">
        <button type="button" className="btn" title="G (Mayús+G al revés)" onClick={() => commit((p) => rotateFurniture(p, [id], 90))}>
          Girar 90°
        </button>
        <button type="button" className="btn" onClick={() => set({ mirror: !f.mirror })}>
          Reflejar
        </button>
        <button type="button" className="btn" title="Ctrl+D" onClick={() => useEditor.getState().duplicateSelection()}>
          Duplicar
        </button>
      </div>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => void save()}>
          Guardar en mis muebles
        </button>
        <DeleteButton />
      </div>
      {saved && <p className="muted small">{saved}</p>}
      <p className="muted small">Arrástralo para moverlo: se pega a las paredes y a los muebles de al lado (Mayús, sin imán). El círculo de delante lo gira de 15 en 15°.</p>
    </section>
  );
}

function FurnitureGroupProps({ ids }: { ids: Id[] }) {
  const commit = useEditor.getState().commitPlan;
  return (
    <section className="panel-section">
      <h3 className="panel-title">{ids.length} muebles</h3>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => commit((p) => rotateFurniture(p, ids, 90))}>
          Girar 90°
        </button>
        <button type="button" className="btn" onClick={() => useEditor.getState().duplicateSelection()}>
          Duplicar
        </button>
        <DeleteButton />
      </div>
      <p className="muted small">Arrástralos para moverlos juntos. Cada uno gira sobre su propio centro.</p>
    </section>
  );
}

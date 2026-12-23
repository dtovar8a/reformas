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
  kept,
  lengthEnd,
  moveNodes,
  nodeFreedom,
  openingRange,
  openingsOfWall,
  removeRoomTags,
  setWallLength,
  splitWall,
  updateOpening,
  updateWalls,
  upsertRoomTag,
  wallFrame,
  wallPinned,
  wallsAtNode,
} from '../model/plan';
import { allLocked, lockableOf, lockCount, lockLabel, setLocked, type Lockable } from '../model/locks';
import { detectRooms, roomAt, windowInside, type Room } from '../model/rooms';
import { rotateFurniture, templateOf, updateFurniture } from '../model/furniture';
import { groupMembers, groupOf, groupsIn, mirrorGroup, removeFromGroup, renameGroup, rotateGroup, selectedGroup } from '../model/groups';
import { catalogItem, ceilingElevation, optionOf } from '../furniture/catalog';
import { figureModel, lookOf, snapFigure } from '../furniture/figures';
import {
  CLOTH_COLORS,
  FIGURE_DEFAULTS,
  FIGURE_NAMES,
  FIGURE_POSES,
  FIGURE_TYPES,
  FUR_COLORS,
  figureKind,
  garments,
  HAIR_COLORS,
  isFemale,
  isPet,
  OUTFITS,
  poseLabel,
  SKIN_TONES,
  type FigureKind,
} from '../model/figures';
import { Swatches } from '../ui/Swatches';
import type { Id, Plan, OpeningKind, RoomUse, WallKind, RoomFinish, Fixture, FixtureKind, Structure, StructureKind, DownpipeUse, FigureLook } from '../model/types';
import { STRUCTURE_KINDS } from '../model/types';
import { areaInside, ceilingHeight, DOWNPIPE_BOX, DOWNPIPE_USES, onFloor, STRUCTURES, structureWords } from '../model/structure';
import { IconLock } from '../ui/icons';
import { normDeg } from '../model/furniture';
import { DOOR_KINDS, DOUBLE_EXTERIOR, OPENING_DEFAULTS, ROOM_NAMES, ROOM_USES, ROOM_USE_ORDER, WALL_DEFAULTS, WINDOW_KINDS, isSeparator, isWindowKind, useForName } from '../model/types';
import { FinishEditor } from './FinishEditor';
import { DoorLookEditor } from './DoorLookEditor';
import { WindowEditor } from './WindowEditor';
import { doorLook, hasLeaf, isSliding, takesGeneral } from '../model/doors';
import { FIXTURE_GROUPS, FIXTURE_ORDER, FIXTURES } from '../model/fixtures';
import { useEditor } from '../state/editor';
import { alignedRot, isAligned } from '../state/viewMath';
import { NumberField } from '../ui/NumberField';
import { FOCUS_ROOM_NAME } from './Canvas';

export function PropertiesPanel() {
  const sel = useEditor((s) => s.selection);
  const plan = useEditor((s) => s.doc.plan);
  const total = sel.walls.length + sel.openings.length + sel.nodes.length + sel.furniture.length + sel.fixtures.length + sel.structure.length;
  const room = total === 0 && sel.room ? roomAt(plan, sel.room) : null;
  if (room) return <RoomProps room={room} />;
  if (sel.furniture.length === 1 && total === 1 && plan.furniture[sel.furniture[0]]) {
    const id = sel.furniture[0];
    return figureKind(plan.furniture[id].type) ? <FigureProps id={id} /> : <FurnitureProps id={id} />;
  }
  if (sel.furniture.length > 1 && sel.furniture.length === total) {
    const g = selectedGroup(plan, sel.furniture);
    return g ? <GroupProps gid={g.id} /> : <MultiFurnitureProps ids={sel.furniture} />;
  }
  if (sel.fixtures.length === 1 && total === 1 && plan.fixtures[sel.fixtures[0]]) return <FixtureProps id={sel.fixtures[0]} />;
  if (sel.structure.length === 1 && total === 1 && plan.structure[sel.structure[0]]) return <StructureProps id={sel.structure[0]} />;

  if (sel.openings.length === 1 && total === 1 && plan.openings[sel.openings[0]]) return <OpeningProps id={sel.openings[0]} />;
  if (sel.walls.length > 0 && sel.walls.length === total) return <WallProps ids={sel.walls} />;
  if (sel.nodes.length === 1 && total === 1 && plan.nodes[sel.nodes[0]]) return <NodeProps id={sel.nodes[0]} />;
  if (total > 0) {
    const l = lockableOf(plan, sel);
    const k = kept(plan, sel);
    const stuck = k.walls.length + k.nodes.length + k.openings.length + k.structure.length;
    return (
      <section className="panel-section">
        <h3 className="panel-title">{total} elementos seleccionados</h3>
        {lockCount(l) > 0 && <LockCheck locked={allLocked(plan, l)} items={l} label={lockLabel(l)} />}
        <DeleteButton disabled={stuck === total} />
      </section>
    );
  }
  return <Help />;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function DeleteButton({ label = 'Eliminar', disabled = false }: { label?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      className="btn btn-danger-quiet"
      disabled={disabled}
      title={disabled ? 'Elemento bloqueado: quítale «Bloquear» para borrarlo' : undefined}
      onClick={() => useEditor.getState().deleteSelection()}
    >
      {label}
    </button>
  );
}

/** Lo que se bloquea con una casilla: solo de un tipo. */
const only = (key: keyof Lockable, ids: Id[]): Lockable => ({ structure: [], walls: [], openings: [], [key]: ids });

/** «Bloquear»: lo bloqueado (estructura, muros, ventanas) no se mueve, ni gira, ni cambia de medidas, ni se borra. */
function LockCheck({ items, locked, label = 'Bloquear' }: { items: Lockable; locked: boolean; label?: string }) {
  return (
    <label className="check lock-check">
      <input type="checkbox" checked={locked} onChange={(ev) => useEditor.getState().commitPlan((p) => setLocked(p, items, ev.target.checked))} />
      <IconLock />
      <span>{label}</span>
    </label>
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
  const figures = Object.values(plan.furniture).filter((f) => figureKind(f.type)).length;
  const furniture = Object.keys(plan.furniture).length - figures;
  const fixtures = Object.keys(plan.fixtures).length;
  const structure = Object.keys(plan.structure).length;
  const lockedCount =
    Object.values(plan.structure).filter((e) => e.locked).length + all.filter((w) => w.locked).length + ops.filter((o) => o.locked).length;
  const groups = Object.keys(plan.groups).length;
  return (
    <section className="panel-section">
      <h3 className="panel-title">Nada seleccionado</h3>
      <p className="muted">
        {plural(walls, 'muro', 'muros')}
        {seps > 0 && ` · ${plural(seps, 'separación', 'separaciones')}`} · {plural(doors, 'puerta o paso', 'puertas y pasos')} · {plural(windows, 'ventana', 'ventanas')} ·{' '}
        {plural(rooms, 'estancia', 'estancias')} · {plural(furniture, 'mueble', 'muebles')}
        {figures > 0 && ` · ${plural(figures, 'habitante', 'habitantes')}`}
        {groups > 0 && ` · ${plural(groups, 'grupo', 'grupos')}`}
        {fixtures > 0 && ` · ${plural(fixtures, 'punto de instalación', 'puntos de instalación')}`}
        {structure > 0 && ` · ${plural(structure, 'elemento de estructura', 'elementos de estructura')}`}
        {lockedCount > 0 && ` · ${plural(lockedCount, 'elemento bloqueado', 'elementos bloqueados')}`}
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
        <dt>S</dt>
        <dd>Estructura (pilares, vigas, bajantes, patinillos)</dd>
        <dt>G · Mayús+G</dt>
        <dd>Girar el mueble, el grupo o el pilar 90°</dd>
        <dt>Ctrl+D</dt>
        <dd>Duplicar los muebles seleccionados</dd>
        <dt>Ctrl+G</dt>
        <dd>Agrupar los muebles seleccionados</dd>
        <dt>Ctrl+Mayús+G</dt>
        <dd>Desagrupar</dd>
        <dt>Doble clic</dt>
        <dd>Un solo elemento de un grupo (o Ctrl+clic)</dd>
        <dt>Ctrl+Mayús+L</dt>
        <dd>Bloquear o desbloquear lo seleccionado (estructura, muros y ventanas)</dd>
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
        <dt>&lt; · &gt;</dt>
        <dd>Girar la vista 90° a la izquierda o a la derecha (el plano no cambia)</dd>
        <dt>Mayús + rueda</dt>
        <dd>Girar la vista poco a poco</dd>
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
  const viewRot = useEditor((s) => s.view.rot);
  const walls = ids.map((id) => plan.walls[id]).filter(Boolean);
  if (!walls.length) return null;
  const first = walls[0];
  const single = walls.length === 1;
  const same = <K extends 'kind' | 'thickness' | 'height'>(k: K) => walls.every((w) => w[k] === first[k]);
  const commit = useEditor.getState().commitPlan;
  const f = wallFrame(plan, first);
  const allSeparators = walls.every(isSeparator);
  const lockable = only('walls', walls.map((w) => w.id));
  const locked = walls.every((w) => w.locked);
  const anyLocked = walls.some((w) => w.locked);
  // Con una ventana bloqueada, el muro tampoco se mueve ni se borra (sus medidas sí cambian).
  const pinned = walls.filter((w) => wallPinned(plan, w));
  const lockedWindows = walls.some((w) => openingsOfWall(plan, w.id).some((o) => o.locked));
  const attached = single && !pinned.length && (nodeFreedom(plan, first.a).kind === 'fixed' || nodeFreedom(plan, first.b).kind === 'fixed');
  // Un muro en diagonal se puede ver recto girando la vista (el plano no cambia).
  const wallDeg = (Math.atan2(f.u.y, f.u.x) * 180) / Math.PI;

  return (
    <section className="panel-section">
      {locked && (
        <span className="eyebrow eyebrow-lock">
          <IconLock size={12} /> {single ? (allSeparators ? 'Bloqueada' : 'Bloqueado') : 'Bloqueados'}
        </span>
      )}
      <h3 className="panel-title">{single ? (allSeparators ? 'Separación' : 'Muro') : `${walls.length} muros`}</h3>
      <LockCheck items={lockable} locked={locked} label={single ? 'Bloquear' : lockLabel(lockable)} />
      <fieldset className="fieldset-plain" disabled={anyLocked}>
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
              // Una separación no tiene huecos: no vale si alguno está bloqueado.
              <option key={k} value={k} disabled={k === 'separacion' && lockedWindows}>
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
      </fieldset>
      {allSeparators && (
        <p className="muted small">
          Una separación divide dos estancias sin muro (por ejemplo, el salón y una cocina abierta). No resta superficie, no admite puertas ni ventanas y no cuenta
          como obra.
        </p>
      )}
      {single && (
        <NumberField
          label="Longitud (eje)"
          unit="cm"
          min={1}
          max={100000}
          value={Math.round(f.length * 10) / 10}
          disabled={!lengthEnd(plan, first)}
          onCommit={(v) => commit((p) => setWallLength(p, first.id, v))}
        />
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
        {single && !isAligned(wallDeg, viewRot) && (
          <button
            type="button"
            className="btn"
            title="Gira la vista 2D para ver este muro recto en pantalla. El plano no cambia."
            onClick={() => useEditor.getState().setViewRotation(alignedRot(wallDeg, viewRot))}
          >
            Alinear la vista
          </button>
        )}
        <DeleteButton disabled={pinned.length === walls.length} />
      </div>
      {locked ? (
        <p className="muted small">
          {single ? `Bloquead${allSeparators ? 'a' : 'o'}: no se mueve (ni sus nudos), ni cambia de medidas, ni se borra` : 'Bloqueados: no se mueven (ni sus nudos), ni cambian de medidas, ni se borran'}. Quítale «Bloquear» (o pulsa Ctrl+Mayús+L) para
          cambiar{single ? (allSeparators ? 'la' : 'lo') : 'los'}. Lo que acaba en {single ? (allSeparators ? 'la separación' : 'el muro') : 'ellos'} se sigue moviendo: su punta se desliza a lo largo.
        </p>
      ) : anyLocked ? (
        <p className="muted small">Hay alguno bloqueado: no cambian sus medidas, y el bloqueado no se mueve ni se borra.</p>
      ) : pinned.length ? (
        <p className="muted small">{single ? 'Tiene una ventana bloqueada: el muro no se mueve ni se borra.' : 'Alguno tiene una ventana bloqueada: ese no se mueve ni se borra.'}</p>
      ) : attached ? (
        <p className="muted small">
          Está unido a la punta de un muro bloqueado: no se arrastra{lengthEnd(plan, first) ? ', y su longitud cambia por el otro extremo' : ' ni cambia de longitud'}.
        </p>
      ) : (
        single && <p className="muted small">Doble clic sobre el muro para partirlo en un punto concreto. Al arrastrarlo, se mueve en perpendicular y los muros unidos se estiran. «Bloquear» lo deja fijo.</p>
      )}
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
  const locked = isWindow && !!o.locked;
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
      {locked && (
        <span className="eyebrow eyebrow-lock">
          <IconLock size={12} /> Bloqueada
        </span>
      )}
      <h3 className="panel-title">{isWindow ? 'Ventana' : o.kind === 'paso' ? 'Paso' : 'Puerta'}</h3>
      {isWindow && <LockCheck items={only('openings', [id])} locked={locked} />}
      <fieldset className="fieldset-plain" disabled={locked}>
        <label className="field">
          <span className="field-label">Tipo</span>
          <select
            value={o.kind}
            onChange={(ev) => {
              const kind = ev.target.value as OpeningKind;
              const d = OPENING_DEFAULTS[kind];
              // Al pasar a puerta, fuera lo de las ventanas (hojas, persiana, lado).
              const noWindow = isWindowKind(kind) ? {} : { windowType: undefined, leaves: undefined, shutter: undefined, inside: undefined, locked: undefined };
              commit((p) =>
                updateOpening(p, id, { kind, sill: d.sill, head: d.head, entry: isWindowKind(kind) || kind === 'paso' ? false : o.entry, exterior: undefined, ...noWindow }),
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
      </fieldset>
      {error && <p className="error small">{error}</p>}
      {isWindow && (
        <>
          <h4 className="panel-sub">Apertura y persiana</h4>
          <WindowEditor o={o} onChange={(patch) => commit((p) => updateOpening(p, id, patch))} />
        </>
      )}
      {(o.kind === 'abatible' || o.kind === 'corredera' || (o.kind === 'doble' && !o.exterior)) && (
        <label className="check">
          <input type="checkbox" checked={!!o.entry} onChange={(ev) => commit((p) => updateOpening(p, id, { entry: ev.target.checked }))} />
          Puerta de entrada a la vivienda
        </label>
      )}
      {hasLeaf(o.kind) && (
        <>
          <div className="field">
            <span className="field-label">Posición</span>
            <div className="seg seg-tight" role="group" aria-label="Posición de la puerta">
              {(
                [
                  [undefined, 'Abierta'],
                  ['entreabierta', 'Entreabierta'],
                  ['cerrada', 'Cerrada'],
                ] as const
              ).map(([pos, text]) => (
                <button key={text} type="button" aria-pressed={o.position === pos} onClick={() => commit((p) => updateOpening(p, id, { position: pos }))}>
                  {text}
                </button>
              ))}
            </div>
          </div>
          <h4 className="panel-sub">Aspecto de la puerta</h4>
          <DoorLookEditor
            look={o.look}
            inherited={doorLook(plan, { ...o, look: undefined })}
            general={takesGeneral(o)}
            showStyle={!(o.kind === 'doble' && o.exterior)}
            sliding={isSliding(o.kind)}
            onChange={(look) => commit((p) => updateOpening(p, id, { look }))}
          />
        </>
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
        {isWindow && (
          <button
            type="button"
            className="btn"
            title="Las hojas abren hacia dentro y la persiana va por fuera: cambia cuál es cada lado"
            onClick={() => commit((p) => updateOpening(p, id, { inside: windowInside(p, p.openings[id]) === 1 ? -1 : 1 }))}
          >
            Dar la vuelta
          </button>
        )}
        <DeleteButton disabled={locked} />
      </div>
      <p className="muted small">
        {locked
          ? 'Bloqueada: no se mueve, ni cambia de medidas, ni se borra, y su muro tampoco se mueve. Quítale «Bloquear» (o pulsa Ctrl+Mayús+L) para cambiarla.'
          : 'Arrastra el hueco para deslizarlo por el muro.'}{' '}
        Muro de {metres(f.length)} m.
        {isWindow && !locked && ' «Bloquear» la deja fija.'}
        {isWindow && ' Las hojas abren hacia dentro (sale de las estancias; «Dar la vuelta» lo cambia). La persiana va metida en la ventana: el cajón arriba, dentro del hueco, y las lamas por fuera.'}
        {hasLeaf(o.kind) && takesGeneral(o) && ' Lo que no elijas aquí sale de Superficies › General.'}
      </p>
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
  // De un muro bloqueado: no se mueve, o solo se desliza a lo largo del muro.
  const freedom = nodeFreedom(plan, id).kind;
  return (
    <section className="panel-section">
      <h3 className="panel-title">Nudo</h3>
      <p className="muted">
        Une {count} {count === 1 ? 'muro' : 'muros'}.{' '}
        {freedom === 'fixed'
          ? 'Es de un muro bloqueado: no se mueve ni se borra.'
          : freedom === 'slide'
            ? 'Está en un muro bloqueado: solo se desliza a lo largo de él, sin pasar por sus huecos, y no se borra.'
            : 'Arrástralo para moverlo; si lo sueltas sobre otro nudo, se unen.'}
      </p>
      <div className="field-row">
        <NumberField label="X" unit="cm" value={Math.round(n.x * 10) / 10} disabled={freedom === 'fixed'} onCommit={(v) => commit((p) => moveNodes(p, { [id]: { x: v, y: n.y } }))} />
        <NumberField label="Y" unit="cm" value={Math.round(n.y * 10) / 10} disabled={freedom === 'fixed'} onCommit={(v) => commit((p) => moveNodes(p, { [id]: { x: n.x, y: v } }))} />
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
        <DeleteButton label={`Eliminar nudo y ${count === 1 ? 'su muro' : `sus ${cm0(count)} muros`}`} disabled={freedom !== 'free'} />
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

function StructureProps({ id }: { id: Id }) {
  const plan = useEditor((s) => s.doc.plan);
  const commit = useEditor.getState().commitPlan;
  const e = plan.structure[id];
  const update = (patch: Partial<Structure>) =>
    commit((p) => {
      const next: Structure = { ...p.structure[id], ...patch };
      for (const k of Object.keys(next) as (keyof Structure)[]) if (next[k] === undefined) delete next[k];
      return { ...p, structure: { ...p.structure, [id]: next } };
    });
  const changeKind = (kind: StructureKind) => {
    const round = kind === 'pilar-redondo' || kind === 'bajante';
    const d = STRUCTURES[kind];
    // Las medidas siguen si tienen sentido en el tipo nuevo; si no, las suyas.
    const keep = (e.kind === 'viga') === (kind === 'viga') && (e.kind === 'bajante') === (kind === 'bajante');
    update({
      kind,
      width: keep ? e.width : d.width,
      depth: round ? (keep ? e.width : d.width) : keep ? e.depth : d.depth,
      drop: kind === 'viga' ? (e.drop ?? d.drop) : undefined,
      use: kind === 'bajante' ? (e.use ?? 'fecales') : undefined,
      box: kind === 'bajante' ? e.box : undefined,
    });
  };
  const H = ceilingHeight(plan);
  // Lo que resta a las estancias: la huella dentro de cada una.
  const taken = onFloor(e) ? detectRooms(plan).rooms.reduce((sum, r) => sum + areaInside(e, r.inner), 0) / 10000 : 0;
  const locked = !!e.locked;
  const words = structureWords(e);
  const it = words.done('lo');
  return (
    <section className="panel-section">
      {locked && (
        <span className="eyebrow eyebrow-lock">
          <IconLock size={12} /> {words.done('Bloqueado')}
        </span>
      )}
      <h3 className="panel-title">{STRUCTURES[e.kind].label}</h3>
      <LockCheck items={only('structure', [id])} locked={locked} />
      <fieldset className="fieldset-plain" disabled={locked}>
        <label className="field">
          <span className="field-label">Tipo</span>
          <select aria-label="Tipo" value={e.kind} onChange={(ev) => changeKind(ev.target.value as StructureKind)}>
            {STRUCTURE_KINDS.map((k) => (
              <option key={k} value={k}>
                {STRUCTURES[k].label}
              </option>
            ))}
          </select>
        </label>
        {(e.kind === 'pilar' || e.kind === 'patinillo') && (
          <>
            <NumberField label="Ancho" unit="cm" min={5} max={300} value={e.width} onCommit={(v) => update({ width: v })} />
            <NumberField label="Fondo" unit="cm" min={5} max={300} value={e.depth} onCommit={(v) => update({ depth: v })} />
          </>
        )}
        {e.kind === 'pilar-redondo' && <NumberField label="Diámetro" unit="cm" min={5} max={200} value={e.width} onCommit={(v) => update({ width: v, depth: v })} />}
        {e.kind === 'viga' && (
          <>
            <NumberField label="Largo" unit="cm" min={10} max={3000} value={e.width} onCommit={(v) => update({ width: v })} />
            <NumberField label="Ancho" unit="cm" min={5} max={200} value={e.depth} onCommit={(v) => update({ depth: v })} />
            <NumberField label="Canto (lo que cuelga)" unit="cm" min={1} max={H - 100} value={e.drop ?? 30} onCommit={(v) => update({ drop: v })} />
          </>
        )}
        {e.kind === 'bajante' && (
          <>
            <div className="field">
              <span className="field-label">Uso</span>
              <div className="seg" role="group" aria-label="Uso de la bajante">
                {(Object.keys(DOWNPIPE_USES) as DownpipeUse[]).map((u) => (
                  <button key={u} type="button" aria-pressed={(e.use ?? 'fecales') === u} onClick={() => update({ use: u })}>
                    {DOWNPIPE_USES[u].label}
                  </button>
                ))}
              </div>
            </div>
            <NumberField label="Diámetro" unit="cm" min={3} max={50} value={e.width} onCommit={(v) => update({ width: v, depth: v, ...(e.box ? { box: Math.max(e.box, v) } : {}) })} />
            <label className="check">
              <input type="checkbox" checked={!!e.box} onChange={(ev) => update({ box: ev.target.checked ? Math.max(DOWNPIPE_BOX, e.width) : undefined })} />
              <span>Forrada con placa de yeso</span>
            </label>
            {e.box && <NumberField label="Lado de la caja" unit="cm" min={e.width} max={100} value={e.box} onCommit={(v) => update({ box: Math.max(v, e.width) })} />}
          </>
        )}
        {e.kind !== 'pilar-redondo' && !(e.kind === 'bajante' && !e.box) && (
          <NumberField label="Giro" unit="°" min={-360} max={360} value={Math.round(e.rotation * 10) / 10} onCommit={(v) => update({ rotation: normDeg(v) })} />
        )}
      </fieldset>
      <dl className="room-stats">
        {e.kind === 'viga' ? (
          <>
            <dt>Cara de abajo</dt>
            <dd>a {cm0(H - (e.drop ?? 30))} cm del suelo</dd>
          </>
        ) : (
          <>
            <dt>Altura</dt>
            <dd>de suelo a techo ({cm0(H)} cm)</dd>
            <dt>Resta a la superficie útil</dt>
            <dd>{num2(Math.round(taken * 1000) / 1000)} m²</dd>
          </>
        )}
      </dl>
      <div className="btn-row">
        <DeleteButton disabled={locked} />
      </div>
      <p className="muted small">
        {locked
          ? `${words.done('Bloqueado')}: no se mueve, ni gira, ni cambia de medidas, ni se borra. Quítale «Bloquear» (o pulsa Ctrl+Mayús+L) para cambiar${it}.${e.kind === 'viga' ? ' Los muebles de debajo se cogen sin que estorbe.' : ''}`
          : e.kind === 'viga'
            ? 'Arrástrala para moverla. Cuelga del techo: en 3D se ve en la visita y el paseo, y avisa si baja más que una puerta o una ventana. «Bloquear» la deja fija.'
            : 'Arrástralo para moverlo: se pega a los muros y a los rincones (Mayús, sin imán). G lo gira 90°. «Bloquear» lo deja fijo.'}
      </p>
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
  // Lo del techo sigue pegado al techo: su alto es lo que cuelga, y la altura desde el suelo sale sola.
  const onCeiling = !!item.ceiling;
  const fromFloor = onCeiling ? ceilingElevation(plan, f, f.height) : f.elevation;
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
      <GroupMemberNote id={id} />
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
        <NumberField label={onCeiling ? 'Cuelga' : 'Alto'} unit="cm" min={0.5} max={500} value={f.height} onCommit={(v) => set(onCeiling ? { height: v, elevation: ceilingElevation(plan, f, v) } : { height: v })} />
        <NumberField label="Desde el suelo" unit="cm" min={0} max={400} value={fromFloor} disabled={onCeiling} onCommit={(v) => set({ elevation: v })} />
      </div>
      {item.sizes && (
        <div className="field">
          <span className="field-label">Tamaño</span>
          <div className="seg seg-tight" role="group" aria-label="Tamaño">
            {item.sizes.map((z) => (
              <button
                key={z.label}
                type="button"
                aria-pressed={Math.abs(f.width - z.w) < 0.5 && Math.abs(f.height - z.h) < 0.5 && (z.d === undefined || Math.abs(f.depth - z.d) < 0.5)}
                // Lo del techo sigue pegado al techo; lo demás deja el centro a la misma altura.
                onClick={() =>
                  set({
                    width: z.w,
                    height: z.h,
                    ...(z.d !== undefined ? { depth: z.d } : {}),
                    elevation: onCeiling ? ceilingElevation(plan, f, z.h) : Math.max(0, Math.round(f.elevation + (f.height - z.h) / 2)),
                  })
                }
              >
                {z.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {item.options?.map((o) => (
        <label key={o.key} className="field">
          <span className="field-label">{o.label}</span>
          <select
            aria-label={o.label}
            value={optionOf(item, f, o.key)}
            onChange={(e) => {
              // Lo de serie no se guarda: sin opciones elegidas, el mueble queda como venía.
              const next = { ...f.options, [o.key]: e.target.value };
              if (e.target.value === o.values[0].id) delete next[o.key];
              set({ options: Object.keys(next).length ? next : undefined });
            }}
          >
            {o.values.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      {item.info && <p className="muted small">{item.info(f.width, f.depth, f.height)}</p>}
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
      <p className="muted small">
        {onCeiling
          ? 'Va en el techo (o en el falso techo) y lo sigue aunque cambie: para bajarlo, cambia lo que cuelga. Arrástralo para moverlo: se alinea con las otras luces del techo (Mayús, sin imán). En 3D se ve en la visita y el paseo.'
          : 'Arrástralo para moverlo: se pega a las paredes y a los muebles de al lado (Mayús, sin imán). El círculo de delante lo gira de 15 en 15°.'}
      </p>
    </section>
  );
}

const PEOPLE: FigureKind[] = ['hombre', 'mujer', 'nino', 'nina'];
const PETS: FigureKind[] = ['perro', 'gato'];

/** Persona o mascota: quién es, su postura, el pelo, la piel y la ropa con sus colores. */
function FigureProps({ id }: { id: Id }) {
  const plan = useEditor((s) => s.doc.plan);
  const commit = useEditor.getState().commitPlan;
  const f = plan.furniture[id];
  const kind = figureKind(f.type)!;
  const look = lookOf(kind, f);
  const pet = isPet(kind);
  const [label, setLabel] = useState(f.label);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    setLabel(f.label);
    setSaved(null);
  }, [f.label, id]);
  const commitLabel = () => {
    if (label.trim() !== f.label) commit((p) => updateFurniture(p, [id], { label: label.trim() }));
  };
  /** Cambia el aspecto (o quién es) y lo vuelve a encajar: sentado en su plaza, tumbado en su cama. */
  const change = (patch: Partial<FigureLook>, to: FigureKind = kind) =>
    commit((p) => {
      const cur = p.furniture[id];
      if (!cur) return p;
      const base = lookOf(kind, cur);
      const next = { ...base, ...patch };
      // Entre personas y mascotas el pelo no vale: el del catálogo.
      if (isPet(to) !== isPet(kind)) next.hair = FIGURE_DEFAULTS[to].hair;
      const type = FIGURE_TYPES[to];
      const sn = snapFigure(p, { ...cur, type, figure: next }, { x: cur.x, y: cur.y }, { tol: 60 });
      return updateFurniture(p, [id], { type, ...sn });
    });
  const save = async () => {
    try {
      // Se guarda de pie: al colocarlo se sienta o se tumba donde toque.
      const standing: FigureLook = { ...look, pose: 'pie' };
      delete standing.lift;
      const m = figureModel(kind, standing);
      await useEditor.getState().addMyFurniture({ ...templateOf(f), figure: standing, width: Math.round(m.width), depth: Math.round(m.depth), height: Math.round(m.height), elevation: 0, mirror: false });
      setSaved(`Guardado en mis muebles como «${f.label || FIGURE_NAMES[kind]}».`);
    } catch (e) {
      setSaved(e instanceof Error ? e.message : String(e));
    }
  };
  const g = garments(kind, look.outfit);
  const name = FIGURE_NAMES[kind];
  const seated = look.pose === 'sentado' && f.elevation > 0;
  const lying = look.pose === 'tumbado' && f.elevation > 0;

  return (
    <section className="panel-section">
      {f.label && <span className="eyebrow">{name}</span>}
      <h3 className="panel-title">{f.label || name}</h3>
      <GroupMemberNote id={id} />
      <label className="field">
        <span className="field-label">Nombre propio</span>
        <input
          type="text"
          value={label}
          placeholder={pet ? 'Toby, Luna…' : 'Ana, Pablo…'}
          maxLength={60}
          onChange={(e) => setLabel(e.target.value)}
          onBlur={commitLabel}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
      </label>
      <label className="field">
        <span className="field-label">Quién</span>
        <select aria-label="Quién" value={kind} onChange={(e) => change({}, e.target.value as FigureKind)}>
          <optgroup label="Personas">
            {PEOPLE.map((k) => (
              <option key={k} value={k}>
                {FIGURE_NAMES[k]}
              </option>
            ))}
          </optgroup>
          <optgroup label="Mascotas">
            {PETS.map((k) => (
              <option key={k} value={k}>
                {FIGURE_NAMES[k]}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <div className="field">
        <span className="field-label">Postura</span>
        <div className="seg" role="group" aria-label="Postura">
          {FIGURE_POSES.map((p) => (
            <button key={p} type="button" aria-pressed={look.pose === p} onClick={() => change({ pose: p })}>
              {poseLabel(p, kind)}
            </button>
          ))}
        </div>
      </div>
      {pet ? (
        <div className="field">
          <span className="field-label">Pelaje</span>
          <Swatches label="Pelaje" colors={FUR_COLORS} value={look.hair} onPick={(c) => change({ hair: c })} />
        </div>
      ) : (
        <>
          <div className="field">
            <span className="field-label">Pelo</span>
            <Swatches label="Pelo" colors={HAIR_COLORS} value={look.hair} onPick={(c) => change({ hair: c })} />
          </div>
          <div className="field">
            <span className="field-label">Piel</span>
            <Swatches label="Piel" colors={SKIN_TONES} value={look.skin} onPick={(c) => change({ skin: c })} />
          </div>
          <div className="field">
            <span className="field-label">Ropa</span>
            <div className="seg seg-tight" role="group" aria-label="Ropa">
              {OUTFITS.map((o) => (
                <button key={o.id} type="button" aria-pressed={look.outfit === o.id} onClick={() => change({ outfit: o.id })}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="field-label">{g.top}</span>
            <Swatches label={`Color: ${g.top.toLowerCase()}`} colors={CLOTH_COLORS} value={look.top} onPick={(c) => change({ top: c })} />
          </div>
          {g.bottom && (
            <div className="field">
              <span className="field-label">{g.bottom}</span>
              <Swatches label={`Color: ${g.bottom.toLowerCase()}`} colors={CLOTH_COLORS} value={look.bottom} onPick={(c) => change({ bottom: c })} />
            </div>
          )}
        </>
      )}
      <NumberField label="Giro" unit="°" min={-360} max={360} value={Math.round(f.rotation * 10) / 10} onCommit={(v) => commit((p) => updateFurniture(p, [id], { rotation: v }))} />
      <div className="btn-row">
        <button type="button" className="btn" title="G (Mayús+G al revés)" onClick={() => commit((p) => rotateFurniture(p, [id], 90))}>
          Girar 90°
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
      <p className="muted small">
        {seated
          ? `${isFemale(kind) ? 'Sentada' : 'Sentado'} a ${Math.round(f.elevation)} cm del suelo. `
          : lying
            ? `${isFemale(kind) ? 'Tumbada' : 'Tumbado'} a ${Math.round(f.elevation)} cm del suelo. `
            : pet && f.elevation > 0
              ? `Subido a ${Math.round(f.elevation)} cm del suelo. `
              : ''}
        {pet
          ? 'Arrástralo para moverlo: se sube al sofá o a la cama donde lo sueltes (Mayús, en el suelo).'
          : 'Arrástrala para moverla. Sentada, se pone en la plaza del sofá, el sillón o la silla donde la sueltes; tumbada, en la cama o a lo largo del sofá; si no, en el suelo (Mayús, sin encajar).'}
      </p>
    </section>
  );
}

/** «3 muebles y 2 habitantes». */
function countPieces(plan: Plan, ids: Id[]): string {
  const people = ids.filter((id) => plan.furniture[id] && figureKind(plan.furniture[id].type)).length;
  const things = ids.length - people;
  const parts = [things ? plural(things, 'mueble', 'muebles') : '', people ? plural(people, 'habitante', 'habitantes') : ''].filter(Boolean);
  return parts.join(' y ');
}

/** Varios muebles sueltos (o de varios grupos): moverlos, girarlos o agruparlos. */
function MultiFurnitureProps({ ids }: { ids: Id[] }) {
  const plan = useEditor((s) => s.doc.plan);
  const commit = useEditor.getState().commitPlan;
  const gids = groupsIn(plan, ids);
  return (
    <section className="panel-section">
      <h3 className="panel-title">{countPieces(plan, ids)}</h3>
      <div className="btn-row">
        <button type="button" className="btn btn-primary" title="Ctrl+G" onClick={() => useEditor.getState().groupSelection()}>
          Agrupar
        </button>
        {gids.length > 0 && (
          <button type="button" className="btn" title="Ctrl+Mayús+G" onClick={() => useEditor.getState().ungroupSelection()}>
            Desagrupar
          </button>
        )}
      </div>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => commit((p) => rotateFurniture(p, ids, 90))}>
          Girar 90°
        </button>
        <button type="button" className="btn" onClick={() => useEditor.getState().duplicateSelection()}>
          Duplicar
        </button>
        <DeleteButton />
      </div>
      <p className="muted small">
        Arrástralos para moverlos juntos; cada uno gira sobre su propio centro. <strong>Agrupar</strong> (Ctrl+G) los convierte en un conjunto: un clic lo
        selecciona entero, se mueve con imán y gira alrededor de su centro.
        {gids.length > 0 ? ' Los grupos que haya entre ellos se juntan en uno.' : ''}
      </p>
    </section>
  );
}

/** Un grupo cogido entero: su nombre, su giro y lo que se puede hacer con él. */
function GroupProps({ gid }: { gid: Id }) {
  const plan = useEditor((s) => s.doc.plan);
  const commit = useEditor.getState().commitPlan;
  const g = plan.groups[gid];
  const [name, setName] = useState(g?.name ?? '');
  useEffect(() => setName(g?.name ?? ''), [g?.name, gid]);
  if (!g) return null;
  const ids = groupMembers(plan, gid);
  const commitName = () => {
    if (name.trim() !== g.name) commit((p) => renameGroup(p, gid, name));
  };
  return (
    <section className="panel-section">
      <span className="eyebrow">Grupo · {countPieces(plan, ids)}</span>
      <h3 className="panel-title">{g.name || 'Grupo'}</h3>
      <label className="field">
        <span className="field-label">Nombre del grupo</span>
        <input
          type="text"
          value={name}
          placeholder="Dormitorio, comedor, baño…"
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
      </label>
      <NumberField
        label="Giro"
        unit="°"
        min={-360}
        max={360}
        value={Math.round(g.rotation * 10) / 10}
        onCommit={(v) => commit((p) => (p.groups[gid] ? rotateGroup(p, gid, v - p.groups[gid].rotation) : p))}
      />
      <div className="btn-row">
        <button type="button" className="btn" title="G (Mayús+G al revés)" onClick={() => commit((p) => rotateGroup(p, gid, 90))}>
          Girar 90°
        </button>
        <button type="button" className="btn" title="De izquierda a derecha" onClick={() => commit((p) => mirrorGroup(p, gid))}>
          Reflejar
        </button>
        <button type="button" className="btn" title="Ctrl+D" onClick={() => useEditor.getState().duplicateSelection()}>
          Duplicar
        </button>
      </div>
      <div className="btn-row">
        <button type="button" className="btn" title="Ctrl+Mayús+G" onClick={() => useEditor.getState().ungroupSelection()}>
          Desagrupar
        </button>
        <DeleteButton label="Eliminar el grupo" />
      </div>
      <div className="field">
        <span className="field-label">Elementos</span>
        <ul className="group-members">
          {ids.map((id) => {
            const m = plan.furniture[id];
            return (
              <li key={id}>
                <button type="button" className="btn-link" title="Seleccionarlo solo" onClick={() => useEditor.getState().select({ furniture: [id] })}>
                  {m.label || catalogItem(m.type).name}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="muted small">
        Arrástralo para moverlo entero: se pega a las paredes como un mueble (Mayús, sin imán). El círculo de delante lo gira alrededor de su centro (G, de 90 en
        90°). Doble clic o Ctrl+clic en un elemento lo selecciona solo, para moverlo o cambiarlo dentro del grupo.
      </p>
    </section>
  );
}

/** En un elemento de un grupo seleccionado solo: de qué grupo es, volver al grupo o sacarlo de él. */
function GroupMemberNote({ id }: { id: Id }) {
  const plan = useEditor((s) => s.doc.plan);
  const g = groupOf(plan, id);
  if (!g) return null;
  const st = useEditor.getState();
  return (
    <div className="group-note">
      <span className="small">
        Forma parte del grupo <strong>{g.name || 'Grupo'}</strong>.
      </span>
      <div className="btn-row">
        <button type="button" className="btn btn-small" onClick={() => st.select({ furniture: groupMembers(plan, g.id) })}>
          Seleccionar el grupo
        </button>
        <button type="button" className="btn btn-small" onClick={() => st.commitPlan((p) => removeFromGroup(p, [id]))}>
          Sacar del grupo
        </button>
      </div>
    </div>
  );
}

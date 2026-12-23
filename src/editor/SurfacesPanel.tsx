// Pestaña Medidas: superficies útil y construida, reparto por uso, lista de estancias, presupuesto y
// comparación entre versiones.

import { useMemo, useState } from 'react';
import { diffWallsCached } from '../model/diff';
import { metres, num2, sqm } from '../model/format';
import { removeRoomTags } from '../model/plan';
import { detectRooms, summarize, type AreaSummary } from '../model/rooms';
import type { Plan, RoomUse } from '../model/types';
import { ROOM_USES, ROOM_USE_ORDER } from '../model/types';
import { refVersion, useEditor, versionPlan } from '../state/editor';
import { Dialog } from '../ui/Dialog';
import { Help } from '../ui/Help';

const m2 = (v: number) => `${num2(Math.round(v * 100) / 100)} m²`;

/** Usos del reparto, en orden, con "sin uso" al final. El exterior va aparte. */
const USE_ROWS: (RoomUse | 'none')[] = [...ROOM_USE_ORDER.filter((u) => u !== 'exterior'), 'none'];
const useLabel = (u: RoomUse | 'none') => (u === 'none' ? 'Sin uso' : ROOM_USES[u].label);

export function SurfacesPanel() {
  const plan = useEditor((s) => s.doc.plan);
  const versions = useEditor((s) => s.versions);
  const { rooms, orphanTags, built } = detectRooms(plan);
  const sum = summarize(rooms);
  const [compare, setCompare] = useState(false);
  const order = (u: RoomUse | null) => (u ? ROOM_USE_ORDER.indexOf(u) : 99);
  const sorted = [...rooms].sort((a, b) => order(a.use) - order(b.use) || b.area - a.area);

  return (
    <section className="panel-section">
      <h3 className="panel-title">Medidas</h3>
      {rooms.length === 0 ? (
        <p className="muted">Todavía no hay estancias. Aparecen solas en cuanto los muros (o las separaciones) cierran un recinto.</p>
      ) : (
        <>
          <div className="surface-total">
            <div className="surface-pair">
              <div>
                <span className="muted small">Superficie útil</span>
                <strong>{sqm(sum.interior)}</strong>
              </div>
              <div>
                <span className="muted small">Construida</span>
                <strong>{sqm(built)}</strong>
              </div>
            </div>
            <span className="muted small">
              {rooms.length} {rooms.length === 1 ? 'estancia' : 'estancias'} · muros {sqm(Math.max(0, built - sum.interior))}
              {sum.exterior > 0 && ` · exterior ${sqm(sum.exterior)}`}
            </span>
          </div>
          <Help summary="La útil se mide por dentro de los muros; la construida los incluye.">
            La útil no cuenta muros, tabiques ni pilares. La construida suma lo que ocupan todos los muros, los de fuera hasta su cara exterior. Las terrazas y balcones
            (uso Exterior) van aparte.
          </Help>
          <table className="surface-table">
            <tbody>
              {USE_ROWS.filter((u) => sum.byUse[u] > 0).map((u) => (
                <tr key={u}>
                  <th scope="row">
                    <i className={`swatch zone-${u}`} aria-hidden="true" />
                    {useLabel(u)}
                  </th>
                  <td>{m2(sum.byUse[u])}</td>
                  <td className="muted">{sum.interior > 0 ? `${Math.round((sum.byUse[u] / sum.interior) * 100)} %` : ''}</td>
                </tr>
              ))}
              {sum.exterior > 0 && (
                <tr className="is-ext">
                  <th scope="row">
                    <i className="swatch zone-exterior" aria-hidden="true" />
                    {useLabel('exterior')}
                  </th>
                  <td>{m2(sum.exterior)}</td>
                  <td className="muted">aparte</td>
                </tr>
              )}
            </tbody>
          </table>
          <h4 className="panel-sub">Estancias</h4>
          <ul className="room-list">
            {sorted.map((r) => (
              <li key={r.key}>
                <button type="button" onClick={() => useEditor.getState().select({ room: r.labelAt })}>
                  <i className={`swatch zone-${r.use ?? 'none'}`} aria-hidden="true" />
                  <span className={r.name ? '' : 'muted'}>{r.name || 'Sin nombre'}</span>
                  <span className="room-list-area">{m2(r.area)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {orphanTags.length > 0 && (
        <div className="warn-box small">
          <p>
            {orphanTags.length === 1 ? 'Hay un nombre' : `Hay ${orphanTags.length} nombres`} fuera de las estancias (
            {orphanTags.map((id) => plan.rooms[id]?.name || 'sin nombre').join(', ')}), marcados con «?» en el plano. Vuelven a su sitio si se cierra el recinto,
            o puedes arrastrarlos a otra estancia.
          </p>
          <button type="button" className="btn" onClick={() => useEditor.getState().commitPlan((p) => removeRoomTags(p, orphanTags))}>
            Eliminarlos
          </button>
        </div>
      )}
      <div className="btn-col">
        <button type="button" className="btn" onClick={() => useEditor.getState().setDialog('budget')}>
          Mediciones y presupuesto…
        </button>
        <button type="button" className="btn" disabled={versions.length === 0} onClick={() => setCompare(true)}>
          Comparar versiones…
        </button>
      </div>
      {versions.length === 0 && <p className="muted small">Guarda alguna versión para poder comparar superficies y obras.</p>}
      {compare && <CompareDialog onClose={() => setCompare(false)} />}
    </section>
  );
}

interface Column {
  key: string;
  title: string;
  sub: string;
  plan: Plan;
  sum: AreaSummary;
  built: number;
}

function CompareDialog({ onClose }: { onClose: () => void }) {
  const versions = useEditor((s) => s.versions);
  const draft = useEditor((s) => s.doc.plan);
  const baseJson = useEditor((s) => s.baseJson);
  const refId = useEditor((s) => refVersion(s)?.id);
  const setRefVersion = useEditor((s) => s.setRefVersion);
  const cols = useMemo(() => {
    const out: Column[] = [];
    for (const v of versions) {
      const plan = versionPlan(v.id);
      if (plan) {
        const r = detectRooms(plan);
        out.push({ key: v.id, title: `v${v.number}`, sub: v.name, plan, sum: summarize(r.rooms), built: r.built });
      }
    }
    const r = detectRooms(draft);
    out.push({ key: 'draft', title: 'Borrador', sub: 'cambios sin versión', plan: draft, sum: summarize(r.rooms), built: r.built });
    return out;
    // baseJson cambia al guardar una versión; draft, al editar.
  }, [versions, draft, baseJson]);
  // Las diferencias, respecto a la versión de referencia del proyecto (la de Versiones).
  const ref = cols.find((c) => c.key === refId) ?? cols[0];
  const uses = USE_ROWS.filter((u) => cols.some((c) => c.sum.byUse[u] > 0));
  const diffs = cols.map((c) => diffWallsCached(ref.plan, c.plan));
  const delta = (v: number, base: number) => {
    const d = Math.round((v - base) * 100) / 100;
    if (Math.abs(d) < 0.005) return null;
    return <span className={`delta ${d > 0 ? 'is-up' : 'is-down'}`}>{`${d > 0 ? '+' : '−'}${num2(Math.abs(d))}`}</span>;
  };

  return (
    <Dialog
      title="Comparar versiones"
      wide
      onClose={onClose}
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Cerrar
        </button>
      }
    >
      {versions.length > 1 && (
        <label className="field-inline compare-ref">
          <span>Comparar con</span>
          <select aria-label="Comparar con" value={ref.key} onChange={(e) => void setRefVersion(e.target.value)}>
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                v{v.number} · {v.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="compare-wrap">
        <table className="compare-table">
          <thead>
            <tr>
              <th scope="col">Superficie (m²)</th>
              {cols.map((c) => (
                <th key={c.key} scope="col" className={c === ref ? 'is-ref' : undefined}>
                  <span className="compare-col">{c.title}</span>
                  <span className="muted small">{c.sub}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {uses.map((u) => (
              <tr key={u}>
                <th scope="row">
                  <i className={`swatch zone-${u}`} aria-hidden="true" />
                  {useLabel(u)}
                </th>
                {cols.map((c) => (
                  <td key={c.key}>
                    {num2(Math.round(c.sum.byUse[u] * 100) / 100)}
                    {c !== ref && delta(c.sum.byUse[u], ref.sum.byUse[u])}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="is-total">
              <th scope="row">Útil interior</th>
              {cols.map((c) => (
                <td key={c.key}>
                  {num2(Math.round(c.sum.interior * 100) / 100)}
                  {c !== ref && delta(c.sum.interior, ref.sum.interior)}
                </td>
              ))}
            </tr>
            <tr className="is-total">
              <th scope="row">Construida</th>
              {cols.map((c) => (
                <td key={c.key}>
                  {num2(Math.round(c.built * 100) / 100)}
                  {c !== ref && delta(c.built, ref.built)}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">
                <i className="swatch zone-exterior" aria-hidden="true" />
                Exterior
              </th>
              {cols.map((c) => (
                <td key={c.key}>
                  {num2(Math.round(c.sum.exterior * 100) / 100)}
                  {c !== ref && delta(c.sum.exterior, ref.sum.exterior)}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">Estancias</th>
              {cols.map((c) => (
                <td key={c.key}>{c.sum.rooms}</td>
              ))}
            </tr>
          </tbody>
          <tbody className="compare-obras">
            <tr>
              <th scope="row">
                <i className="swatch swatch-demo" aria-hidden="true" />
                Muro derribado (m)
              </th>
              {diffs.map((d, i) => (
                <td key={cols[i].key}>{cols[i] === ref ? '—' : metres(d.demolishedLength)}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">
                <i className="swatch swatch-new" aria-hidden="true" />
                Muro nuevo (m)
              </th>
              {diffs.map((d, i) => (
                <td key={cols[i].key}>{cols[i] === ref ? '—' : metres(d.addedLength)}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="muted small">
        Diferencias y obras respecto a {ref.title} ({ref.sub}). La útil se mide por dentro de los muros y la construida los incluye; lo exterior (terrazas,
        balcones) va aparte.
      </p>
    </Dialog>
  );
}

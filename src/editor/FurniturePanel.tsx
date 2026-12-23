// Panel del catálogo de muebles: buscar, filtrar por estancia, elegir un mueble para colocarlo y
// los muebles guardados por el usuario («mis muebles»).

import { useMemo, useState } from 'react';
import { Help } from '../ui/Help';
import { CATALOG, CATEGORIES, catalogItem, type Category } from '../furniture/catalog';
import { FIGURE_DEFAULTS, isFigureType } from '../model/figures';
import type { FurnitureTemplate } from '../model/furniture';
import { useEditor } from '../state/editor';
import { FurnitureSymbol } from './FurnitureLayer';

type Filter = Category | 'todos' | 'mios';

const fromItem = (id: string): FurnitureTemplate => {
  const i = catalogItem(id);
  return { type: i.id, label: '', width: i.w, depth: i.d, height: i.h, elevation: i.z0 ?? 0, mirror: false, ...(i.figure ? { figure: FIGURE_DEFAULTS[i.figure] } : {}) };
};

const sameTemplate = (a: FurnitureTemplate | null, b: FurnitureTemplate) =>
  !!a && a.type === b.type && a.label === b.label && a.width === b.width && a.depth === b.depth && a.height === b.height && a.elevation === b.elevation;

const fold = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function Preview({ t }: { t: FurnitureTemplate }) {
  const pad = Math.max(t.width, t.depth) * 0.08;
  return (
    <svg className="fu-preview" viewBox={`${-pad} ${-pad} ${t.width + pad * 2} ${t.depth + pad * 2}`} aria-hidden="true">
      <FurnitureSymbol f={{ ...t, x: t.width / 2, y: t.depth / 2, rotation: 0, elevation: 0 }} />
    </svg>
  );
}

export function FurniturePanel() {
  const placing = useEditor((s) => s.placing);
  const mine = useEditor((s) => s.myFurniture);
  const [filter, setFilter] = useState<Filter>('todos');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  const items = useMemo(() => {
    const q = fold(query.trim());
    return CATALOG.filter((i) => (filter === 'todos' || i.cat === filter || (filter !== 'mios' && !!i.also?.includes(filter))) && (!q || fold(i.name).includes(q)));
  }, [filter, query]);
  const myItems = useMemo(() => {
    const q = fold(query.trim());
    return mine.filter((m) => !q || fold(m.label || catalogItem(m.type).name).includes(q));
  }, [mine, query]);

  const choose = (t: FurnitureTemplate) => useEditor.getState().startPlacing(t);
  const remove = async (id: string) => {
    setError(null);
    try {
      await useEditor.getState().removeMyFurniture(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const chips: { id: Filter; label: string }[] = [{ id: 'todos', label: 'Todos' }, ...CATEGORIES, ...(mine.length ? [{ id: 'mios' as Filter, label: 'Mis muebles' }] : [])];

  return (
    <section className="panel-section">
      <h3 className="panel-title">Muebles</h3>
      <input type="search" className="input" placeholder="Buscar: cama, sofá, ducha…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar muebles" />
      <div className="chips" role="group" aria-label="Estancia">
        {chips.map((c) => (
          <button key={c.id} type="button" className="chip" aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>
            {c.label}
          </button>
        ))}
      </div>
      {placing && (
        <p className="muted small">
          Colocando <strong>{placing.label || catalogItem(placing.type).name}</strong> ({placing.width} × {placing.depth} cm): haz clic en el plano.
          {isFigureType(placing.type) && ' Sale de pie; en Selección se sienta o se tumba en el mueble de al lado.'}
        </p>
      )}
      {(filter === 'todos' || filter === 'mios') && myItems.length > 0 && (
        <>
          {filter === 'todos' && <h4 className="panel-sub">Mis muebles</h4>}
          <ul className="fu-grid">
            {myItems.map((m) => (
              <li key={m.id}>
                <button type="button" className={`fu-card ${sameTemplate(placing, m) ? 'is-on' : ''}`} aria-pressed={sameTemplate(placing, m)} onClick={() => choose(m)}>
                  <Preview t={m} />
                  <span className="fu-name">{m.label || catalogItem(m.type).name}</span>
                  <span className="fu-dims">
                    {m.width} × {m.depth}
                  </span>
                </button>
                <button type="button" className="fu-remove" title="Eliminar de mis muebles" aria-label={`Eliminar ${m.label || catalogItem(m.type).name} de mis muebles`} onClick={() => void remove(m.id)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
          {filter === 'todos' && <h4 className="panel-sub">Catálogo</h4>}
        </>
      )}
      {error && <p className="error small">{error}</p>}
      {filter !== 'mios' && (
        <ul className="fu-grid">
          {items.map((i) => {
            const t = fromItem(i.id);
            const on = sameTemplate(placing, t);
            return (
              <li key={i.id}>
                <button type="button" className={`fu-card ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => choose(t)}>
                  <Preview t={t} />
                  <span className="fu-name">{i.name}</span>
                  <span className="fu-dims">
                    {i.w} × {i.d}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {filter !== 'mios' && items.length === 0 && <p className="muted">No hay ningún mueble con ese nombre.</p>}
      {filter === 'habitantes' && (
        <Help summary="Personas y mascotas para ver la casa vivida y a escala.">
          Al seleccionarlas se elige su postura, el pelo y la ropa. Sentadas, se ponen en la plaza del sofá, el sillón o la silla sobre la que se suelten; tumbadas, en la
          cama o a lo largo del sofá.
        </Help>
      )}
      <Help summary="Las medidas se pueden cambiar después, en Selección.">Ancho × fondo, en cm. Para guardar un mueble con tus medidas, usa «Guardar en mis muebles».</Help>
    </section>
  );
}

// Mediciones y presupuesto: lo medido en el plano, con los precios del usuario (comunes a todos los
// proyectos), correcciones de medición, partidas a mano e IVA (del proyecto). Se guarda solo.

import { useEffect, useMemo, useRef, useState } from 'react';
import { budgetCsv, CHAPTERS, computeBudget, emptyBudget, measurements, newExtraLine, UNITS, type Budget, type Chapter, type ExtraLine, type Prices, type Unit } from '../model/budget';
import { eur, num2 } from '../model/format';
import { refVersion, useEditor, versionPlan } from '../state/editor';
import { Dialog } from '../ui/Dialog';
import { downloadBlob } from '../ui/download';
import { NumInput } from '../ui/NumInput';

/** Guarda poco después del último cambio, y al cerrar. */
function useSaver<T>(save: (v: T) => Promise<void>) {
  const pending = useRef<T | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const flush = () => {
    window.clearTimeout(timer.current);
    if (pending.current !== null) {
      const v = pending.current;
      pending.current = null;
      save(v).catch(() => useEditor.setState({ notice: 'No se ha podido guardar el presupuesto.' }));
    }
  };
  useEffect(() => flush, []);
  return (v: T) => {
    pending.current = v;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 400);
  };
}

export function BudgetDialog({ onClose }: { onClose: () => void }) {
  const repo = useEditor((s) => s.repo);
  const dir = useEditor((s) => s.dir);
  const plan = useEditor((s) => s.doc.plan);
  const versions = useEditor((s) => s.versions);
  const shared = useEditor(refVersion);
  const setRefVersion = useEditor((s) => s.setRefVersion);
  const name = useEditor((s) => s.meta?.name ?? 'Reforma');
  const [prices, setPrices] = useState<Prices | null>(null);
  const [budget, setBudget] = useState<Budget | null>(null);
  const savePrices = useSaver<Prices>((p) => repo!.savePrices(p));
  const saveBudget = useSaver<Budget>((b) => repo!.saveBudget(dir!, b));

  useEffect(() => {
    if (!repo || !dir) return;
    let live = true;
    Promise.all([repo.loadPrices().catch(() => ({})), repo.loadBudget(dir).catch(() => emptyBudget())]).then(([p, b]) => {
      if (!live) return;
      setPrices(p);
      setBudget(b);
    });
    return () => {
      live = false;
    };
  }, [repo, dir]);

  // Las obras, respecto a la versión de referencia del proyecto (la de Versiones); null: sin obras.
  const refId = budget ? (budget.ref === null ? null : (shared?.id ?? null)) : null;
  const refPlan = refId ? (versionPlan(refId) ?? null) : null;
  const lines = useMemo(() => measurements(plan, refPlan), [plan, refPlan]);
  const res = useMemo(() => (budget && prices ? computeBudget(lines, budget, prices) : null), [lines, budget, prices]);

  const updateBudget = (fn: (b: Budget) => Budget) => {
    const b = fn(budget!);
    setBudget(b);
    saveBudget(b);
  };
  const setPrice = (key: string, v: number) => {
    const p = { ...prices! };
    if (v > 0) p[key] = v;
    else delete p[key];
    setPrices(p);
    savePrices(p);
  };
  const setQty = (key: string, v: number | null) =>
    updateBudget((b) => {
      const qty = { ...b.qty };
      if (v === null) delete qty[key];
      else qty[key] = v;
      return { ...b, qty };
    });
  const setExtra = (id: string, patch: Partial<ExtraLine>) => updateBudget((b) => ({ ...b, extra: b.extra.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));

  const exportCsv = () => {
    if (!res || !budget) return;
    downloadBlob(new Blob([budgetCsv(res, budget.iva)], { type: 'text/csv;charset=utf-8' }), `${name} - Presupuesto.csv`);
  };

  return (
    <Dialog
      title="Mediciones y presupuesto"
      xl
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" disabled={!res || res.chapters.length === 0} onClick={exportCsv}>
            Exportar CSV
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Cerrar
          </button>
        </>
      }
    >
      {!res || !budget ? (
        <p className="muted">Cargando…</p>
      ) : (
        <>
          <div className="budget-head">
            <label className="field-inline">
              <span>Comparar con</span>
              <select
                aria-label="Comparar con"
                value={refId ?? ''}
                onChange={(e) => {
                  const id = e.target.value;
                  // Una versión: pasa a ser la de referencia de todo el proyecto. Sin obras: solo en el presupuesto.
                  if (id) void setRefVersion(id);
                  updateBudget((b) => ({ ...b, ref: id ? undefined : null }));
                }}
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.number} · {v.name}
                  </option>
                ))}
                <option value="">Sin derribos ni muros nuevos</option>
              </select>
            </label>
            <button type="button" className="btn" onClick={() => updateBudget((b) => ({ ...b, extra: [...b.extra, newExtraLine()] }))}>
              Añadir partida
            </button>
          </div>
          {versions.length === 0 && <p className="muted small">Guarda una versión con el estado actual para medir los derribos y los tabiques nuevos.</p>}
          {res.chapters.length === 0 ? (
            <p className="muted">
              Todavía no hay nada que medir. Pon acabados a las estancias, puertas, ventanas o instalaciones, o añade una partida a mano.
            </p>
          ) : (
            <div className="budget-wrap">
              <table className="budget-table">
                <thead>
                  <tr>
                    <th scope="col">Concepto</th>
                    <th scope="col">Medición</th>
                    <th scope="col">Ud.</th>
                    <th scope="col">Precio</th>
                    <th scope="col">Importe</th>
                    <th scope="col">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                {res.chapters.map((c) => (
                  <tbody key={c.chapter}>
                    <tr className="budget-chapter">
                      <th scope="colgroup" colSpan={6}>
                        {c.chapter}
                      </th>
                    </tr>
                    {c.rows.map((r) =>
                      r.extraId ? (
                        <tr key={r.key} className="budget-row budget-extra">
                          <th scope="row">
                            <span className="budget-extra-fields">
                              <select aria-label="Capítulo" value={r.chapter} onChange={(e) => setExtra(r.extraId!, { chapter: e.target.value as Chapter })}>
                                {CHAPTERS.map((ch) => (
                                  <option key={ch}>{ch}</option>
                                ))}
                              </select>
                              <input
                                className="budget-label-input"
                                aria-label="Concepto"
                                placeholder="Concepto"
                                defaultValue={r.label}
                                onBlur={(e) => e.target.value !== r.label && setExtra(r.extraId!, { label: e.target.value.slice(0, 200) })}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                              />
                            </span>
                          </th>
                          <td data-label="Medición">
                            <NumInput label={`Medición de ${r.label || 'la partida'}`} value={r.qty} onCommit={(v) => setExtra(r.extraId!, { qty: v })} />
                          </td>
                          <td data-label="Ud.">
                            <select aria-label="Unidad" value={r.unit} onChange={(e) => setExtra(r.extraId!, { unit: e.target.value as Unit })}>
                              {UNITS.map((u) => (
                                <option key={u}>{u}</option>
                              ))}
                            </select>
                          </td>
                          <td data-label="Precio">
                            <NumInput label={`Precio de ${r.label || 'la partida'}`} placeholder="0" value={r.price} onCommit={(v) => setExtra(r.extraId!, { price: v })} />
                          </td>
                          <td className="budget-amount" data-label="Importe">{eur(r.amount)}</td>
                          <td className="budget-actions">
                            <button
                              type="button"
                              className="btn-link btn-danger-quiet"
                              aria-label={`Eliminar ${r.label || 'la partida'}`}
                              onClick={() => updateBudget((b) => ({ ...b, extra: b.extra.filter((e) => e.id !== r.extraId) }))}
                            >
                              Eliminar
                            </button>
                          </td>
                        </tr>
                      ) : (
                        <tr key={r.key} className="budget-row">
                          <th scope="row">{r.label}</th>
                          <td data-label="Medición">
                            <NumInput label={`Medición de ${r.label}`} value={r.qty} onCommit={(v) => setQty(r.key, Math.abs(v - (r.measured ?? 0)) < 0.005 ? null : v)} />
                          </td>
                          <td data-label="Ud.">{r.unit}</td>
                          <td data-label="Precio">
                            <NumInput label={`Precio de ${r.label}`} placeholder="0" value={r.price} onCommit={(v) => setPrice(r.key, v)} />
                          </td>
                          <td className="budget-amount" data-label="Importe">{eur(r.amount)}</td>
                          <td className="budget-actions">
                            {r.qty !== r.measured && (
                              <button type="button" className="btn-link" title={`Medido en el plano: ${num2(r.measured ?? 0)} ${r.unit}`} onClick={() => setQty(r.key, null)}>
                                Medido
                              </button>
                            )}
                          </td>
                        </tr>
                      ),
                    )}
                    <tr className="budget-subtotal">
                      <th scope="row" colSpan={4}>
                        Total {c.chapter.toLowerCase()}
                      </th>
                      <td className="budget-amount">{eur(c.total)}</td>
                      <td />
                    </tr>
                  </tbody>
                ))}
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={4}>
                      Base imponible
                    </th>
                    <td className="budget-amount">{eur(res.base)}</td>
                    <td />
                  </tr>
                  <tr>
                    <th scope="row" colSpan={4}>
                      <span className="budget-iva">
                        IVA
                        <NumInput label="IVA (%)" className="cell-num-short" value={budget.iva} onCommit={(v) => updateBudget((b) => ({ ...b, iva: Math.min(100, v) }))} />%
                      </span>
                    </th>
                    <td className="budget-amount">{eur(res.iva)}</td>
                    <td />
                  </tr>
                  <tr className="budget-total">
                    <th scope="row" colSpan={4}>
                      Total
                    </th>
                    <td className="budget-amount" data-testid="budget-total">
                      {eur(res.total)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          <p className="muted small">
            Los precios se guardan para todos los proyectos; las mediciones corregidas, las partidas a mano y el IVA, en este. Los derribos y los muros nuevos se
            miden en m² a toda su altura, sin los huecos; el suelo y los techos, por la superficie útil; la pintura y el alicatado, sin puertas ni ventanas.
          </p>
        </>
      )}
    </Dialog>
  );
}

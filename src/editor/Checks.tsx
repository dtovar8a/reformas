// Comprobaciones sobre el plano: marcas en los sitios con aviso y una lista que lleva a cada uno.

import { memo, useMemo, useRef, useState } from 'react';
import { DEFAULT_RULES, runChecks, type CheckRules, type Issue } from '../model/checks';
import { catalogItem } from '../furniture/catalog';
import type { Plan } from '../model/types';
import { useEditor, versionPlan } from '../state/editor';
import { useViewRotation } from './viewRotation';
import { Dialog } from '../ui/Dialog';
import { NumberField } from '../ui/NumberField';

const nameOf = (type: string) => catalogItem(type).name;
const inWall = (type: string) => !!catalogItem(type).through;

/**
 * Avisos del plano con las reglas del usuario, solo si se están mirando. La estructura se compara con
 * la primera versión (el estado de partida).
 */
export function useIssues(on: boolean, plan: Plan, rules: CheckRules): Issue[] {
  // La versión entera (no solo su id): si se guarda en ella el borrador, cambia y se vuelve a comparar.
  const first = useEditor((s) => s.versions[0] ?? null);
  // Mientras se arrastra algo, los avisos se quedan como estaban y se repasan al soltar.
  const dragging = useEditor((s) => s.gestureBase !== null);
  const checked = useRef(plan);
  if (!dragging) checked.current = plan;
  const p = checked.current;
  return useMemo(() => (on ? runChecks(p, rules, nameOf, inWall, first ? (versionPlan(first.id) ?? null) : null) : []), [on, p, rules, first]);
}

export const ChecksLayer = memo(function ChecksLayer({ issues, px }: { issues: Issue[]; px: number }) {
  const r = 9 * px;
  const view = useViewRotation();
  return (
    <g className="checks-layer">
      {issues.map((i) => (
        <g key={i.key} className={`check-mark is-${i.level}`} transform={`translate(${i.at.x} ${i.at.y})${view ? ` rotate(${-view})` : ''}`}>
          <title>{`${i.title}. ${i.detail}`}</title>
          <circle r={r} style={{ strokeWidth: 1.5 * px }} />
          <text y={0.5 * px} style={{ fontSize: 12 * px }}>
            !
          </text>
        </g>
      ))}
    </g>
  );
});

export const ChecksCard = memo(function ChecksCard({ issues, below }: { issues: Issue[]; below: boolean }) {
  const [settings, setSettings] = useState(false);
  const avisos = issues.filter((i) => i.level === 'aviso').length;
  const notas = issues.length - avisos;
  const go = (i: Issue) => {
    const s = useEditor.getState();
    s.select(i.target);
    useEditor.setState({ view: { ...s.view, x: i.at.x, y: i.at.y } });
  };
  return (
    // Los clics de la tarjeta (y de su ventana de ajustes) no llegan al lienzo, que capturaría el puntero.
    <div
      className={`checks-card ${below ? 'is-below' : ''}`}
      role="region"
      aria-label="Comprobaciones"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className="checks-head">
        <strong>Comprobaciones</strong>
        <span className="muted small" data-testid="checks-count">
          {issues.length === 0 ? 'sin avisos' : [avisos && `${avisos} ${avisos === 1 ? 'aviso' : 'avisos'}`, notas && `${notas} ${notas === 1 ? 'nota' : 'notas'}`].filter(Boolean).join(' · ')}
        </span>
        <span className="checks-actions">
          <button type="button" className="btn-link" onClick={() => setSettings(true)}>
            Ajustes
          </button>
          <button type="button" className="btn-link" aria-label="Cerrar las comprobaciones" onClick={() => useEditor.getState().setShowChecks(false)}>
            Cerrar
          </button>
        </span>
      </div>
      {issues.length === 0 ? (
        <p className="muted small">Nada que avisar con las reglas actuales.</p>
      ) : (
        <ul className="checks-list">
          {issues.map((i) => (
            <li key={i.key}>
              <button type="button" onClick={() => go(i)}>
                <i className={`check-dot is-${i.level}`} aria-hidden="true">
                  !
                </i>
                <span>
                  <strong>{i.title}</strong>
                  <span className="muted small">{i.detail}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small checks-note">Orientativas: la normativa de cada comunidad y ayuntamiento manda.</p>
      {settings && <ChecksSettings onClose={() => setSettings(false)} />}
    </div>
  );
});

function ChecksSettings({ onClose }: { onClose: () => void }) {
  const rules = useEditor((s) => s.checkRules);
  const set = (patch: Partial<CheckRules>) => useEditor.getState().setCheckRules({ ...rules, ...patch });
  return (
    <Dialog
      title="Ajustes de las comprobaciones"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={() => useEditor.getState().setCheckRules(DEFAULT_RULES)}>
            Valores por defecto
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Cerrar
          </button>
        </>
      }
    >
      <p className="muted small">Se guardan en este navegador y valen para todos los proyectos.</p>
      <div className="checks-grid">
        <NumberField label="Puerta, hueco mínimo" unit="cm" min={0} max={200} value={rules.doorMin} onCommit={(v) => set({ doorMin: v })} />
        <NumberField label="Puerta de entrada" unit="cm" min={0} max={200} value={rules.entryMin} onCommit={(v) => set({ entryMin: v })} />
        <NumberField label="Pasillo, paso libre" unit="cm" min={0} max={300} value={rules.corridorMin} onCommit={(v) => set({ corridorMin: v })} />
        <NumberField label="Ventanas, % del suelo" unit="%" min={0} max={100} value={rules.lightPct} onCommit={(v) => set({ lightPct: v })} />
        <NumberField label="Dormitorio, mínimo" unit="m²" min={0} max={100} value={rules.bedroomMin} onCommit={(v) => set({ bedroomMin: v })} />
        <NumberField label="Salón, mínimo" unit="m²" min={0} max={200} value={rules.livingMin} onCommit={(v) => set({ livingMin: v })} />
        <NumberField label="Cocina, mínimo" unit="m²" min={0} max={100} value={rules.kitchenMin} onCommit={(v) => set({ kitchenMin: v })} />
        <NumberField label="Baño, mínimo" unit="m²" min={0} max={100} value={rules.bathMin} onCommit={(v) => set({ bathMin: v })} />
      </div>
      <label className="check">
        <input type="checkbox" checked={rules.furniture} onChange={(e) => set({ furniture: e.target.checked })} />
        Avisar de muebles que tapan puertas o se meten en los muros
      </label>
      <p className="muted small">
        Las estancias se reconocen por el nombre (dormitorio, salón, cocina, baño, pasillo…) y, sin nombre, por el uso. Las vivideras (dormitorios, salón,
        cocina, trabajo) tienen que tener ventana al exterior.
      </p>
    </Dialog>
  );
}

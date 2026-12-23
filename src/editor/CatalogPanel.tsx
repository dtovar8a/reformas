// Pestaña Catálogo: todo lo que se coloca en el plano, elegido igual. Muebles, instalaciones y
// estructura; cada grupo es su herramienta (M, I y S) y lo elegido se pone con un clic en el plano.

import { FIXTURE_GROUPS, FIXTURE_ORDER, FIXTURES } from '../model/fixtures';
import { STRUCTURES } from '../model/structure';
import { STRUCTURE_KINDS, type FixtureKind, type StructureKind } from '../model/types';
import { useEditor, type Tool } from '../state/editor';
import { Help } from '../ui/Help';
import { FixtureSymbol } from './FixturesLayer';
import { FurnitureCatalog } from './FurniturePanel';
import { StructureSymbol } from './StructureLayer';

const KINDS: { tool: Tool; label: string; key: string }[] = [
  { tool: 'furniture', label: 'Muebles', key: 'M' },
  { tool: 'fixture', label: 'Instalaciones', key: 'I' },
  { tool: 'structure', label: 'Estructura', key: 'S' },
];

export function CatalogPanel() {
  const tool = useEditor((s) => s.tool);
  const shown: Tool = tool === 'fixture' || tool === 'structure' ? tool : 'furniture';
  return (
    <section className="panel-section">
      <h3 className="panel-title">Catálogo</h3>
      <div className="seg catalog-kinds" role="group" aria-label="Qué colocar">
        {KINDS.map((k) => (
          <button
            key={k.tool}
            type="button"
            aria-pressed={shown === k.tool}
            title={`${k.label} (${k.key})`}
            onClick={() => {
              const s = useEditor.getState();
              // Cada grupo es su herramienta; la de muebles, sin cambiar el que se esté colocando.
              if (s.tool !== k.tool) s.setTool(k.tool);
            }}
          >
            {k.label}
          </button>
        ))}
      </div>
      {shown === 'fixture' ? <FixtureCatalog /> : shown === 'structure' ? <StructureCatalog /> : <FurnitureCatalog />}
    </section>
  );
}

function FixtureCatalog() {
  const kind = useEditor((s) => s.fixtureKind);
  const heights = useEditor((s) => s.fixtureHeight);
  const pick = (k: FixtureKind) => useEditor.setState({ fixtureKind: k });
  return (
    <>
      {FIXTURE_GROUPS.map((g) => (
        <div key={g} className="catalog-group">
          <h4 className="panel-sub">{g}</h4>
          <ul className="fu-grid">
            {FIXTURE_ORDER.filter((k) => FIXTURES[k].group === g).map((k) => {
              const d = FIXTURES[k];
              const h = heights[k] ?? d.height;
              return (
                <li key={k}>
                  <button type="button" className={`fu-card ${kind === k ? 'is-on' : ''}`} aria-pressed={kind === k} aria-label={d.label} onClick={() => pick(k)}>
                    <svg className="fu-preview fx-preview" viewBox="-14 -14 28 28" aria-hidden="true">
                      <FixtureSymbol f={{ kind: k, x: 0, y: 0, rotation: 0 }} px={0.9} />
                    </svg>
                    <span className="fu-name">{d.label}</span>
                    <span className="fu-dims">{d.mount === 'suelo' ? 'en el suelo' : d.mount === 'techo' ? 'en el techo' : `a ${h} cm`}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <Help summary="Elige uno y haz clic en el plano.">
        Los de pared se pegan a la cara del muro más cercano, del lado del cursor; los de techo y suelo van donde hagas clic. La altura se cambia arriba, en la barra, o
        después en Propiedades.
      </Help>
    </>
  );
}

function StructureCatalog() {
  const kind = useEditor((s) => s.structureKind);
  const drafts = useEditor((s) => s.structureDrafts);
  const pick = (k: StructureKind) => useEditor.setState({ structureKind: k });
  return (
    <>
      <ul className="fu-grid">
        {STRUCTURE_KINDS.map((k) => {
          const d = drafts[k];
          // La viga, corta, para que quepa en la tarjeta.
          const e = { kind: k, x: 0, y: 0, rotation: 0, width: k === 'viga' ? 120 : d.width, depth: d.depth, drop: d.drop, use: d.use, box: d.boxed ? d.box : undefined };
          const r = Math.max(e.width, e.depth, d.boxed ? d.box : 0) * 0.65 + 6;
          return (
            <li key={k}>
              <button type="button" className={`fu-card ${kind === k ? 'is-on' : ''}`} aria-pressed={kind === k} aria-label={STRUCTURES[k].label} onClick={() => pick(k)}>
                <svg className="fu-preview" viewBox={`${-r} ${-r} ${r * 2} ${r * 2}`} aria-hidden="true">
                  <StructureSymbol e={e} px={r / 40} />
                </svg>
                <span className="fu-name">{STRUCTURES[k].label}</span>
                <span className="fu-dims">{k === 'viga' ? `${d.depth} × ${d.drop} cm` : k === 'pilar-redondo' || k === 'bajante' ? `Ø ${d.width} cm` : `${d.width} × ${d.depth} cm`}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <Help summary="Elige uno y haz clic en el plano; la viga va de un clic a otro.">
        Se arriman a la cara del muro y a los rincones; el pilar se centra en el cruce de muros más cercano (Mayús, sin imán; G gira). Las medidas se cambian arriba, en
        la barra, o después en Propiedades.
      </Help>
    </>
  );
}

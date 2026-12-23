// Símbolos de las instalaciones en planta, en centímetros. Los de pared se dibujan desde la cara del
// muro hacia dentro (eje x local = hacia la estancia).

import { memo } from 'react';
import { FIXTURE_R, fixtureCenter } from '../model/fixtures';
import type { Fixture, FixtureKind, Plan } from '../model/types';
import { useViewRotation } from './viewRotation';
import { samePlanParts } from './planMemo';

/** Texto que se lee derecho aunque el símbolo gire con la pared. */
function Label({ x, rot, light, children }: { x: number; rot: number; light?: boolean; children: string }) {
  // También derecho con la vista girada.
  const view = useViewRotation();
  return (
    <text x={x} y={0} transform={`rotate(${-rot - view} ${x} 0)`} className={light ? 'fx-text fx-text-light' : 'fx-text'}>
      {children}
    </text>
  );
}

function Glyph({ kind, rot }: { kind: FixtureKind; rot: number }) {
  switch (kind) {
    case 'enchufe':
      return (
        <>
          <path d="M0 -8A8 8 0 0 1 0 8Z" className="fx-fill" />
          <path d="M8 0H14" />
        </>
      );
    case 'enchufe-doble':
      return (
        <>
          <path d="M0 -8A8 8 0 0 1 0 8Z" className="fx-fill" />
          <path d="M7 -3H14M7 3H14" />
        </>
      );
    case 'toma-cocina':
      return (
        <>
          <path d="M0 -8A8 8 0 0 1 0 8Z" className="fx-solid" />
          <path d="M8 0H14" />
        </>
      );
    case 'interruptor':
      return (
        <>
          <circle cx={7} cy={0} r={4} className="fx-fill" />
          <path d="M10 -3L15 -8M15 -8H18" />
        </>
      );
    case 'conmutador':
      return (
        <>
          <circle cx={7} cy={0} r={4} className="fx-fill" />
          <path d="M10 -3L15 -8M15 -8H18M10 3L15 8M15 8H18" />
        </>
      );
    case 'luz-techo':
      return (
        <>
          <circle r={8} className="fx-fill" />
          <path d="M-5.6 -5.6L5.6 5.6M-5.6 5.6L5.6 -5.6" />
        </>
      );
    case 'aplique':
      return (
        <>
          <path d="M0 0H3" />
          <circle cx={9} cy={0} r={6} className="fx-fill" />
          <path d="M4.8 -4.2L13.2 4.2M4.8 4.2L13.2 -4.2" />
        </>
      );
    case 'tv':
    case 'datos':
      return (
        <>
          <rect x={0} y={-7} width={14} height={14} className="fx-fill" />
          <Label x={7} rot={rot}>
            {kind === 'tv' ? 'TV' : 'RJ'}
          </Label>
        </>
      );
    case 'termostato':
      return (
        <>
          <circle cx={8} cy={0} r={6.5} className="fx-fill" />
          <Label x={8} rot={rot}>
            T
          </Label>
        </>
      );
    case 'agua-fria':
    case 'agua-caliente':
      return (
        <>
          <path d="M0 0H2" />
          <circle cx={8} cy={0} r={6} className={kind === 'agua-fria' ? 'fx-cold' : 'fx-hot'} />
          <Label x={8} rot={rot} light>
            {kind === 'agua-fria' ? 'F' : 'C'}
          </Label>
        </>
      );
    case 'desague':
      return (
        <>
          <circle r={7} className="fx-fill" />
          <path d="M-4 -2H4M-4 2H4" />
        </>
      );
  }
}

export function FixtureSymbol({ f, px, className }: { f: Pick<Fixture, 'kind' | 'x' | 'y' | 'rotation'>; px: number; className?: string }) {
  return (
    <g transform={`translate(${f.x} ${f.y}) rotate(${f.rotation})`} className={`fx fx-${f.kind} ${className ?? ''}`} style={{ strokeWidth: Math.min(1.6, 1.3 * px) }}>
      <Glyph kind={f.kind} rot={f.rotation} />
    </g>
  );
}

export const FixturesLayer = memo(function FixturesLayer({ plan, px }: { plan: Plan; px: number }) {
  return (
    <g pointerEvents="none">
      {Object.values(plan.fixtures).map((f) => (
        <FixtureSymbol key={f.id} f={f} px={px} />
      ))}
    </g>
  );
}, samePlanParts('fixtures'));

export function FixtureHighlight({ f, px, className }: { f: Fixture; px: number; className: string }) {
  const c = fixtureCenter(f);
  return <circle cx={c.x} cy={c.y} r={FIXTURE_R + 2} className={className} style={{ strokeWidth: 1.5 * px, strokeDasharray: `${3 * px} ${2 * px}` }} pointerEvents="none" />;
}

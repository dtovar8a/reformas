// Estructura en planta: pilares macizos en oscuro, patinillos rayados con su aspa, bajantes como un
// círculo con su sigla (BF, BP) y, forradas, dentro de su caja, y vigas con línea de trazos (están por
// encima del plano de corte).

import { memo } from 'react';
import { furnitureAxes } from '../model/furniture';
import { distanceToFootprint, DOWNPIPE_USES, footprintSize, isRound, onFloor, structureFootprint } from '../model/structure';
import { rotate } from '../model/geometry';
import type { Plan, Structure, Vec } from '../model/types';
import { readableDeg } from '../state/viewMath';
import { polyPath } from './Layers';
import { uprightAt, useViewRotation } from './viewRotation';
import { samePlanParts } from './planMemo';

const n0 = (v: number) => String(Math.round(v));

type Item = Pick<Structure, 'kind' | 'x' | 'y' | 'rotation' | 'width' | 'depth' | 'box' | 'use' | 'drop'>;

/** labelShift: en las vigas, cuánto se corre el rótulo desde el centro a lo largo de la viga. */
export function StructureSymbol({ e, px, className = '', labelShift = 0 }: { e: Item; px: number; className?: string; labelShift?: number }) {
  const view = useViewRotation();
  const fp = structureFootprint(e);
  const d = polyPath(fp);
  const sw = { strokeWidth: 1.2 * px };
  switch (e.kind) {
    case 'pilar': {
      // Macizo, con un aspa y un contorno por dentro en claro: se distingue aunque esté metido en un muro.
      const inset = 2.5 * px;
      const inner = e.width > inset * 4 && e.depth > inset * 4 ? structureFootprint({ ...e, width: e.width - inset * 2, depth: e.depth - inset * 2 }) : null;
      return (
        <g className={`st-pillar ${className}`}>
          <path d={d} className="st-solid" />
          {inner && <path d={`${polyPath(inner)}M${inner[0].x} ${inner[0].y}L${inner[2].x} ${inner[2].y}M${inner[1].x} ${inner[1].y}L${inner[3].x} ${inner[3].y}`} className="st-mark" style={{ strokeWidth: px }} />}
        </g>
      );
    }
    case 'pilar-redondo': {
      const r = e.width / 2;
      const ri = r - 2.5 * px;
      const k = ri * Math.SQRT1_2;
      return (
        <g className={`st-pillar ${className}`}>
          <circle cx={e.x} cy={e.y} r={r} className="st-solid" />
          {ri > 2 * px && (
            <>
              <circle cx={e.x} cy={e.y} r={ri} className="st-mark" style={{ strokeWidth: px }} />
              <path d={`M${e.x - k} ${e.y - k}L${e.x + k} ${e.y + k}M${e.x + k} ${e.y - k}L${e.x - k} ${e.y + k}`} className="st-mark" style={{ strokeWidth: px }} />
            </>
          )}
        </g>
      );
    }
    case 'patinillo':
      return (
        <g className={`st-shaft ${className}`}>
          <path d={d} className="st-shaft-fill" />
          <path d={`${d}M${fp[0].x} ${fp[0].y}L${fp[2].x} ${fp[2].y}M${fp[1].x} ${fp[1].y}L${fp[3].x} ${fp[3].y}`} className="st-line" style={sw} />
        </g>
      );
    case 'bajante': {
      const code = DOWNPIPE_USES[e.use ?? 'fecales'].code;
      const size = footprintSize(e);
      // La sigla va al lado del tubo (que es muy pequeño), por delante: al pegarla a un muro, el
      // frente mira a la estancia. Siempre se lee a tamaño de pantalla.
      const fs = 10 * px;
      const { uy } = furnitureAxes(e.rotation);
      const reach = size.depth / 2 + 8 * px;
      return (
        <g className={`st-pipe ${className}`}>
          {e.box && <path d={d} className="st-box" style={sw} />}
          <circle cx={e.x} cy={e.y} r={e.width / 2} className="st-tube" style={sw} />
          <text
            x={e.x + uy.x * reach}
            y={e.y + uy.y * reach}
            dy="0.35em"
            transform={uprightAt(view, e.x + uy.x * reach, e.y + uy.y * reach)}
            className="st-text st-code"
            style={{ fontSize: fs, strokeWidth: 3 * px }}
          >
            {code}
          </text>
        </g>
      );
    }
    case 'viga': {
      const rot = readableDeg(e.rotation, view);
      const { ux } = furnitureAxes(e.rotation);
      const lx = e.x + ux.x * labelShift;
      const ly = e.y + ux.y * labelShift;
      return (
        <g className={`st-beam ${className}`}>
          <path d={d} className="st-beam-line" style={{ strokeWidth: 1.2 * px, strokeDasharray: `${10 * px} ${3 * px} ${2 * px} ${3 * px}` }} />
          <text
            x={lx}
            y={ly}
            dy="0.35em"
            className="st-text st-beam-text"
            transform={`rotate(${rot} ${lx} ${ly})`}
            style={{ fontSize: 9.5 * px, strokeWidth: 3 * px }}
          >
            {`viga ${n0(e.depth)}×${n0(e.drop ?? 30)}`}
          </text>
        </g>
      );
    }
  }
}

/** Dónde va el rótulo de una viga: en el centro, o algo corrido si ahí hay un pilar. */
function beamLabelShift(e: Structure, floor: Structure[], px: number): number {
  const { ux } = furnitureAxes(e.rotation);
  const clear = 40 * px;
  for (const k of [0, 0.25, -0.25, 0.375, -0.375]) {
    const off = e.width * k;
    const p = { x: e.x + ux.x * off, y: e.y + ux.y * off };
    if (!floor.some((f) => distanceToFootprint(f, p) < clear)) return off;
  }
  return 0;
}

/** Toda la estructura: primero lo que está en el suelo y encima las vigas. */
export const StructureLayer = memo(function StructureLayer({ plan, px }: { plan: Plan; px: number }) {
  const items = Object.values(plan.structure);
  if (!items.length) return null;
  const floor = items.filter(onFloor);
  return (
    <g className="structure" pointerEvents="none">
      {items.filter(onFloor).map((e) => (
        <StructureSymbol key={e.id} e={e} px={px} />
      ))}
      {items
        .filter((e) => !onFloor(e))
        .map((e) => (
          <StructureSymbol key={e.id} e={e} px={px} labelShift={beamLabelShift(e, floor, px)} />
        ))}
    </g>
  );
}, samePlanParts('structure'));

/** Contorno de selección, un poco por fuera de la huella. */
export function StructureHighlight({ e, px, className }: { e: Item; px: number; className: string }) {
  const grow = 3 * px;
  const style = { strokeWidth: 1.5 * px, ...(className.startsWith('hover') ? { strokeDasharray: `${4 * px} ${3 * px}` } : {}) };
  if (isRound(e)) return <circle cx={e.x} cy={e.y} r={e.width / 2 + grow} className={className} style={style} pointerEvents="none" />;
  const s = footprintSize(e);
  const fp = structureFootprint({ ...e, kind: 'pilar', width: s.width + grow * 2, depth: s.depth + grow * 2 });
  return <path d={polyPath(fp)} className={className} style={style} pointerEvents="none" />;
}

/** Candado de lo bloqueado, en la esquina de arriba a la derecha, a tamaño de pantalla. */
export function StructureLock({ e, px }: { e: Item; px: number }) {
  // Arriba a la derecha en pantalla: con la vista girada, se mide sobre la planta girada.
  const view = useViewRotation();
  const c = { x: e.x, y: e.y };
  let x1: number;
  let y0: number;
  if (isRound(e)) {
    x1 = e.x + (e.width / 2) * Math.SQRT1_2;
    y0 = e.y - (e.width / 2) * Math.SQRT1_2;
  } else {
    const s = footprintSize(e);
    const fp = structureFootprint({ ...e, kind: 'pilar', width: s.width, depth: s.depth }).map((p) => rotate(p, view, c));
    x1 = Math.max(...fp.map((p) => p.x));
    y0 = Math.min(...fp.map((p) => p.y));
  }
  return <LockBadge at={rotate({ x: x1 + 7 * px, y: y0 - 7 * px }, -view, c)} px={px} />;
}

/** Candado de lo bloqueado (estructura, muros y ventanas), centrado en at y del mismo tamaño en pantalla. */
export function LockBadge({ at, px, className = 'st-lock' }: { at: Vec; px: number; className?: string }) {
  const view = useViewRotation();
  return (
    <g className={className} pointerEvents="none" transform={`translate(${at.x} ${at.y})${view ? ` rotate(${-view})` : ''} scale(${px})`}>
      <circle r={8} className="st-lock-bg" />
      <path d="M-2.8 -1v-2.2a2.8 2.8 0 0 1 5.6 0V-1" className="st-lock-shackle" />
      <rect x={-4.2} y={-1.4} width={8.4} height={6.2} rx={1.2} className="st-lock-body" />
    </g>
  );
}

/** Viga que se está dibujando: de a al cursor, con su ancho. */
export function BeamPreview({ a, b, width, drop, px }: { a: Vec; b: Vec; width: number; drop: number; px: number }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy);
  if (l < 0.5) return null;
  const rotation = (Math.atan2(dy, dx) * 180) / Math.PI;
  return <StructureSymbol e={{ kind: 'viga', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, rotation, width: l, depth: width, drop }} px={px} className="st-ghost" />;
}

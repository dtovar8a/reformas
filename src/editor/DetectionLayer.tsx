// Revisión de lo detectado: lo que se va a pasar al plano se dibuja como quedará (en el color de
// acento); lo quitado, solo con el contorno discontinuo. Un clic en un muro o un hueco lo quita o lo
// vuelve a poner.

import { memo, useMemo } from 'react';
import { applyDetection } from '../import/detect/apply';
import type { DetectedOpening, DetectedWall, Detection } from '../import/detect/types';
import { add, mul, norm, perp, sub } from '../model/geometry';
import { emptyPlan } from '../model/plan';
import type { Vec } from '../model/types';
import { OpeningsLayer, polyPath, WallsLayer } from './Layers';
import { StructureHighlight, StructureLayer } from './StructureLayer';
import type { DetectedPillar } from '../import/detect/types';

const pillarItem = (c: DetectedPillar) => ({ kind: c.round ? ('pilar-redondo' as const) : ('pilar' as const), x: c.x, y: c.y, rotation: c.rotation, width: c.width, depth: c.depth });

function band(a: Vec, b: Vec, t: number, from = 0, to?: number): Vec[] {
  const u = norm(sub(b, a));
  const n = perp(u);
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const p = add(a, mul(u, from));
  const q = add(a, mul(u, to ?? L));
  const h = Math.max(t, 2) / 2;
  return [add(p, mul(n, h)), add(q, mul(n, h)), add(q, mul(n, -h)), add(p, mul(n, -h))];
}

const openingBand = (w: DetectedWall, o: DetectedOpening) => band(w.a, w.b, w.thickness + 6, o.from, o.to);

export const DetectionLayer = memo(function DetectionLayer({ det, excluded, hover, px }: { det: Detection; excluded: string[]; hover: string | null; px: number }) {
  const off = useMemo(() => new Set(excluded), [excluded]);
  const preview = useMemo(() => applyDetection(emptyPlan(), det, off, true), [det, off]);
  const walls = useMemo(() => new Map(det.walls.map((w) => [w.id, w])), [det]);
  const dash = { strokeWidth: 1.2 * px, strokeDasharray: `${5 * px} ${4 * px}` };
  const hw = hover ? walls.get(hover) : null;
  const ho = hover && !hw ? det.openings.find((o) => o.id === hover) : null;
  const hp = hover && !hw && !ho ? det.pillars?.find((c) => c.id === hover) : null;
  return (
    <g pointerEvents="none" className="det">
      <g className="det-preview">
        <WallsLayer plan={preview} />
        <OpeningsLayer plan={preview} px={px} />
        <StructureLayer plan={preview} px={px} />
      </g>
      {(det.pillars ?? [])
        .filter((c) => off.has(c.id))
        .map((c) => (
          <StructureHighlight key={c.id} e={pillarItem(c)} px={px} className="det-off" />
        ))}
      {det.walls
        .filter((w) => off.has(w.id))
        .map((w) => (
          <path key={w.id} d={polyPath(band(w.a, w.b, w.thickness))} className="det-off" style={dash} />
        ))}
      {det.openings
        .filter((o) => off.has(o.id) && !off.has(o.wallId) && walls.get(o.wallId))
        .map((o) => (
          <path key={o.id} d={polyPath(openingBand(walls.get(o.wallId)!, o))} className="det-off det-off-op" style={dash} />
        ))}
      {hw && <path d={polyPath(band(hw.a, hw.b, hw.thickness + 4 * px))} className="det-hover" style={{ strokeWidth: 2 * px }} />}
      {ho && walls.get(ho.wallId) && <path d={polyPath(openingBand(walls.get(ho.wallId)!, ho))} className="det-hover" style={{ strokeWidth: 2 * px }} />}
      {hp && <StructureHighlight e={pillarItem(hp)} px={px} className="det-hover" />}
    </g>
  );
});

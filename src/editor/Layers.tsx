// Capas SVG del plano. Todo se dibuja en centímetros; "px" es lo que mide un píxel de pantalla en cm,
// para que trazos y textos tengan siempre el mismo tamaño en pantalla.

import { memo, useMemo, type CSSProperties, type ReactNode } from 'react';
import { add, cross, mul, norm, perp, sub } from '../model/geometry';
import { metres, metres1, cm0, num2 } from '../model/format';
import { openingRange, openingsOfWall, piecePolygon, planBounds, wallFrame, wallPieces, type Selection, type WallFrame } from '../model/plan';
import { doorAngle, doorClosed } from '../model/doors';
import type { Segment } from '../model/diff';
import { windowInside, type Room } from '../model/rooms';
import type { BgImage, BgPlacement, Id, Opening, OpeningKind, Plan, Vec } from '../model/types';
import { isSeparator, isWindowKind } from '../model/types';
import { leavesMeet, shutterDown, windowLeaves, windowType as typeOfWindow } from '../model/windows';
import { readableDeg } from '../state/viewMath';
import { useViewRotation } from './viewRotation';
import { samePlanParts } from './planMemo';

const f2 = (v: number) => (Math.round(v * 100) / 100).toString();
const pt = (p: Vec) => `${f2(p.x)} ${f2(p.y)}`;
export const polyPath = (pts: Vec[]): string => 'M' + pts.map(pt).join('L') + 'Z';

// ---------------------------------------------------------------------------

export function Defs({ px }: { px: number }) {
  return (
    <defs>
      <pattern id="grid-minor" patternUnits="userSpaceOnUse" width="10" height="10">
        <path d="M10 0H0V10" className="grid-minor" style={{ strokeWidth: px }} />
      </pattern>
      <pattern id="grid-major" patternUnits="userSpaceOnUse" width="100" height="100">
        <path d="M100 0H0V100" className="grid-major" style={{ strokeWidth: px }} />
      </pattern>
      <pattern id="hatch" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="8" className="hatch-line" style={{ strokeWidth: 2.2 }} />
      </pattern>
      <pattern id="hatch-ink" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="6" className="hatch-ink" style={{ strokeWidth: 1 }} />
      </pattern>
    </defs>
  );
}

export const GridLayer = memo(function GridLayer({ x0, y0, x1, y1, zoom }: { x0: number; y0: number; x1: number; y1: number; zoom: number }) {
  const w = x1 - x0;
  const h = y1 - y0;
  return (
    <g pointerEvents="none">
      {zoom * 10 >= 7 && <rect x={x0} y={y0} width={w} height={h} fill="url(#grid-minor)" />}
      {zoom * 100 >= 6 && <rect x={x0} y={y0} width={w} height={h} fill="url(#grid-major)" />}
    </g>
  );
});

export const BackgroundLayer = memo(function BackgroundLayer({ img, place, url }: { img: BgImage; place: BgPlacement; url: string }) {
  return (
    <g
      transform={`translate(${f2(place.cx)} ${f2(place.cy)}) rotate(${place.rotation}) scale(${place.cmPerPx})`}
      opacity={img.opacity}
      pointerEvents="none"
    >
      <image className="bg-image" href={url} x={-img.widthPx / 2} y={-img.heightPx / 2} width={img.widthPx} height={img.heightPx} preserveAspectRatio="none" />
    </g>
  );
});

// ---------------------------------------------------------------------------
// Muros

/** Separaciones (líneas de eje, sin grosor). */
function separatorPath(plan: Plan, ids: Id[]): string {
  let d = '';
  for (const id of ids) {
    const w = plan.walls[id];
    if (!w || !isSeparator(w)) continue;
    const f = wallFrame(plan, w);
    d += `M${pt(f.a)}L${pt(f.b)}`;
  }
  return d;
}

function wallPath(plan: Plan, ids: Id[]): string {
  let d = '';
  for (const id of ids) {
    const w = plan.walls[id];
    if (!w || isSeparator(w)) continue;
    const f = wallFrame(plan, w);
    for (const [s, e] of wallPieces(plan, w)) d += polyPath(piecePolygon(f, s, e, w.thickness));
  }
  return d;
}

// Qué partes del plano mira cada capa (ver samePlanParts).
const WALL_PARTS = samePlanParts('nodes', 'walls', 'openings');

export const WallsLayer = memo(function WallsLayer({ plan }: { plan: Plan }) {
  const { all, carga } = useMemo(() => {
    const walls = Object.values(plan.walls);
    return {
      all: wallPath(plan, walls.map((w) => w.id)),
      carga: wallPath(
        plan,
        walls.filter((w) => w.kind === 'carga').map((w) => w.id),
      ),
    };
  }, [plan]);
  return (
    <g pointerEvents="none">
      <path className="wall" d={all} />
      {carga && <path className="wall-carga" d={carga} />}
    </g>
  );
}, WALL_PARTS);

export const SeparatorsLayer = memo(function SeparatorsLayer({ plan, px }: { plan: Plan; px: number }) {
  const d = useMemo(() => separatorPath(plan, Object.keys(plan.walls)), [plan]);
  if (!d) return null;
  return <path className="wall-sep" d={d} style={{ strokeWidth: 1.5 * px, strokeDasharray: `${6 * px} ${4 * px}` }} pointerEvents="none" />;
}, samePlanParts('nodes', 'walls'));

export function WallHighlight({ plan, ids, className, px = 1 }: { plan: Plan; ids: Id[]; className: string; px?: number }) {
  const d = useMemo(() => wallPath(plan, ids), [plan, ids]);
  const sep = useMemo(() => separatorPath(plan, ids), [plan, ids]);
  return (
    <g pointerEvents="none">
      {d && <path className={className} d={d} />}
      {sep && <path className={`${className}-line`} d={sep} style={{ strokeWidth: 6 * px }} />}
    </g>
  );
}

// ---------------------------------------------------------------------------
// Estancias

export const RoomsLayer = memo(function RoomsLayer({ rooms }: { rooms: Room[] }) {
  return (
    <g pointerEvents="none">
      {rooms.map((r) => (
        <path key={r.key} d={polyPath(r.polygon)} className={`room room-${r.use ?? 'none'}`} />
      ))}
    </g>
  );
});

export function RoomHighlight({ room, className, px }: { room: Room; className: string; px: number }) {
  const outline = room.inner.length >= 3 ? room.inner : room.polygon;
  return <path d={polyPath(outline)} className={className} style={{ strokeWidth: 2 * px }} pointerEvents="none" />;
}

/** Medidas de la etiqueta de una estancia en pantalla (px), para dibujarla y para acertar al pincharla. */
export const LABEL_HALF = { w: 48, h: 15 };

export const RoomLabels = memo(function RoomLabels({
  rooms,
  orphans,
  plan,
  px,
  hidden,
  print,
}: {
  rooms: Room[];
  orphans: Id[];
  plan: Plan;
  px: number;
  /** Estancia cuya etiqueta no se dibuja (por ejemplo, mientras se edita). */
  hidden?: string | null;
  /** Al imprimir, las estancias sin nombre llevan solo la superficie. */
  print?: boolean;
}) {
  const rot = useViewRotation();
  // Derechas en pantalla aunque la vista esté girada.
  const turn = rot ? ` rotate(${f2(-rot)})` : '';
  return (
    <g pointerEvents="none" className="room-labels">
      {rooms.map((r) => {
        if (r.key === hidden) return null;
        // En estancias que se ven muy pequeñas solo cabe la superficie.
        const small = Math.sqrt(r.axisArea * 10000) / px < 70 || (print && !r.name);
        const p = r.labelAt;
        return (
          <g key={r.key} transform={`translate(${f2(p.x)} ${f2(p.y)})${turn} scale(${f2(px)})`}>
            {!small && (
              <text y={-3} className={`room-name ${r.name ? '' : 'room-unnamed'}`}>
                {r.name || 'Sin nombre'}
              </text>
            )}
            <text y={small ? 4 : 11} className="room-area">
              {num2(Math.round(r.area * 100) / 100)} m²
            </text>
            {!small && r.finish?.ceiling && (
              <text y={23} className="room-ceiling">
                falso techo a {(Math.round(r.finish.ceiling) / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m
              </text>
            )}
          </g>
        );
      })}
      {orphans.map((id) => {
        const t = plan.rooms[id];
        if (!t) return null;
        return (
          <g key={id} transform={`translate(${f2(t.x)} ${f2(t.y)})${turn} scale(${f2(px)})`}>
            <text y={4} className="room-name room-orphan">
              {t.name || 'Sin nombre'} ?
            </text>
          </g>
        );
      })}
    </g>
  );
}, samePlanParts('rooms'));

// ---------------------------------------------------------------------------
// Obras: derribos (bajo los muros) y muro nuevo (encima)

function segmentPath(segs: Segment[], extra = 0): string {
  let d = '';
  for (const g of segs) {
    const u = norm(sub(g.b, g.a));
    const n = perp(u);
    const h = g.thickness / 2 + extra;
    d += polyPath([add(g.a, mul(n, h)), add(g.b, mul(n, h)), add(g.b, mul(n, -h)), add(g.a, mul(n, -h))]);
  }
  return d;
}

export function DemolishedLayer({ segs, px }: { segs: Segment[]; px: number }) {
  const d = useMemo(() => segmentPath(segs), [segs]);
  if (!d) return null;
  return <path d={d} className="obra-demo" style={{ strokeWidth: 1.2 * px, strokeDasharray: `${4 * px} ${3 * px}` }} pointerEvents="none" />;
}

export function AddedLayer({ segs }: { segs: Segment[] }) {
  const d = useMemo(() => segmentPath(segs), [segs]);
  if (!d) return null;
  return <path d={d} className="obra-new" pointerEvents="none" />;
}

// ---------------------------------------------------------------------------
// Puertas y ventanas

interface SymbolProps {
  f: WallFrame;
  kind: OpeningKind;
  offset: number;
  width: number;
  thickness: number;
  hinge: 'a' | 'b';
  side: 1 | -1;
  entry?: boolean;
  exterior?: boolean;
  /** Abierta (sin poner), entreabierta o cerrada: la hoja se dibuja así; el arco, siempre entero. */
  position?: Opening['position'];
  /** Ventanas: cómo abren, cuántas hojas tienen y su persiana. */
  windowType?: Opening['windowType'];
  leaves?: number;
  shutter?: Opening['shutter'];
  /** Ventanas: lado del interior (ver windowInside); sin poner, su lado de apertura. */
  inside?: 1 | -1;
  px: number;
  className?: string;
}

export function OpeningSymbol({ f, kind, offset, width, thickness, hinge, side, entry, exterior, position, windowType, leaves, shutter, inside, px, className }: SymbolProps) {
  const s = offset - width / 2;
  const e = offset + width / 2;
  const ps = add(f.a, mul(f.u, s));
  const pe = add(f.a, mul(f.u, e));
  const h = thickness / 2;
  const nSide = mul(f.n, side);
  const hingeP = hinge === 'a' ? ps : pe;
  const otherP = hinge === 'a' ? pe : ps;
  const jamb = (p: Vec) => <line x1={p.x + f.n.x * h} y1={p.y + f.n.y * h} x2={p.x - f.n.x * h} y2={p.y - f.n.y * h} className="op-jamb" />;
  const cls = `op ${entry ? 'op-entry' : ''} ${className ?? ''}`;
  const o = { position } as Opening;
  // Hoja abatible desde la jamba p hacia `along`, girada como esté (90° abierta, 0° cerrada).
  const t = (doorAngle(o) * Math.PI) / 180;
  const leafTip = (p: Vec, along: Vec, len: number) => add(p, mul(add(mul(along, Math.cos(t)), mul(nSide, Math.sin(t))), len));
  // Correderas: cuánto se ha corrido la hoja desde la jamba de las bisagras hacia su lado.
  const toOther = hinge === 'a' ? f.u : mul(f.u, -1);
  const slid = mul(toOther, -(1 - doorClosed(o)) * width);

  if (kind === 'ventana' || kind === 'balconera') {
    // Punto a t del principio del hueco y a k hacia dentro (negativo, hacia fuera) del eje del muro.
    const nIn = mul(f.n, inside ?? side);
    const at = (t: number, k: number) => add(add(f.a, mul(f.u, s + t)), mul(nIn, k));
    const seg = (key: string, p: Vec, q: Vec, className: string, style?: CSSProperties) => <line key={key} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={className} style={style} />;
    const dash = (a: number, b: number, w = 1): CSSProperties => ({ strokeWidth: w * px, strokeDasharray: `${a * px} ${b * px}` });
    const spec = { windowType, leaves, width, hinge };
    const ls = windowLeaves(spec);
    const parts: ReactNode[] = [<path key="box" d={polyPath(piecePolygon(f, s, e, thickness))} className="op-window" />];
    if (typeOfWindow(spec) === 'corredera') {
      // Dos carriles: cada hoja es una línea en el suyo (el de dentro, el 0), solapada con la vecina.
      ls.forEach((l, i) => parts.push(seg(`l${i}`, at(l.t0, ((l.track === 0 ? 1 : -1) * h) / 3), at(l.t1, ((l.track === 0 ? 1 : -1) * h) / 3), 'op-glass')));
    } else {
      // El vidrio (en la balconera, doble), un montante donde dos hojas no cierran una contra otra y, a
      // trazos, el giro de cada hoja hacia dentro desde la cara del muro. La oscilobatiente lleva además
      // una uve: bascula hacia dentro por arriba.
      for (const k of kind === 'ventana' ? [0] : [-h / 3, h / 3]) parts.push(seg(`g${k}`, at(0, k), at(width, k), 'op-glass'));
      ls.forEach((l, i) => {
        if (i + 1 < ls.length && !leavesMeet(ls, i)) parts.push(seg(`m${i}`, at(l.t1, -h), at(l.t1, h), 'op-glass'));
        const lw = l.t1 - l.t0;
        const hp = at(l.hinge === 'start' ? l.t0 : l.t1, h);
        const free = at(l.hinge === 'start' ? l.t1 : l.t0, h);
        const tip = add(hp, mul(nIn, lw));
        const sweep = cross(sub(tip, hp), sub(free, hp)) > 0 ? 1 : 0;
        parts.push(<path key={`a${i}`} d={`M${pt(tip)}A${f2(lw)} ${f2(lw)} 0 0 ${sweep} ${pt(free)}`} className="op-swing" style={dash(4, 3)} />);
        if (l.tilt) {
          const v = at((l.t0 + l.t1) / 2, h + Math.min(15, lw * 0.3));
          parts.push(<path key={`t${i}`} d={`M${pt(at(l.t0, h))}L${pt(v)}L${pt(at(l.t1, h))}`} className="op-swing" style={dash(2, 2)} />);
        }
      });
    }
    if (shutter) {
      // Persiana, por fuera: las guías en las jambas y las lamas entre ellas; bajada, una línea entera;
      // a media altura, a trazos; recogida en el cajón, de puntos.
      const g = Math.min(3, h * 0.45, width / 6);
      const k1 = -h + Math.min(0.8, h * 0.1);
      const k0 = k1 + g;
      const guide = (t: number) => polyPath([at(t, k0), at(t + g, k0), at(t + g, k1), at(t, k1)]);
      const down = shutterDown(shutter);
      parts.push(
        <path key="sg0" d={guide(0)} className="op-guide" />,
        <path key="sg1" d={guide(width - g)} className="op-guide" />,
        seg('sl', at(g, (k0 + k1) / 2), at(width - g, (k0 + k1) / 2), 'op-shutter', down === 1 ? { strokeWidth: 1.6 * px } : down > 0 ? dash(5, 3, 1.3) : dash(1.2, 2.4, 1.3)),
      );
    }
    return <g className={cls}>{parts}</g>;
  }

  if (kind === 'abatible') {
    const tip = add(hingeP, mul(nSide, width));
    const leaf = leafTip(hingeP, toOther, width);
    const sweep = cross(sub(tip, hingeP), sub(otherP, hingeP)) > 0 ? 1 : 0;
    return (
      <g className={cls}>
        {jamb(ps)}
        {jamb(pe)}
        <line x1={hingeP.x} y1={hingeP.y} x2={leaf.x} y2={leaf.y} className="op-leaf" />
        <path d={`M${pt(tip)}A${f2(width)} ${f2(width)} 0 0 ${sweep} ${pt(otherP)}`} className="op-arc" />
      </g>
    );
  }

  if (kind === 'doble') {
    // Dos hojas de medio ancho, una en cada jamba, abiertas hacia el mismo lado; sus arcos se juntan
    // en el centro. La exterior lleva el marco en el muro y va del color de las ventanas.
    const half = width / 2;
    const mid = add(f.a, mul(f.u, offset));
    const leaf = (p: Vec) => {
      const tip = add(p, mul(nSide, half));
      const at = leafTip(p, p === ps ? f.u : mul(f.u, -1), half);
      const sweep = cross(sub(tip, p), sub(mid, p)) > 0 ? 1 : 0;
      return (
        <>
          <line x1={p.x} y1={p.y} x2={at.x} y2={at.y} className="op-leaf" />
          <path d={`M${pt(tip)}A${f2(half)} ${f2(half)} 0 0 ${sweep} ${pt(mid)}`} className="op-arc" />
        </>
      );
    };
    return (
      <g className={`${cls} ${exterior ? 'op-ext' : ''}`}>
        {exterior ? <path d={polyPath(piecePolygon(f, s, e, thickness * 0.4))} className="op-window" /> : null}
        {jamb(ps)}
        {jamb(pe)}
        {leaf(ps)}
        {leaf(pe)}
      </g>
    );
  }

  if (kind === 'corredera') {
    // Hoja por fuera del muro, en el lado de apertura: recogida junto al hueco, tapándolo o a medias.
    const off = h + 3;
    const a = add(ps, slid);
    const b = add(pe, slid);
    const leaf = [add(a, mul(nSide, off)), add(b, mul(nSide, off)), add(b, mul(nSide, off + 4)), add(a, mul(nSide, off + 4))];
    return (
      <g className={cls}>
        {jamb(ps)}
        {jamb(pe)}
        <path d={polyPath(leaf)} className="op-slide" />
      </g>
    );
  }

  if (kind === 'empotrada') {
    // Hoja dentro del muro y, discontinuo, el hueco del tabique donde se esconde.
    const dir = hinge === 'a' ? mul(f.u, -1) : f.u;
    const pocketEnd = add(hingeP, mul(dir, width));
    const a = add(ps, slid);
    const b = add(pe, slid);
    const leaf = [add(a, mul(f.n, 2)), add(b, mul(f.n, 2)), add(b, mul(f.n, -2)), add(a, mul(f.n, -2))];
    const pocket = [add(hingeP, mul(f.n, h * 0.55)), add(pocketEnd, mul(f.n, h * 0.55)), add(pocketEnd, mul(f.n, -h * 0.55)), add(hingeP, mul(f.n, -h * 0.55))];
    return (
      <g className={cls}>
        {jamb(ps)}
        {jamb(pe)}
        <path d={polyPath(pocket)} className="op-pocket" style={{ strokeWidth: px, strokeDasharray: `${4 * px} ${3 * px}` }} />
        <path d={polyPath(leaf)} className="op-slide" />
      </g>
    );
  }

  // Paso sin puerta.
  return (
    <g className={cls}>
      {jamb(ps)}
      {jamb(pe)}
      <line x1={ps.x} y1={ps.y} x2={pe.x} y2={pe.y} className="op-pass" style={{ strokeWidth: px, strokeDasharray: `${4 * px} ${3 * px}` }} />
    </g>
  );
}

export const OpeningsLayer = memo(function OpeningsLayer({ plan, px }: { plan: Plan; px: number }) {
  return (
    <g pointerEvents="none">
      {Object.values(plan.openings).map((o) => {
        const w = plan.walls[o.wallId];
        if (!w) return null;
        return <OpeningSymbol key={o.id} f={wallFrame(plan, w)} {...o} inside={isWindowKind(o.kind) ? windowInside(plan, o) : undefined} thickness={w.thickness} px={px} />;
      })}
    </g>
  );
  // El lado interior de las ventanas sale de las estancias.
}, samePlanParts('nodes', 'walls', 'openings', 'rooms', 'structure', 'general'));

export function OpeningHighlight({ plan, opening, px }: { plan: Plan; opening: Opening; px: number }) {
  const w = plan.walls[opening.wallId];
  if (!w) return null;
  const f = wallFrame(plan, w);
  const [s, e] = openingRange(opening);
  return <path d={polyPath(piecePolygon(f, s, e, w.thickness + 8 * px))} className="sel-opening" pointerEvents="none" />;
}

// ---------------------------------------------------------------------------
// Cotas

interface DimProps {
  a: Vec;
  b: Vec;
  /** Desplazamiento perpendicular en cm. */
  offset: number;
  text: string;
  px: number;
  className?: string;
}

/** Cota con líneas de referencia y texto centrado, siempre legible. */
export function Dim({ a, b, offset, text, px, className }: DimProps) {
  const rot = useViewRotation();
  const d = sub(b, a);
  const l = Math.hypot(d.x, d.y);
  if (l < 1e-6) return null;
  const u = { x: d.x / l, y: d.y / l };
  const n = { x: -u.y, y: u.x };
  const a2 = add(a, mul(n, offset));
  const b2 = add(b, mul(n, offset));
  const mid = { x: (a2.x + b2.x) / 2, y: (a2.y + b2.y) / 2 };
  const ang = readableDeg((Math.atan2(u.y, u.x) * 180) / Math.PI, rot);
  const tick = 4 * px;
  const tk = (p: Vec) => {
    const t1 = add(p, mul({ x: u.x + n.x, y: u.y + n.y }, tick));
    const t2 = add(p, mul({ x: u.x + n.x, y: u.y + n.y }, -tick));
    return <line x1={t1.x} y1={t1.y} x2={t2.x} y2={t2.y} />;
  };
  return (
    <g className={`dim ${className ?? ''}`} style={{ strokeWidth: px }} pointerEvents="none">
      <line x1={a.x + n.x * Math.sign(offset) * 2 * px} y1={a.y + n.y * Math.sign(offset) * 2 * px} x2={a2.x + n.x * Math.sign(offset) * 3 * px} y2={a2.y + n.y * Math.sign(offset) * 3 * px} className="dim-ext" />
      <line x1={b.x + n.x * Math.sign(offset) * 2 * px} y1={b.y + n.y * Math.sign(offset) * 2 * px} x2={b2.x + n.x * Math.sign(offset) * 3 * px} y2={b2.y + n.y * Math.sign(offset) * 3 * px} className="dim-ext" />
      <line x1={a2.x} y1={a2.y} x2={b2.x} y2={b2.y} />
      {tk(a2)}
      {tk(b2)}
      <text
        x={mid.x}
        y={mid.y}
        transform={`rotate(${f2(ang)} ${f2(mid.x)} ${f2(mid.y)})`}
        dy={-4 * px}
        fontSize={11 * px}
        style={{ strokeWidth: 3 * px }}
        className="dim-text"
      >
        {text}
      </text>
    </g>
  );
}

/** Etiqueta de longitud junto a cada muro y medidas totales. */
export const AllDimsLayer = memo(function AllDimsLayer({ plan, px, skip }: { plan: Plan; px: number; skip?: Id | null }) {
  const rot = useViewRotation();
  const b = planBounds(plan);
  return (
    <g pointerEvents="none">
      {Object.values(plan.walls).map((w) => {
        const f = wallFrame(plan, w);
        if (w.id === skip || isSeparator(w) || f.length * (1 / px) < 28) return null;
        const mid = add(f.a, mul(f.u, f.length / 2));
        const p = add(mid, mul(f.n, w.thickness / 2 + 9 * px));
        const ang = readableDeg((Math.atan2(f.u.y, f.u.x) * 180) / Math.PI, rot);
        return (
          <text
            key={w.id}
            x={p.x}
            y={p.y}
            dy={3.5 * px}
            transform={`rotate(${f2(ang)} ${f2(p.x)} ${f2(p.y)})`}
            fontSize={10 * px}
            style={{ strokeWidth: 3 * px }}
            className="dim-text dim-wall"
          >
            {metres(f.length)}
          </text>
        );
      })}
      {b && (
        <>
          <Dim a={{ x: b.minX, y: b.minY }} b={{ x: b.maxX, y: b.minY }} offset={-28 * px} text={`≈ ${metres1(b.maxX - b.minX)} m`} px={px} className="dim-total" />
          <Dim a={{ x: b.minX, y: b.maxY }} b={{ x: b.minX, y: b.minY }} offset={-28 * px} text={`≈ ${metres1(b.maxY - b.minY)} m`} px={px} className="dim-total" />
        </>
      )}
    </g>
  );
}, WALL_PARTS);

/** Cotas encadenadas de un muro: tramos macizos y huecos, en cm. */
export function WallChainDims({ plan, wallId, px }: { plan: Plan; wallId: Id; px: number }) {
  const w = plan.walls[wallId];
  if (!w) return null;
  const f = wallFrame(plan, w);
  const stops = [0];
  for (const o of openingsOfWall(plan, wallId)) {
    const [s, e] = openingRange(o);
    stops.push(Math.max(0, s), Math.min(f.length, e));
  }
  stops.push(f.length);
  const off = w.thickness / 2 + 22 * px;
  const segs: [number, number][] = [];
  for (let i = 0; i < stops.length - 1; i++) if (stops[i + 1] - stops[i] > 0.5) segs.push([stops[i], stops[i + 1]]);
  const at = (d: number) => add(f.a, mul(f.u, d));
  return (
    <g>
      {segs.length > 1 &&
        segs.map(([s, e]) => <Dim key={`${s}-${e}`} a={at(s)} b={at(e)} offset={off} text={cm0(e - s)} px={px} className="dim-sel" />)}
      <Dim a={f.a} b={f.b} offset={segs.length > 1 ? off + 20 * px : off} text={`${metres(f.length)} m`} px={px} className="dim-sel" />
    </g>
  );
}

// ---------------------------------------------------------------------------
// Nudos

function sameIds(a: Iterable<Id>, b: Iterable<Id>): boolean {
  if (a === b) return true;
  const x = [...a];
  const y = [...b];
  return x.length === y.length && x.every((id, i) => id === y[i]);
}

/** Los ids llegan en una lista nueva en cada dibujo: se comparan por contenido. */
export const NodeDots = memo(
  function NodeDots({ plan, ids, px, className }: { plan: Plan; ids: Iterable<Id>; px: number; className: string }) {
    const out = [];
    for (const id of ids) {
      const n = plan.nodes[id];
      if (n) out.push(<circle key={id} cx={n.x} cy={n.y} r={4 * px} className={className} style={{ strokeWidth: 1.5 * px }} />);
    }
    return <g pointerEvents="none">{out}</g>;
  },
  (p, n) => p.plan.nodes === n.plan.nodes && p.px === n.px && p.className === n.className && sameIds(p.ids, n.ids),
);

export type { Selection };

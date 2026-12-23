// Muebles en el plano 2D: el símbolo de cada uno, su resaltado con el tirador para girarlo y la
// vista previa al colocarlo. Todo se dibuja en los ejes del mueble (ver furniture/catalog.ts).

import { memo } from 'react';
import { catalogItem, planOrder, type Prim } from '../furniture/catalog';
import { furnitureAxes } from '../model/furniture';
import type { Furniture, Plan, Vec } from '../model/types';
import { uprightAt, useViewRotation } from './viewRotation';
import { samePlanParts } from './planMemo';

type Shape = Pick<Furniture, 'type' | 'x' | 'y' | 'rotation' | 'width' | 'depth' | 'elevation' | 'mirror' | 'label' | 'figure'>;

const f2 = (v: number) => Math.round(v * 100) / 100;

/** Los muebles colgados (de 100 cm para arriba) van en discontinuo y sin relleno, como en los planos: no tapan lo de debajo. */
const HIGH = 100;

export function PrimShape({ p, dashed }: { p: Prim; dashed?: boolean }) {
  const dash = dashed || ('dash' in p && p.dash);
  const fill = dashed ? 'none' : 'fill' in p ? p.fill : undefined;
  const cls = `fu ${fill ? `fu-${fill}` : ''} ${dash ? 'fu-dash' : ''}`;
  if (p.k === 'line') return <line x1={f2(p.x1)} y1={f2(p.y1)} x2={f2(p.x2)} y2={f2(p.y2)} className={`fu fu-line ${dash ? 'fu-dash' : ''}`} />;
  const style = p.color && !dashed ? { fill: p.color } : undefined;
  if (p.k === 'rect') return <rect x={f2(p.x)} y={f2(p.y)} width={f2(p.w)} height={f2(p.h)} rx={p.r ? f2(p.r) : undefined} className={cls} style={style} />;
  if (p.k === 'poly') return <polygon points={p.pts.map(([x, y]) => `${f2(x)},${f2(y)}`).join(' ')} className={cls} style={style} />;
  return <ellipse cx={f2(p.cx)} cy={f2(p.cy)} rx={f2(p.rx)} ry={f2(p.ry)} className={cls} style={style} />;
}

/** Transformación de los ejes del mueble (esquina trasera izquierda en el origen) al plano. */
export const furnitureTransform = (f: Pick<Shape, 'x' | 'y' | 'rotation' | 'width' | 'depth' | 'mirror'>): string =>
  `translate(${f2(f.x)} ${f2(f.y)}) rotate(${f2(f.rotation)})${f.mirror ? ' scale(-1 1)' : ''} translate(${f2(-f.width / 2)} ${f2(-f.depth / 2)})`;

export const FurnitureSymbol = memo(function FurnitureSymbol({ f, className, id }: { f: Shape; className?: string; id?: string }) {
  const item = catalogItem(f.type);
  const dashed = f.elevation >= HIGH;
  return (
    <g transform={furnitureTransform(f)} className={className} data-furniture={id}>
      {item.plan(f.width, f.depth, f).map((p, i) => (
        <PrimShape key={i} p={p} dashed={dashed} />
      ))}
    </g>
  );
});

export const FurnitureLayer = memo(function FurnitureLayer({ plan, px }: { plan: Plan; px: number }) {
  const view = useViewRotation();
  // Lo más bajo primero: lo que queda debajo de otro mueble (la silla bajo la mesa) se tapa.
  const list = planOrder(Object.values(plan.furniture));
  return (
    <g pointerEvents="none" className="furniture">
      {list.map((f) => (
        <FurnitureSymbol key={f.id} f={f} id={f.id} />
      ))}
      {list.map((f) => {
        // Las piezas a medida no tienen dibujo propio: llevan su nombre.
        if (!f.label || (f.type !== 'caja' && f.type !== 'cilindro')) return null;
        if (Math.min(f.width, f.depth) / px < 24) return null;
        return (
          <text key={`t-${f.id}`} x={f.x} y={f.y} dy={3.5 * px} transform={uprightAt(view, f.x, f.y)} fontSize={10 * px} className="fu-label" style={{ strokeWidth: 3 * px }}>
            {f.label}
          </text>
        );
      })}
    </g>
  );
}, samePlanParts('furniture'));

/** Posición del tirador de giro: delante del frente del mueble, a 22 px. */
export function rotateHandle(f: Pick<Furniture, 'x' | 'y' | 'rotation' | 'depth'>, px: number): { edge: Vec; handle: Vec } {
  const { uy } = furnitureAxes(f.rotation);
  const edge = { x: f.x + (uy.x * f.depth) / 2, y: f.y + (uy.y * f.depth) / 2 };
  return { edge, handle: { x: edge.x + uy.x * 22 * px, y: edge.y + uy.y * 22 * px } };
}

export function FurnitureHighlight({ f, px, className, handle }: { f: Pick<Furniture, 'x' | 'y' | 'rotation' | 'width' | 'depth'>; px: number; className: string; handle?: boolean }) {
  const pad = 3 * px;
  const h = handle ? rotateHandle(f, px) : null;
  return (
    <g pointerEvents="none">
      <rect
        transform={furnitureTransform({ ...f, mirror: false })}
        x={-pad}
        y={-pad}
        width={f.width + pad * 2}
        height={f.depth + pad * 2}
        className={className}
        style={{ strokeWidth: 1.5 * px }}
      />
      {h && (
        <>
          <line x1={h.edge.x} y1={h.edge.y} x2={h.handle.x} y2={h.handle.y} className="fu-handle-line" style={{ strokeWidth: px }} />
          <circle cx={h.handle.x} cy={h.handle.y} r={5 * px} className="fu-handle" style={{ strokeWidth: 1.5 * px }} />
        </>
      )}
    </g>
  );
}

type Frame = Pick<Furniture, 'x' | 'y' | 'rotation' | 'width' | 'depth'>;

/** Holgura del recuadro de un grupo alrededor de sus elementos, en píxeles. */
const GROUP_PAD = 8;

/** Tirador de giro de un grupo: delante de su recuadro, como el de un mueble. */
export const groupHandle = (frame: Frame, px: number) => rotateHandle({ ...frame, depth: frame.depth + GROUP_PAD * 2 * px }, px);

/** Recuadro de trazos de un grupo y, si se pide, su tirador de giro. */
export function GroupHighlight({ frame, px, className, handle }: { frame: Frame; px: number; className: string; handle?: boolean }) {
  const pad = GROUP_PAD * px;
  const h = handle ? groupHandle(frame, px) : null;
  return (
    <g pointerEvents="none">
      <rect
        transform={furnitureTransform({ ...frame, mirror: false })}
        x={-pad}
        y={-pad}
        width={frame.width + pad * 2}
        height={frame.depth + pad * 2}
        rx={4 * px}
        className={className}
        style={{ strokeWidth: 1.5 * px, strokeDasharray: `${7 * px} ${4 * px}` }}
      />
      {h && (
        <>
          <line x1={h.edge.x} y1={h.edge.y} x2={h.handle.x} y2={h.handle.y} className="fu-handle-line" style={{ strokeWidth: px }} />
          <circle cx={h.handle.x} cy={h.handle.y} r={5 * px} className="fu-handle" style={{ strokeWidth: 1.5 * px }} />
        </>
      )}
    </g>
  );
}

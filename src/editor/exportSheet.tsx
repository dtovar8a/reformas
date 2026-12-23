// Hoja del plano a escala para imprimir (o guardar en PDF desde el diálogo de impresión) y para
// descargar en PNG. Es un SVG con las mismas capas que el lienzo, en una hoja A4 o A3 con márgenes y
// un cajetín (proyecto, plano, fecha, escala, superficies y escala gráfica).
//
// Unidades: la hoja va en milímetros por fuera (width/height) y, por dentro, en píxeles CSS
// (0,2646 mm), como la pantalla: así los textos y los grosores de línea de las capas salen igual que
// en el lienzo. Se carga aparte (import dinámico) con el renderizador de React a texto.

import { useLayoutEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { diffWalls } from '../model/diff';
import { furnitureCorners } from '../model/furniture';
import { date, num2 } from '../model/format';
import { planBounds } from '../model/plan';
import { detectRooms } from '../model/rooms';
import type { Plan, Vec } from '../model/types';
import { FixturesLayer } from './FixturesLayer';
import { StructureLayer } from './StructureLayer';
import { structureFootprint } from '../model/structure';
import { rotate } from '../model/geometry';
import { ViewRotation } from './viewRotation';
import { FurnitureLayer } from './FurnitureLayer';
import { AddedLayer, AllDimsLayer, Defs, DemolishedLayer, OpeningsLayer, RoomLabels, RoomsLayer, SeparatorsLayer, WallsLayer } from './Layers';

export type Paper = 'A4' | 'A3';
export type Orientation = 'auto' | 'h' | 'v';

/** Medidas de la hoja en horizontal, en mm. */
export const PAPERS: Record<Paper, [number, number]> = { A4: [297, 210], A3: [420, 297] };
/** Escalas normalizadas (1:n). */
export const SCALES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000];

/** mm por píxel CSS. */
const MM = 25.4 / 96;
const MARGIN = 10;
const TITLE_H = 18;
const GAP = 4;
/** Hueco alrededor del plano para las cotas, en mm de papel. */
const DIM_PAD = 13;

export interface SheetOptions {
  paper: Paper;
  orientation: Orientation;
  /** Escala 1:n; 0 para la mayor normalizada que quepa. */
  scale: number;
  dims: boolean;
  rooms: boolean;
  furniture: boolean;
  fixtures: boolean;
  /** Giro del plano en la hoja, en grados (horario), como la vista 2D; sin poner, derecho. */
  rotation?: number;
}

export interface SheetInfo {
  project: string;
  address: string;
  /** Qué plano es: «Borrador», «v2 · Estado reformado»… */
  source: string;
  /** Fecha ISO. */
  date: string;
}

export interface SheetLayout {
  /** Hoja en mm. */
  w: number;
  h: number;
  orientation: 'h' | 'v';
  scale: number;
  /** El plano cabe en la hoja a esa escala. */
  fits: boolean;
  /** Mayor escala normalizada que cabe en esta hoja y orientación (null si ni la menor). */
  bestScale: number | null;
  /** Caja del plano en cm (con el plano girado, la del plano girado). */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

/** Caja de lo que se dibuja: muros, estructura, muebles e instalaciones (girado, si se gira en la hoja). */
function contentBounds(plan: Plan, opts: SheetOptions): SheetLayout['bounds'] | null {
  const b = planBounds(plan);
  const pts: Vec[] = [];
  // Las esquinas de la caja de los muros: ahí van las cotas totales.
  if (b) pts.push({ x: b.minX, y: b.minY }, { x: b.maxX, y: b.minY }, { x: b.maxX, y: b.maxY }, { x: b.minX, y: b.maxY });
  if (opts.furniture) for (const f of Object.values(plan.furniture)) pts.push(...furnitureCorners(f));
  if (opts.fixtures) for (const f of Object.values(plan.fixtures)) pts.push(f);
  for (const e of Object.values(plan.structure)) pts.push(...structureFootprint(e));
  if (!pts.length) return null;
  const out = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const rot = opts.rotation ?? 0;
  for (const q of pts) {
    const p = rot ? rotate(q, rot) : q;
    out.minX = Math.min(out.minX, p.x);
    out.minY = Math.min(out.minY, p.y);
    out.maxX = Math.max(out.maxX, p.x);
    out.maxY = Math.max(out.maxY, p.y);
  }
  return out;
}

/** Zona de dibujo de la hoja en mm (sin márgenes, cajetín ni el hueco de las cotas). */
function drawArea(w: number, h: number, dims: boolean) {
  const pad = dims ? DIM_PAD : 4;
  return { x: MARGIN + pad, y: MARGIN + pad, w: w - 2 * MARGIN - 2 * pad, h: h - 2 * MARGIN - TITLE_H - GAP - 2 * pad };
}

export function layoutSheet(plan: Plan, opts: SheetOptions): SheetLayout | null {
  const bounds = contentBounds(plan, opts);
  if (!bounds) return null;
  const bw = Math.max(1, bounds.maxX - bounds.minX);
  const bh = Math.max(1, bounds.maxY - bounds.minY);
  const [pw, ph] = PAPERS[opts.paper];
  const best = (o: 'h' | 'v') => {
    const a = o === 'h' ? drawArea(pw, ph, opts.dims) : drawArea(ph, pw, opts.dims);
    // 1:n → 1 cm del plano son 10/n mm de papel.
    return SCALES.find((n) => (bw * 10) / n <= a.w && (bh * 10) / n <= a.h) ?? null;
  };
  const orientation: 'h' | 'v' =
    opts.orientation !== 'auto' ? opts.orientation : (best('v') ?? Infinity) < (best('h') ?? Infinity) ? 'v' : best('h') === null && best('v') === null ? (bh > bw ? 'v' : 'h') : 'h';
  const [w, h] = orientation === 'h' ? [pw, ph] : [ph, pw];
  const bestScale = best(orientation);
  const scale = opts.scale || bestScale || SCALES[SCALES.length - 1];
  const a = drawArea(w, h, opts.dims);
  const fits = (bw * 10) / scale <= a.w + 1e-6 && (bh * 10) / scale <= a.h + 1e-6;
  return { w, h, orientation, scale, fits, bestScale, bounds };
}

/** Escala gráfica: tramos de 1, 2, 5 o 10 m hasta unos 50 mm. */
function scaleBarSteps(scale: number): { step: number; n: number } {
  const mmPerM = 1000 / scale;
  const step = [0.5, 1, 2, 5, 10, 20].find((s) => s * mmPerM >= 8) ?? 20;
  const n = Math.max(2, Math.min(5, Math.floor(50 / (step * mmPerM))));
  return { step, n };
}

const U = (mm: number) => mm / MM;
const fmt = (v: number) => Math.round(v * 100) / 100;

export function Sheet({ plan, refPlan, layout, opts, info, css }: { plan: Plan; refPlan: Plan | null; layout: SheetLayout; opts: SheetOptions; info: SheetInfo; css?: string }) {
  const W = U(layout.w);
  const H = U(layout.h);
  const area = drawArea(layout.w, layout.h, opts.dims);
  // Píxeles CSS por cm del plano y cm por píxel (el «px» de las capas, como en el lienzo).
  const zoom = 10 / layout.scale / MM;
  const px = 1 / zoom;
  const b = layout.bounds;
  const tx = U(area.x + area.w / 2) - ((b.minX + b.maxX) / 2) * zoom;
  const ty = U(area.y + area.h / 2) - ((b.minY + b.maxY) / 2) * zoom;
  // Girado como la vista: la caja (b) ya es la del plano girado.
  const rot = opts.rotation ?? 0;
  const roomsRes = detectRooms(plan);
  const obras = refPlan ? diffWalls(refPlan, plan) : null;
  const interior = roomsRes.rooms.filter((r) => r.use !== 'exterior').reduce((s, r) => s + r.area, 0);

  // Cajetín.
  const tbX = U(MARGIN);
  const tbY = H - U(MARGIN + TITLE_H);
  const tbW = W - U(2 * MARGIN);
  const tbH = U(TITLE_H);
  const c1 = tbW * 0.42;
  const c2 = tbW * 0.27;
  const { step, n } = scaleBarSteps(layout.scale);
  const segU = U((step * 1000) / layout.scale);
  const text = (size: number, weight = 400, extra?: CSSProperties): CSSProperties => ({ fontSize: size, fontWeight: weight, fill: '#1a2129', ...extra });
  const mono = { fontFamily: "'IBM Plex Mono', ui-monospace, monospace" };
  const display = { fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif" };
  const body = { fontFamily: "'Public Sans', system-ui, sans-serif" };

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={`${layout.w}mm`}
      height={`${layout.h}mm`}
      viewBox={`0 0 ${fmt(W)} ${fmt(H)}`}
      data-theme="light"
      className="sheet"
      data-scale={layout.scale}
    >
      {/* Sin CDATA: al sacar el SVG con innerHTML, el navegador ya escapa < y & del CSS (un CDATA saldría
          escapado, «&lt;![CDATA[», y se comería la primera regla: la de los colores). */}
      {css && <style>{css}</style>}
      <rect width={fmt(W)} height={fmt(H)} fill="#fff" />
      <Defs px={px} />
      <rect x={U(MARGIN)} y={U(MARGIN)} width={fmt(W - U(2 * MARGIN))} height={fmt(H - U(2 * MARGIN))} fill="none" stroke="#1a2129" strokeWidth={1} />
      <ViewRotation.Provider value={rot}>
      <g className="sheet-plan" transform={`translate(${fmt(tx)} ${fmt(ty)}) scale(${zoom})${rot ? ` rotate(${fmt(rot)})` : ''}`} style={{ ['--px' as string]: px }}>
        {opts.rooms && <RoomsLayer rooms={roomsRes.rooms} />}
        {obras && <DemolishedLayer segs={obras.demolished} px={px} />}
        {opts.furniture && <FurnitureLayer plan={plan} px={px} />}
        <WallsLayer plan={plan} />
        <SeparatorsLayer plan={plan} px={px} />
        <StructureLayer plan={plan} px={px} />
        {obras && <AddedLayer segs={obras.added} />}
        <OpeningsLayer plan={plan} px={px} />
        {opts.fixtures && <FixturesLayer plan={plan} px={px} />}
        {opts.rooms && <RoomLabels rooms={roomsRes.rooms} orphans={[]} plan={plan} px={px} print />}
        {opts.dims && <AllDimsLayer plan={plan} px={px} />}
      </g>
      </ViewRotation.Provider>
      <g className="sheet-title">
        <rect x={tbX} y={tbY} width={fmt(tbW)} height={fmt(tbH)} fill="#fff" stroke="#1a2129" strokeWidth={1} />
        <line x1={tbX + c1} y1={tbY} x2={tbX + c1} y2={tbY + tbH} stroke="#1a2129" strokeWidth={0.7} />
        <line x1={tbX + c1 + c2} y1={tbY} x2={tbX + c1 + c2} y2={tbY + tbH} stroke="#1a2129" strokeWidth={0.7} />
        <text x={tbX + 10} y={tbY + 24} style={text(19, 700, display)}>
          {info.project}
        </text>
        <text x={tbX + 10} y={tbY + 46} style={text(11, 400, { ...body, fill: '#5a6672' })}>
          {info.address}
        </text>
        <text x={tbX + c1 + 10} y={tbY + 21} style={text(10, 600, { ...display, letterSpacing: 1, fill: '#5a6672' })}>
          PLANTA
        </text>
        <text x={tbX + c1 + 10} y={tbY + 38} style={text(13, 600, body)}>
          {info.source}
        </text>
        <text x={tbX + c1 + 10} y={tbY + 55} style={text(10, 400, { ...body, fill: '#5a6672' })}>
          {date(info.date)}
        </text>
        <text x={tbX + c1 + c2 + 10} y={tbY + 21} style={text(13, 700, display)}>
          {`E 1:${layout.scale} · ${opts.paper}`}
        </text>
        <text x={tbX + c1 + c2 + 10} y={tbY + 37} style={text(10, 400, { ...mono, fill: '#1a2129' })}>
          {`Útil ${num2(fmt(interior))} m² · Construida ${num2(fmt(roomsRes.built))} m²`}
        </text>
        <g transform={`translate(${fmt(tbX + c1 + c2 + 10)} ${fmt(tbY + 47)})`} data-testid="scale-bar">
          {Array.from({ length: n }, (_, i) => (
            <rect key={i} x={fmt(i * segU)} y={0} width={fmt(segU)} height={4} fill={i % 2 ? '#fff' : '#1a2129'} stroke="#1a2129" strokeWidth={0.6} />
          ))}
          {Array.from({ length: n + 1 }, (_, i) => (
            <text key={i} x={fmt(i * segU)} y={13} style={text(7.5, 400, { ...mono, textAnchor: 'middle' })}>
              {num2(i * step)}
            </text>
          ))}
          <text x={fmt(n * segU + 8)} y={5} style={text(7.5, 400, mono)}>
            m
          </text>
        </g>
      </g>
    </svg>
  );
}

/**
 * CSS de la aplicación para meter en la hoja: las capas se pintan con sus clases. Sin @font-face
 * (dentro de una imagen SVG no se cargan) y con las líneas de puertas y ventanas a escala.
 */
export function sheetCss(): string {
  const parts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    // Sin @media: ni el tema oscuro ni la disposición para pantallas pequeñas cuentan en la hoja.
    for (const r of Array.from(rules)) if (!(r instanceof CSSFontFaceRule) && !(r instanceof CSSImportRule) && !(r instanceof CSSMediaRule)) parts.push(r.cssText);
  }
  // En el lienzo, las líneas de los huecos no engordan con el zoom; en la hoja van con --px (cm por píxel).
  parts.push(`.sheet-plan .op line, .sheet-plan .op path { vector-effect: none; }
.sheet-plan .op-jamb { stroke-width: calc(1.2 * var(--px)); }
.sheet-plan .op-leaf { stroke-width: calc(1.7 * var(--px)); }
.sheet-plan .op-arc { stroke-width: calc(1 * var(--px)); }
.sheet-plan .op-window { stroke-width: calc(1.7 * var(--px)); }
.sheet-plan .op-glass { stroke-width: calc(1.2 * var(--px)); }
.sheet-plan .op-slide { stroke-width: calc(1.3 * var(--px)); }
.sheet-plan .op-entry .op-leaf { stroke-width: calc(2.6 * var(--px)); }`);
  return parts.join('\n');
}

export interface SheetInput {
  plan: Plan;
  refPlan: Plan | null;
  opts: SheetOptions;
  info: SheetInfo;
}

/**
 * Dibuja la hoja en un nodo suelto, fuera de la página (su CSS no toca el resto), y pasa su SVG, con
 * el CSS dentro, a onSvg cada vez que cambia. Así no hace falta el renderizador de servidor de React.
 */
export function SheetMarkup({ input, layout, css, onSvg }: { input: SheetInput; layout: SheetLayout; css: string; onSvg: (svg: string) => void }) {
  const [host] = useState(() => document.createElement('div'));
  useLayoutEffect(() => onSvg(host.innerHTML), [host, input, layout, css, onSvg]);
  return createPortal(<Sheet plan={input.plan} refPlan={input.refPlan} layout={layout} opts={input.opts} info={input.info} css={css} />, host);
}

/** Imprime la hoja desde un marco oculto: el diálogo del navegador deja guardarla en PDF. */
export async function printSheet(svg: string, layout: SheetLayout, title: string): Promise<void> {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const win = frame.contentWindow!;
  const doc = win.document;
  // Las hojas de estilo de la página, para las fuentes (las capas ya llevan su CSS dentro del SVG).
  const links = Array.from(document.styleSheets)
    .map((s) => s.href)
    .filter((h): h is string => !!h)
    .map((h) => `<link rel="stylesheet" href="${h}">`)
    .join('');
  const esc = title.replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'));
  doc.open();
  doc.write(
    `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><base href="${document.baseURI}"><title>${esc}</title>${links}` +
      `<style>@page{size:${layout.w}mm ${layout.h}mm;margin:0}html,body{margin:0;background:#fff}svg{display:block}</style></head><body>${svg}</body></html>`,
  );
  doc.close();
  await new Promise<void>((resolve) => {
    if (doc.readyState === 'complete') resolve();
    else win.addEventListener('load', () => resolve(), { once: true });
    window.setTimeout(resolve, 3000);
  });
  await doc.fonts?.ready.catch(() => undefined);
  const cleanup = () => window.setTimeout(() => frame.remove(), 500);
  win.addEventListener('afterprint', cleanup, { once: true });
  window.setTimeout(() => frame.isConnected && frame.remove(), 120000);
  win.focus();
  win.print();
}

/** La hoja en PNG, a `dpi` puntos por pulgada. */
export async function sheetPng(svg: string, layout: SheetLayout, dpi = 150): Promise<Blob> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const cw = Math.round((layout.w / 25.4) * dpi);
  const ch = Math.round((layout.h / 25.4) * dpi);
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, cw, ch);
  g.drawImage(img, 0, 0, cw, ch);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
  if (!blob) throw new Error('No se ha podido generar la imagen.');
  return blob;
}

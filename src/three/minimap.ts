// Plano pequeño del paseo: las estancias, los muros (con sus pasos abiertos) y los muebles en planta,
// y dónde está quien pasea y hacia dónde mira. Orientado como el plano (y hacia abajo). Lo fijo se
// dibuja una vez aparte y en cada fotograma solo se pone encima la marca.

import type { Vec } from '../model/types';
import type { Block, WalkSetup } from '../model/walk';

export interface MiniMap {
  rooms: Vec[][];
  blocks: Block[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const PAD = 8;

export function miniMap(setup: WalkSetup): MiniMap {
  const rooms = setup.places.map((p) => p.polygon);
  const pts = [...rooms.flat(), ...setup.blocks.filter((b) => b.kind === 'wall').flatMap(corners)];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { rooms, blocks: setup.blocks, minX: Math.min(...xs, 0), minY: Math.min(...ys, 0), maxX: Math.max(...xs, 100), maxY: Math.max(...ys, 100) };
}

function corners(b: Block): Vec[] {
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([i, j]) => ({ x: b.c.x + b.ux.x * b.hw * i + b.uy.x * b.hd * j, y: b.c.y + b.ux.y * b.hw * i + b.uy.y * b.hd * j }));
}

/** Escala y origen para que el plano quepa en w × h píxeles CSS, centrado. */
function fit(m: MiniMap, w: number, h: number) {
  const k = Math.min((w - 2 * PAD) / Math.max(1, m.maxX - m.minX), (h - 2 * PAD) / Math.max(1, m.maxY - m.minY));
  return { k, ox: (w - (m.maxX - m.minX) * k) / 2 - m.minX * k, oy: (h - (m.maxY - m.minY) * k) / 2 - m.minY * k };
}

/** Punto del plano bajo un punto del dibujo (en píxeles CSS desde su esquina). */
export function mapToPlan(m: MiniMap, w: number, h: number, px: number, py: number): Vec {
  const { k, ox, oy } = fit(m, w, h);
  return { x: (px - ox) / k, y: (py - oy) / k };
}

/** Lienzo con lo fijo del plano, al tamaño del de destino (con su densidad de píxeles). */
export function paintMap(m: MiniMap, target: HTMLCanvasElement): HTMLCanvasElement {
  const w = target.clientWidth;
  const h = target.clientHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(w * dpr));
  out.height = Math.max(1, Math.round(h * dpr));
  const g = out.getContext('2d')!;
  g.scale(dpr, dpr);
  const css = getComputedStyle(target);
  const color = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const { k, ox, oy } = fit(m, w, h);
  const path = (pts: Vec[]) => {
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(ox + p.x * k, oy + p.y * k) : g.moveTo(ox + p.x * k, oy + p.y * k)));
    g.closePath();
  };
  g.fillStyle = color('--paper', '#fff');
  for (const r of m.rooms) {
    path(r);
    g.fill();
  }
  g.fillStyle = color('--hair', '#ccc');
  for (const b of m.blocks) {
    if (b.kind !== 'furniture') continue;
    path(corners(b));
    g.fill();
  }
  g.fillStyle = color('--text', '#222');
  for (const b of m.blocks) {
    if (b.kind === 'furniture') continue;
    path(corners(b));
    g.fill();
  }
  return out;
}

/** Lo fijo y, encima, la marca: un punto y el campo de visión (de `fov` radianes) hacia `yaw`. */
export function drawMap(m: MiniMap, target: HTMLCanvasElement, base: HTMLCanvasElement, pos: Vec, yaw: number, fov: number): void {
  const w = target.clientWidth;
  const h = target.clientHeight;
  const dpr = base.width / Math.max(1, w);
  if (target.width !== base.width || target.height !== base.height) {
    target.width = base.width;
    target.height = base.height;
  }
  const g = target.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, target.width, target.height);
  g.drawImage(base, 0, 0);
  g.scale(dpr, dpr);
  const { k, ox, oy } = fit(m, w, h);
  const x = ox + pos.x * k;
  const y = oy + pos.y * k;
  const accent = getComputedStyle(target).getPropertyValue('--accent').trim() || '#2a6fdb';
  const reach = 34;
  g.fillStyle = accent;
  g.globalAlpha = 0.28;
  g.beginPath();
  g.moveTo(x, y);
  g.arc(x, y, reach, yaw - fov / 2, yaw + fov / 2);
  g.closePath();
  g.fill();
  g.globalAlpha = 1;
  g.beginPath();
  g.arc(x, y, 4.5, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = getComputedStyle(target).getPropertyValue('--paper').trim() || '#fff';
  g.lineWidth = 1.5;
  g.stroke();
}

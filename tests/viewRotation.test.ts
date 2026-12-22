// Girar la vista 2D: el plano no cambia; cambian la pantalla, el encuadre, los textos (derechos), lo que
// se guarda con el proyecto y la hoja impresa.

import { beforeEach, describe, expect, it } from 'vitest';
import { addWall, type Target, type WallProps } from '../src/model/plan';
import type { Plan } from '../src/model/types';
import type { FileStore } from '../src/storage/fileStore';
import { Repository } from '../src/storage/repository';
import { flushSave, useEditor } from '../src/state/editor';
import {
  alignedRot,
  fitPoints,
  isAligned,
  normRot,
  readableDeg,
  rotLabel,
  screenDeltaToWorld,
  screenToWorld,
  visibleBounds,
  worldToScreen,
  type View,
} from '../src/state/viewMath';
import { layoutSheet, sheetSvg, type SheetOptions } from '../src/editor/exportSheet';

class MemoryStore implements FileStore {
  readonly kind = 'navegador';
  readonly label = 'memoria';
  files = new Map<string, string | Blob>();
  private children(path: string): string[] {
    const pre = path ? `${path}/` : '';
    return [...this.files.keys()].filter((k) => k.startsWith(pre)).map((k) => k.slice(pre.length));
  }
  async listDirs(path: string) {
    return [...new Set(this.children(path).filter((r) => r.includes('/')).map((r) => r.split('/')[0]))];
  }
  async listFiles(path: string) {
    return this.children(path).filter((r) => !r.includes('/'));
  }
  async readText(path: string) {
    const v = this.files.get(path);
    return v === undefined ? null : typeof v === 'string' ? v : await v.text();
  }
  async readBlob(path: string) {
    const v = this.files.get(path);
    return v === undefined ? null : typeof v === 'string' ? new Blob([v]) : v;
  }
  async write(path: string, data: string | Blob) {
    this.files.set(path, data);
  }
  async remove(path: string) {
    this.files.delete(path);
  }
  async removeDir(path: string) {
    for (const k of [...this.files.keys()]) if (k.startsWith(`${path}/`)) this.files.delete(k);
  }
}

const vp = { w: 800, h: 600 };
const close = (a: { x: number; y: number }, b: { x: number; y: number }, eps = 1e-6) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
  expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(eps * 10);
};

describe('girar la vista (cuentas)', () => {
  it('con la vista girada 90°, lo que está a la derecha en el plano se ve abajo', () => {
    const v: View = { x: 100, y: 50, zoom: 2, rot: 90 };
    close(worldToScreen({ x: 100, y: 50 }, v, vp), { x: 400, y: 300 });
    close(worldToScreen({ x: 110, y: 50 }, v, vp), { x: 400, y: 320 });
    // Y lo de arriba (y menor), a la derecha.
    close(worldToScreen({ x: 100, y: 40 }, v, vp), { x: 420, y: 300 });
  });

  it('de pantalla al plano y vuelta, con cualquier giro', () => {
    for (const rot of [0, 90, 180, 270, 33.3]) {
      const v: View = { x: -20, y: 300, zoom: 0.7, rot };
      const p = { x: 123.4, y: -56.7 };
      close(screenToWorld(worldToScreen(p, v, vp), v, vp), p);
    }
  });

  it('un arrastre en pantalla se pasa al plano girado', () => {
    // Girada 90°: arrastrar hacia abajo en pantalla es ir hacia +x en el plano.
    close(screenDeltaToWorld({ x: 0, y: 20 }, { x: 0, y: 0, zoom: 2, rot: 90 }), { x: 10, y: 0 });
    close(screenDeltaToWorld({ x: 20, y: 0 }, { x: 0, y: 0, zoom: 2, rot: 0 }), { x: 10, y: 0 });
  });

  it('lo que se ve: girada 90°, la caja del plano tiene el ancho y el alto cambiados', () => {
    const b = visibleBounds({ x: 0, y: 0, zoom: 1, rot: 90 }, vp);
    expect(b.maxX - b.minX).toBeCloseTo(600, 6);
    expect(b.maxY - b.minY).toBeCloseTo(800, 6);
  });

  it('encaja el plano girado: un piso alargado cabe más grande de lado', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 1000 },
      { x: 0, y: 1000 },
    ];
    const a = fitPoints(pts, vp, 0);
    const b = fitPoints(pts, vp, 90);
    expect(b.zoom).toBeGreaterThan(a.zoom * 1.3);
    expect(b.rot).toBe(90);
    // El centro de la pantalla es el centro del piso en los dos casos.
    close({ x: a.x, y: a.y }, { x: 200, y: 500 });
    close({ x: b.x, y: b.y }, { x: 200, y: 500 });
    // Y todo cabe en pantalla.
    for (const p of pts.map((q) => worldToScreen(q, b, vp))) {
      expect(p.x).toBeGreaterThanOrEqual(47.9);
      expect(p.x).toBeLessThanOrEqual(vp.w - 47.9);
      expect(p.y).toBeGreaterThanOrEqual(47.9);
      expect(p.y).toBeLessThanOrEqual(vp.h - 47.9);
    }
  });

  it('los textos se leen de izquierda a derecha en pantalla', () => {
    const screen = (deg: number, rot: number) => normRot(readableDeg(deg, rot) + rot);
    const ok = (s: number) => s <= 90.01 || s >= 270.01;
    for (const rot of [0, 45, 90, 135, 180, 225, 270, 315, 12.5])
      for (let deg = -180; deg < 180; deg += 15) {
        const s = screen(deg, rot);
        expect(ok(s), `muro a ${deg}°, vista a ${rot}° → ${s}°`).toBe(true);
        // Sigue la dirección del muro (o la contraria).
        expect(Math.abs(Math.sin(((readableDeg(deg, rot) - deg) * Math.PI) / 180))).toBeLessThan(1e-9);
      }
    // Sin girar, como siempre: un muro hacia la izquierda se rotula hacia la derecha.
    expect(readableDeg(180, 0)).toBeCloseTo(0, 9);
    expect(readableDeg(90, 0)).toBeCloseTo(90, 9);
    expect(readableDeg(-90, 0)).toBeCloseTo(90, 9);
  });

  it('alinear la vista con un muro en diagonal: el giro más corto que lo pone recto', () => {
    expect(alignedRot(30, 0)).toBeCloseTo(330, 9);
    expect(isAligned(30, 330)).toBe(true);
    expect(isAligned(30, 0)).toBe(false);
    expect(alignedRot(60, 0)).toBeCloseTo(30, 9);
    expect(alignedRot(0, 90)).toBe(90);
    expect(isAligned(0, 90)).toBe(true);
    expect(isAligned(90, 0)).toBe(true);
  });

  it('el texto del giro', () => {
    expect(rotLabel(90)).toBe('90°');
    expect(rotLabel(-90)).toBe('270°');
    expect(rotLabel(12.5)).toBe('12,5°');
    expect(rotLabel(359.99)).toBe('0°');
  });
});

const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });
const st = () => useEditor.getState();

let store: MemoryStore;
let repo: Repository;
let dir: string;

beforeEach(async () => {
  store = new MemoryStore();
  repo = new Repository(store);
  dir = (await repo.create({ name: 'Piso', address: '', notes: '' })).dir;
  await st().openProject(repo, dir);
  st().setViewport(vp);
  // Un piso de 4 × 10 m.
  st().commitPlan((p: Plan) => {
    let q = addWall(p, free(0, 0), free(400, 0), T).plan;
    q = addWall(q, free(400, 0), free(400, 1000), T).plan;
    q = addWall(q, free(400, 1000), free(0, 1000), T).plan;
    return addWall(q, free(0, 1000), free(0, 0), T).plan;
  });
  st().fitView();
});

describe('girar la vista (editor)', () => {
  it('gira alrededor del centro de la pantalla sin tocar el plano', () => {
    const plan = st().doc.plan;
    const before = st().view;
    st().rotateView(90);
    expect(st().view).toMatchObject({ x: before.x, y: before.y, zoom: before.zoom, rot: 90 });
    st().rotateView(-180);
    expect(st().view.rot).toBe(270);
    expect(st().doc.plan).toBe(plan);
    // No es una obra: no se deshace.
    expect(st().past).toHaveLength(1);
  });

  it('el zoom con la rueda deja quieto el punto bajo el cursor, también girada', () => {
    st().setViewRotation(90);
    const cursor = { x: 610, y: 140 };
    const w0 = screenToWorld(cursor, st().view, st().viewport);
    st().zoomAt(cursor, 1.7);
    close(screenToWorld(cursor, st().view, st().viewport), w0, 1e-5);
    expect(st().view.rot).toBe(90);
  });

  it('encajar respeta el giro', () => {
    const z0 = st().view.zoom;
    st().setViewRotation(90);
    st().fitView();
    expect(st().view.rot).toBe(90);
    expect(st().view.zoom).toBeGreaterThan(z0 * 1.3);
  });

  it('se guarda con el proyecto y se recupera al abrirlo', async () => {
    st().setViewRotation(90);
    expect(st().meta?.viewRotation).toBe(90);
    await flushSave();
    await st().closeProject();
    expect(st().view.rot).toBe(0);
    await st().openProject(repo, dir);
    expect(st().view.rot).toBe(90);
    // Derecha otra vez: al abrirlo, sin girar.
    st().setViewRotation(0);
    await flushSave();
    await st().openProject(repo, dir);
    expect(st().view.rot).toBe(0);
  });

  it('un giro raro en el fichero se arregla al leerlo', async () => {
    // Antes, lo que quede por guardar (si no, lo guardaría encima al abrirlo).
    await flushSave();
    const path = [...store.files.keys()].find((k) => k.startsWith(`${dir}/`) && k.endsWith('/proyecto.json'))!;
    const raw = JSON.parse((await store.readText(path))!);
    await store.write(path, JSON.stringify({ ...raw, viewRotation: -90 }));
    await st().openProject(repo, dir);
    expect(st().view.rot).toBe(270);
    await store.write(path, JSON.stringify({ ...raw, viewRotation: 'mucho' }));
    await st().openProject(repo, dir);
    expect(st().view.rot).toBe(0);
  });
});

describe('girar la vista (hoja impresa)', () => {
  const opts: SheetOptions = { paper: 'A4', orientation: 'auto', scale: 0, dims: true, rooms: true, furniture: false, fixtures: false };

  it('girada 90°, el piso alargado cambia de orientación en la hoja', () => {
    const plan = st().doc.plan;
    const a = layoutSheet(plan, opts)!;
    const b = layoutSheet(plan, { ...opts, rotation: 90 })!;
    expect(a.bounds.maxY - a.bounds.minY).toBeGreaterThan(a.bounds.maxX - a.bounds.minX);
    expect(b.bounds.maxX - b.bounds.minX).toBeGreaterThan(b.bounds.maxY - b.bounds.minY);
    expect(a.orientation).toBe('v');
    expect(b.orientation).toBe('h');
  });

  it('el plano va girado en la hoja y los textos, derechos', () => {
    const plan = st().doc.plan;
    const info = { project: 'Piso', address: '', source: 'Borrador', date: '2026-12-21T10:00:00Z' };
    const straight = sheetSvg({ plan, refPlan: null, opts, info }, '')!.svg;
    const turned = sheetSvg({ plan, refPlan: null, opts: { ...opts, rotation: 90 }, info }, '')!.svg;
    expect(straight).not.toMatch(/scale\([\d.]+\) rotate\(90\)/);
    expect(turned).toMatch(/class="sheet-plan" transform="translate\([^)]*\) scale\([\d.]+\) rotate\(90\)"/);
    // La superficie de la estancia, derecha: su grupo gira al revés que el plano.
    expect(turned).toMatch(/translate\([^)]*\) rotate\(-90\) scale\([\d.]+\)"><text[^>]*class="room-area"/);
  });
});

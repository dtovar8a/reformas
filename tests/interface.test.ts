// Coherencia de la interfaz: proyecto vacío, ayuda de una línea, versión de referencia en el fichero
// y peticiones a la vista 3D que no se repiten.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { addFurniture } from '../src/model/furniture';
import { addWall, emptyPlan, isBlankPlan, type Target } from '../src/model/plan';
import { Repository } from '../src/storage/repository';
import { flushSave, useEditor } from '../src/state/editor';
import { Help } from '../src/ui/Help';
import { MemoryStore } from './memoryStore';

const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });
const st = () => useEditor.getState();

describe('proyecto vacío', () => {
  it('está vacío sin muros, muebles, estructura ni instalaciones', () => {
    const p = emptyPlan();
    expect(isBlankPlan(p)).toBe(true);
    expect(isBlankPlan(addWall(p, free(0, 0), free(300, 0), { thickness: 10, height: 260, kind: 'tabique' }).plan)).toBe(false);
    const [withSofa] = addFurniture(p, { type: 'sofa', x: 100, y: 100, rotation: 0, width: 200, depth: 90, height: 85 });
    expect(isBlankPlan(withSofa)).toBe(false);
  });
});

describe('ayuda de una línea', () => {
  it('con más que contar, lleva «?»; sin nada más, solo la frase', () => {
    const more = renderToStaticMarkup(createElement(Help, { summary: 'Primera frase.' }, 'El resto.'));
    expect(more).toContain('Primera frase.');
    expect(more).toContain('aria-label="Más ayuda"');
    expect(more).toContain('aria-expanded="false"');
    // Plegada, el resto no se ve.
    expect(more).not.toContain('El resto.');
    const plain = renderToStaticMarkup(createElement(Help, { summary: 'Solo esto.' }));
    expect(plain).toBe('<p class="help muted small">Solo esto.</p>');
    // Condiciones que no se cumplen cuentan como nada.
    const none = renderToStaticMarkup(createElement(Help, { summary: 'Solo esto.' }, false, null, ''));
    expect(none).not.toContain('Más ayuda');
  });
});

describe('versión de referencia en el fichero', () => {
  let store: MemoryStore;
  let repo: Repository;
  let dir: string;

  beforeEach(async () => {
    store = new MemoryStore();
    repo = new Repository(store);
    dir = (await repo.create({ name: 'Piso', address: '', notes: '' })).dir;
    await st().openProject(repo, dir);
  });

  it('se lee si es un texto y se descarta si no', async () => {
    await flushSave();
    const path = [...store.files.keys()].find((k) => k.startsWith(`${dir}/`) && k.endsWith('/proyecto.json'))!;
    const raw = JSON.parse((await store.readText(path))!);
    await store.write(path, JSON.stringify({ ...raw, refVersion: 'v_1' }));
    expect((await repo.load(dir)).meta.refVersion).toBe('v_1');
    await store.write(path, JSON.stringify({ ...raw, refVersion: 7 }));
    expect('refVersion' in (await repo.load(dir)).meta).toBe(false);
  });
});

describe('peticiones a la vista 3D', () => {
  it('cada una lleva un número nuevo, también después de abrir otro proyecto', async () => {
    const repo = new Repository(new MemoryStore());
    const a = (await repo.create({ name: 'A', address: '', notes: '' })).dir;
    await st().openProject(repo, a);
    st().request3d('image');
    const first = st().v3dRequest!.seq;
    const b = (await repo.create({ name: 'B', address: '', notes: '' })).dir;
    await st().openProject(repo, b);
    expect(st().v3dRequest).toBeNull();
    st().request3d('image');
    expect(st().v3dRequest!.seq).toBeGreaterThan(first);
  });
});

describe('catálogo', () => {
  beforeEach(async () => {
    const repo = new Repository(new MemoryStore());
    await st().openProject(repo, (await repo.create({ name: 'Piso', address: '', notes: '' })).dir);
  });

  it('muebles, instalaciones y estructura enseñan el catálogo; las demás herramientas, no', () => {
    for (const tool of ['furniture', 'fixture', 'structure'] as const) {
      st().setPanel('versions');
      st().setTool(tool);
      expect(st().panel).toBe('furniture');
    }
    st().setPanel('finishes');
    st().setTool('wall');
    expect(st().panel).toBe('finishes');
  });

  it('el mueble que se está colocando solo se suelta al dejar la herramienta de muebles', () => {
    st().startPlacing({ type: 'sofa', label: 'Sofá', width: 200, depth: 90, height: 85, elevation: 0, mirror: false });
    st().setTool('furniture');
    expect(st().placing?.type).toBe('sofa');
    st().setTool('fixture');
    expect(st().placing).toBeNull();
  });

  it('en 3D, elegir una herramienta vuelve al plano', () => {
    st().setMode('3d');
    st().setTool('structure');
    expect(st().mode).toBe('2d');
  });
});

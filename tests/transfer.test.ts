// Exportar e importar proyectos en .zip: el ZIP propio (escribir, leer, comprobar) y llevar proyectos
// enteros de un almacenamiento a otro, con sus versiones, su plano de fondo, su presupuesto y los comunes.

import { beforeEach, describe, expect, it } from 'vitest';
import { addWall, type Target, type WallProps } from '../src/model/plan';
import { emptyPlan } from '../src/model/plan';
import { FORMAT, type Plan } from '../src/model/types';
import { Repository } from '../src/storage/repository';
import { exportProjects, importProjects, importSummary } from '../src/storage/transfer';
import { crc32, unzip, zip } from '../src/storage/zip';
import { compressArchiveZip } from './fixtures/compressArchive';
import { MemoryStore } from './memoryStore';

const enc = new TextEncoder();
const dec = new TextDecoder();
const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });
const twoWalls = (): Plan => {
  const p = addWall(emptyPlan(), free(0, 0), free(400, 0), T).plan;
  return addWall(p, free(400, 0), free(400, 300), T).plan;
};
/** Bytes de una «imagen»: no se comprimen bien, van tal cual. */
const noise = (n: number) => {
  const out = new Uint8Array(n);
  let s = 12345;
  for (let i = 0; i < n; i++) out[i] = (s = (s * 1103515245 + 12345) & 0x7fffffff) >> 16;
  return out;
};

describe('zip', () => {
  it('lo escrito se lee igual: nombres con tildes, JSON comprimido, binario y vacío', async () => {
    const json = enc.encode(JSON.stringify({ muros: Array.from({ length: 200 }, (_, i) => ({ id: `w${i}`, x: i })) }));
    const img = noise(5000);
    const blob = await zip([
      { path: 'Reforma Mayor, 1 2ºB/proyecto.json', data: json },
      { path: 'Reforma Mayor, 1 2ºB/plano.png', data: img },
      { path: 'vacío.txt', data: new Uint8Array(0) },
    ]);
    // El JSON se comprime: el .zip ocupa menos que lo que lleva.
    expect(blob.size).toBeLessThan(json.length + img.length);
    const back = await unzip(blob);
    expect(back.map((e) => e.path)).toEqual(['Reforma Mayor, 1 2ºB/proyecto.json', 'Reforma Mayor, 1 2ºB/plano.png', 'vacío.txt']);
    expect(dec.decode(back[0].data)).toBe(dec.decode(json));
    expect(crc32(back[1].data)).toBe(crc32(img));
    expect(back[2].data.length).toBe(0);
  });

  it('el CRC-32 es el de siempre', () => {
    expect(crc32(enc.encode('123456789')).toString(16)).toBe('cbf43926');
  });

  it('no lee lo que no es un .zip y avisa si está dañado', async () => {
    await expect(unzip(enc.encode('esto no es un zip'))).rejects.toThrow('No es un fichero .zip.');
    const bytes = new Uint8Array(await (await zip([{ path: 'a.bin', data: noise(100) }])).arrayBuffer());
    bytes[40] ^= 0xff; // un byte del contenido
    await expect(unzip(bytes)).rejects.toThrow('dañado');
  });

  it('lee un .zip hecho con Compress-Archive (PowerShell): deflate y nombres con tildes', async () => {
    const entries = await unzip(compressArchiveZip());
    const names = entries.map((e) => e.path);
    expect(names).toContain('Piso Íñigo/proyecto.json');
    expect(JSON.parse(dec.decode(entries.find((e) => e.path === 'Piso Íñigo/proyecto.json')!.data)).name).toBe('Piso Íñigo');
  });
});

let a: Repository;
let b: Repository;
let dirA: string;

beforeEach(async () => {
  a = new Repository(new MemoryStore());
  b = new Repository(new MemoryStore());
  // Un proyecto completo: plano, una versión, plano de fondo, presupuesto, y comunes.
  dirA = (await a.create({ name: 'Reforma Mayor, 1 2ºB', address: 'Calle Mayor 1', notes: 'cocina abierta' })).dir;
  const plan = twoWalls();
  await a.saveDraft(dirA, { format: FORMAT, plan, baseVersion: 'v_1', modified: '2026-12-01T10:00:00.000Z' });
  await a.saveVersion(dirA, { format: FORMAT, id: 'v_1', number: 1, name: 'Estado actual', note: '', date: '2026-11-30T10:00:00.000Z', parent: null, plan });
  await a.writeFile(dirA, 'plano.png', new Blob([noise(3000) as BlobPart], { type: 'image/png' }));
  const meta = (await a.load(dirA)).meta;
  await a.saveMeta(dirA, {
    ...meta,
    viewRotation: 90,
    background: { file: 'plano.png', widthPx: 800, heightPx: 600, opacity: 0.5, visible: true, source: 'plano.pdf', cx: 400, cy: 300, cmPerPx: 1.25, rotation: 0, calibrated: true },
  });
  await a.saveBudget(dirA, { qty: { pintura: 80 }, extra: [], iva: 21 });
  await a.saveMyFurniture([{ id: 'm_1', type: 'caja', label: 'Armario a medida', width: 180, depth: 60, height: 240, elevation: 0, mirror: false }]);
  await a.savePrices({ pintura: 9.5, rodapie: 6 });
});

describe('exportar e importar proyectos', () => {
  it('el proyecto pasa entero a otro sitio: plano, versiones, fondo, presupuesto, giro y comunes', async () => {
    const file = await exportProjects(a, [dirA]);
    const r = await importProjects(b, [{ name: 'Reforma.zip', data: file }]);
    expect(r.errors).toEqual([]);
    expect(r.projects).toEqual([{ dir: dirA, name: 'Reforma Mayor, 1 2ºB' }]);
    expect(r).toMatchObject({ furniture: 1, prices: 2 });
    const [from, to] = [await a.load(dirA), await b.load(dirA)];
    expect(to.meta).toEqual(from.meta);
    expect(to.draft).toEqual(from.draft);
    expect(to.versions).toEqual(from.versions);
    expect(await b.loadBudget(dirA)).toEqual(await a.loadBudget(dirA));
    const img = await b.readFile(dirA, 'plano.png');
    expect(img?.type).toBe('image/png');
    expect(crc32(new Uint8Array(await img!.arrayBuffer()))).toBe(crc32(noise(3000)));
    expect(await b.loadMyFurniture()).toEqual(await a.loadMyFurniture());
    expect(await b.loadPrices()).toEqual({ pintura: 9.5, rodapie: 6 });
    expect((await b.list()).map((p) => p.versions)).toEqual([1]);
    expect(importSummary(r)).toBe('Importado «Reforma Mayor, 1 2ºB». También 1 mueble propio y 2 precios.');
  });

  it('si ya está, va a otra carpeta con « (2)» y no repite los comunes ni cambia los precios que ya hay', async () => {
    await b.savePrices({ pintura: 12 });
    const file = await exportProjects(a, [dirA]);
    await importProjects(b, [{ name: 'Reforma.zip', data: file }]);
    const r = await importProjects(b, [{ name: 'Reforma.zip', data: file }]);
    expect(r.projects).toEqual([{ dir: `${dirA} (2)`, name: 'Reforma Mayor, 1 2ºB (2)' }]);
    expect(r).toMatchObject({ furniture: 0, prices: 0 });
    expect((await b.list()).map((p) => p.meta.name).sort()).toEqual(['Reforma Mayor, 1 2ºB', 'Reforma Mayor, 1 2ºB (2)']);
    expect(await b.loadMyFurniture()).toHaveLength(1);
    expect(await b.loadPrices()).toEqual({ pintura: 12, rodapie: 6 });
  });

  it('todos los proyectos en un .zip, y varios .zip a la vez', async () => {
    const other = (await a.create({ name: 'Ático', address: '', notes: '' })).dir;
    const all = await exportProjects(a, [dirA, other]);
    const one = await exportProjects(a, [other]);
    const r = await importProjects(b, [
      { name: 'todos.zip', data: all },
      { name: 'atico.zip', data: one },
    ]);
    expect(r.projects.map((p) => p.name)).toEqual(['Reforma Mayor, 1 2ºB', 'Ático', 'Ático (2)']);
    expect(importSummary(r)).toBe('Importados 3 proyectos: «Reforma Mayor, 1 2ºB», «Ático» y «Ático (2)». También 1 mueble propio y 2 precios.');
  });

  it('el .zip descomprimido es una carpeta de proyectos que se abre tal cual', async () => {
    const entries = await unzip(await exportProjects(a, [dirA]));
    const paths = entries.map((e) => e.path).sort();
    expect(paths).toEqual(
      [`${dirA}/borrador.json`, `${dirA}/plano.png`, `${dirA}/presupuesto.json`, `${dirA}/proyecto.json`, `${dirA}/versiones/v001.json`, 'mis-muebles.json', 'mis-precios.json'].sort(),
    );
    // Copiados tal cual a otro almacenamiento, el proyecto se abre.
    const fs = new MemoryStore();
    for (const e of entries) await fs.write(e.path, e.path.endsWith('.json') ? dec.decode(e.data) : new Blob([e.data as BlobPart]));
    const c = new Repository(fs);
    expect((await c.load(dirA)).draft.plan).toEqual((await a.load(dirA)).draft.plan);
  });

  it('lee proyectos hechos a mano con otro programa (Compress-Archive)', async () => {
    const data = new Blob([compressArchiveZip() as BlobPart]);
    const r = await importProjects(b, [{ name: 'piso.zip', data }]);
    expect(r.errors).toEqual([]);
    expect(r.projects).toEqual([{ dir: 'Piso Íñigo', name: 'Piso Íñigo' }]);
    expect(Object.keys((await b.load('Piso Íñigo')).draft.plan.walls)).toEqual(['w']);
  });

  it('dice lo que no puede importar y sigue con lo demás', async () => {
    const good = await exportProjects(a, [dirA]);
    const empty = await zip([{ path: 'notas.txt', data: enc.encode('hola') }]);
    const broken = await zip([{ path: 'Roto/proyecto.json', data: enc.encode('{no es json') }]);
    const r = await importProjects(b, [
      { name: 'texto.zip', data: new Blob(['no es un zip']) },
      { name: 'notas.zip', data: empty },
      { name: 'roto.zip', data: broken },
      { name: 'bueno.zip', data: good },
    ]);
    expect(r.errors).toEqual(['«texto.zip»: No es un fichero .zip.', '«notas.zip» no tiene ningún proyecto de Reformas.', '«roto.zip»: el proyecto «Roto» está dañado (proyecto.json).']);
    expect(r.projects.map((p) => p.dir)).toEqual([dirA]);
    expect((await b.list()).map((p) => p.dir)).toEqual([dirA]);
  });

  it('no escribe fuera de la carpeta del proyecto', async () => {
    const meta = enc.encode(JSON.stringify({ format: 1, id: 'p', name: 'Malo', address: '', notes: '', created: '', modified: '', background: null }));
    const evil = await zip([
      { path: 'Malo/proyecto.json', data: meta },
      { path: 'Malo/../../fuera.json', data: enc.encode('{}') },
      { path: '__MACOSX/Malo/._proyecto.json', data: enc.encode('x') },
    ]);
    const r = await importProjects(b, [{ name: 'malo.zip', data: evil }]);
    expect(r.projects).toEqual([{ dir: 'Malo', name: 'Malo' }]);
    expect([...(b.fs as MemoryStore).files.keys()].sort()).toEqual(['Malo/proyecto.json']);
  });
});

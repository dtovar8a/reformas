// Versiones: editarlas sin crear otra (nombre, nota y plano) y borrarlas.

import { beforeEach, describe, expect, it } from 'vitest';
import { addWall, type Target, type WallProps } from '../src/model/plan';
import type { Plan } from '../src/model/types';
import { Repository } from '../src/storage/repository';
import { flushSave, isDirty, refVersion, useEditor, versionPlan } from '../src/state/editor';
import { MemoryStore } from './memoryStore';

const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });
const addOne = (x: number) => useEditor.getState().commitPlan((p: Plan) => addWall(p, free(x, 0), free(x, 300), T).plan);
const walls = (p: Plan | undefined) => Object.keys(p?.walls ?? {}).length;
const st = () => useEditor.getState();

let store: MemoryStore;
let repo: Repository;
let dir: string;

beforeEach(async () => {
  store = new MemoryStore();
  repo = new Repository(store);
  dir = (await repo.create({ name: 'Piso', address: '', notes: '' })).dir;
  await st().openProject(repo, dir);
});

describe('versiones', () => {
  it('guarda el borrador en la versión de la que parte, sin crear otra', async () => {
    addOne(0);
    await st().saveVersion('Inicial', 'nota');
    const v1 = st().versions[0];
    addOne(100);
    expect(isDirty(st())).toBe(true);
    await st().saveVersion('Con dos muros', 'otra nota', v1.id);
    expect(st().versions).toHaveLength(1);
    expect(st().versions[0]).toMatchObject({ id: v1.id, number: 1, name: 'Con dos muros', note: 'otra nota', date: v1.date });
    expect(st().versions[0].edited).toBeTruthy();
    expect(walls(versionPlan(v1.id))).toBe(2);
    expect(isDirty(st())).toBe(false);
    // En el disco: el mismo fichero, con el plano nuevo.
    const disk = await repo.listVersions(dir);
    expect(disk).toHaveLength(1);
    expect(disk[0].name).toBe('Con dos muros');
    expect(walls(disk[0].plan)).toBe(2);
  });

  it('cambia el nombre y la nota sin tocar el plano ni el borrador', async () => {
    addOne(0);
    await st().saveVersion('Inicial', '');
    const v1 = st().versions[0];
    addOne(100);
    await st().renameVersion(v1.id, '  Estado actual ', 'antes de la reforma');
    expect(st().versions[0]).toMatchObject({ name: 'Estado actual', note: 'antes de la reforma' });
    expect(st().versions[0].edited).toBeUndefined();
    expect(isDirty(st())).toBe(true);
    const disk = await repo.listVersions(dir);
    expect(disk[0].name).toBe('Estado actual');
    expect(walls(disk[0].plan)).toBe(1);
    // Sin nombre, conserva el que tenía.
    await st().renameVersion(v1.id, '   ', '');
    expect(st().versions[0].name).toBe('Estado actual');
  });

  it('borra una versión: las que partían de ella pasan a partir de la suya', async () => {
    addOne(0);
    await st().saveVersion('A', '');
    addOne(100);
    await st().saveVersion('B', '');
    addOne(200);
    await st().saveVersion('C', '');
    const [a, b, c] = st().versions;
    expect(c.parent).toBe(b.id);
    await st().deleteVersion(b.id);
    expect(st().versions.map((v) => v.name)).toEqual(['A', 'C']);
    expect(st().versions[1].parent).toBe(a.id);
    expect(versionPlan(b.id)).toBeUndefined();
    const disk = await repo.listVersions(dir);
    expect(disk.map((v) => v.number)).toEqual([1, 3]);
    expect(disk[1].parent).toBe(a.id);
    expect(walls(disk[1].plan)).toBe(3);
    // La siguiente versión sigue la numeración.
    await st().saveVersion('D', '');
    expect(st().versions.at(-1)!.number).toBe(4);
  });

  it('al borrar la versión de la que parte el borrador, este no cambia', async () => {
    addOne(0);
    await st().saveVersion('A', '');
    const a = st().versions[0];
    st().setV3d({ source: a.id });
    await st().setObras(a.id);
    expect(st().obrasRef).toBe(a.id);
    await st().deleteVersion(a.id);
    expect(st().versions).toHaveLength(0);
    expect(st().baseVersion).toBeNull();
    expect(walls(st().doc.plan)).toBe(1);
    expect(isDirty(st())).toBe(true);
    expect(st().v3d.source).toBe('draft');
    expect(st().obrasRef).toBeNull();
    // Al volver a abrir el proyecto, igual.
    await flushSave();
    await st().openProject(repo, dir);
    expect(st().baseVersion).toBeNull();
    expect(walls(st().doc.plan)).toBe(1);
  });

  it('las obras pasan a verse respecto a la primera versión que quede', async () => {
    addOne(0);
    await st().saveVersion('A', '');
    addOne(100);
    await st().saveVersion('B', '');
    const [a, b] = st().versions;
    await st().setObras(a.id);
    await st().deleteVersion(a.id);
    expect(st().obrasRef).toBe(b.id);
    expect(walls(st().obrasPlan ?? undefined)).toBe(2);
  });
});

describe('versión de referencia', () => {
  it('sin elegir, es la primera; sin versiones, ninguna', async () => {
    expect(refVersion(st())).toBeNull();
    addOne(0);
    await st().saveVersion('A', '');
    addOne(100);
    await st().saveVersion('B', '');
    expect(refVersion(st())?.id).toBe(st().versions[0].id);
  });

  it('se elige una, se guarda con el proyecto y las obras se ven respecto a ella', async () => {
    addOne(0);
    await st().saveVersion('A', '');
    addOne(100);
    await st().saveVersion('B', '');
    const [a, b] = st().versions;
    await st().setObras(a.id);
    await st().setRefVersion(b.id);
    expect(refVersion(st())?.id).toBe(b.id);
    expect(st().obrasRef).toBe(b.id);
    expect(walls(st().obrasPlan ?? undefined)).toBe(2);
    // Una que no existe no cambia nada.
    await st().setRefVersion('v_nada');
    expect(st().meta?.refVersion).toBe(b.id);
    // Al volver a abrir el proyecto, sigue siendo esa.
    await flushSave();
    await st().openProject(repo, dir);
    expect(refVersion(st())?.id).toBe(b.id);
  });

  it('con las obras apagadas, elegirla no las enciende', async () => {
    addOne(0);
    await st().saveVersion('A', '');
    await st().saveVersion('B', '');
    await st().setRefVersion(st().versions[1].id);
    expect(st().obrasRef).toBeNull();
  });

  it('si se borra la de referencia, vuelve a ser la primera que quede', async () => {
    addOne(0);
    await st().saveVersion('A', '');
    addOne(100);
    await st().saveVersion('B', '');
    addOne(200);
    await st().saveVersion('C', '');
    const [a, b, c] = st().versions;
    await st().setRefVersion(c.id);
    await st().setObras(c.id);
    await st().deleteVersion(c.id);
    expect(st().meta?.refVersion).toBeUndefined();
    expect(refVersion(st())?.id).toBe(a.id);
    expect(st().obrasRef).toBe(a.id);
    // Borrar otra no cambia la elegida.
    await st().setRefVersion(b.id);
    await st().deleteVersion(a.id);
    expect(refVersion(st())?.id).toBe(b.id);
  });

  it('un id de referencia que ya no existe cuenta como la primera', async () => {
    addOne(0);
    await st().saveVersion('A', '');
    useEditor.setState({ meta: { ...st().meta!, refVersion: 'v_borrada' } });
    expect(refVersion(st())?.id).toBe(st().versions[0].id);
  });
});

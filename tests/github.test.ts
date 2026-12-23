// Guardar en GitHub: la API de datos de Git (contra un GitHub simulado), la copia local, las subidas por
// tandas, lo que llega de otro dispositivo, los conflictos y los fallos (sin conexión, código de acceso).

import { describe, expect, it } from 'vitest';
import { addWall, emptyPlan, type Target, type WallProps } from '../src/model/plan';
import { FORMAT, type Plan } from '../src/model/types';
import { blobSha, type GitHubConnection } from '../src/storage/github';
import { GitHubFileStore } from '../src/storage/githubStore';
import { Repository } from '../src/storage/repository';
import { checkConnection, cleanConnection } from '../src/storage/settings';
import { MemorySyncCache } from '../src/storage/syncCache';
import { copyProjects } from '../src/storage/transfer';
import { FakeGitHub } from './fakeGitHub';
import { MemoryStore } from './memoryStore';

const enc = new TextEncoder();
const T: WallProps = { thickness: 10, height: 260, kind: 'tabique' };
const free = (x: number, y: number): Target => ({ kind: 'free', point: { x, y } });
const walls = (n: number): Plan => {
  let p = emptyPlan();
  for (let i = 0; i < n; i++) p = addWall(p, free(0, i * 100), free(400, i * 100), T).plan;
  return p;
};
const draft = (plan: Plan) => ({ format: FORMAT, plan, baseVersion: null, modified: new Date().toISOString() });

function conn(gh: FakeGitHub, device = 'PC'): GitHubConnection {
  return { owner: gh.owner, repo: gh.repo, branch: gh.branch, token: gh.token, device };
}

/** Un dispositivo: su almacén (con su copia local) y su repositorio de proyectos. */
function device(gh: FakeGitHub, name = 'PC', cache = new MemorySyncCache()) {
  const store = new GitHubFileStore(conn(gh, name), cache, { fetch: gh.fetch });
  return { store, repo: new Repository(store), cache };
}

const commits = (gh: FakeGitHub) => gh.history().length;

describe('API de GitHub', () => {
  it('calcula el sha de un blob como Git', async () => {
    expect(await blobSha(enc.encode('hello\n'))).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
    expect(await blobSha(new Uint8Array(0))).toBe('e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
  });

  it('entiende el formulario: dirección del repositorio, «usuario/repo», rama y dispositivo por omisión', () => {
    const base = { owner: '', repo: '', branch: '', token: ' github_pat_x ', device: '' };
    expect(cleanConnection({ ...base, repo: 'https://github.com/ana/reformas-datos.git' })).toMatchObject({ owner: 'ana', repo: 'reformas-datos', branch: 'main', token: 'github_pat_x' });
    expect(cleanConnection({ ...base, owner: '@ana', repo: 'reformas-datos' })).toMatchObject({ owner: 'ana', repo: 'reformas-datos' });
    expect(cleanConnection({ ...base, repo: 'ana/datos', branch: 'proyectos', device: 'Móvil' })).toMatchObject({ owner: 'ana', repo: 'datos', branch: 'proyectos', device: 'Móvil' });
    expect(() => cleanConnection({ ...base, repo: 'datos' })).toThrow('Falta tu usuario');
    expect(() => cleanConnection({ ...base, owner: 'ana', repo: 'datos', token: '' })).toThrow('Falta el código de acceso');
    expect(() => cleanConnection({ ...base, owner: 'ana', repo: 'da tos' })).toThrow('solo llevan letras');
  });

  it('comprueba la conexión: código de acceso, repositorio, privado y rama', async () => {
    const gh = new FakeGitHub();
    const c = conn(gh);
    await expect(checkConnection(c, gh.fetch)).resolves.toMatchObject({ owner: gh.owner, repo: gh.repo });
    await expect(checkConnection({ ...c, token: 'otro' }, gh.fetch)).rejects.toThrow('no es válido o ha caducado');
    await expect(checkConnection({ ...c, repo: 'otro' }, gh.fetch)).rejects.toThrow('No se encuentra el repositorio «usuaria/otro»');
    gh.isPrivate = false;
    await expect(checkConnection(c, gh.fetch)).rejects.toThrow('es público');
    gh.isPrivate = true;
    await gh.commitFiles({ 'README.md': 'hola' });
    await expect(checkConnection({ ...c, branch: 'otra' }, gh.fetch)).rejects.toThrow('no tiene la rama «otra»');
  });
});

describe('sincronizar con GitHub', () => {
  it('prepara un repositorio vacío y sube un proyecto nuevo en un solo commit', async () => {
    const gh = new FakeGitHub();
    const pc = device(gh);
    const p = await pc.repo.create({ name: 'Reforma Mayor, 1 2ºB', address: 'Calle Mayor 1, 2º B', notes: '' });
    await pc.repo.saveDraft(p.dir, draft(walls(2)));
    expect(pc.store.getStatus().pending).toBe(2);
    await pc.store.sync();
    expect(gh.history()).toEqual(['Reformas (PC): repositorio de datos', 'Reformas (PC): Reforma Mayor, 1 2ºB']);
    expect(Object.keys(gh.files()).sort()).toEqual(['README.md', 'Reforma Mayor, 1 2ºB/borrador.json', 'Reforma Mayor, 1 2ºB/proyecto.json']);
    expect(Object.keys(JSON.parse(gh.files()['Reforma Mayor, 1 2ºB/borrador.json']).plan.walls)).toHaveLength(2);
    expect(pc.store.getStatus()).toMatchObject({ state: 'idle', pending: 0, conflicts: [] });
    // Sin cambios, no hay commit; escribir lo mismo tampoco cuenta.
    await pc.store.sync();
    await pc.store.write(`${p.dir}/proyecto.json`, (await pc.store.readText(`${p.dir}/proyecto.json`))!);
    await pc.store.sync();
    expect(commits(gh)).toBe(2);
    expect(pc.store.getStatus().pending).toBe(0);
  });

  it('muchos guardados seguidos van en un solo commit', async () => {
    const gh = new FakeGitHub();
    const pc = device(gh);
    const p = await pc.repo.create({ name: 'Casa', address: '', notes: '' });
    await pc.store.sync();
    const before = commits(gh);
    for (let i = 1; i <= 20; i++) await pc.repo.saveDraft(p.dir, draft(walls(i)));
    await pc.store.sync();
    expect(commits(gh)).toBe(before + 1);
    expect(Object.keys(JSON.parse(gh.files()['Casa/borrador.json']).plan.walls)).toHaveLength(20);
  });

  it('otro dispositivo ve los proyectos, y los cambios van y vienen', async () => {
    const gh = new FakeGitHub();
    const pc = device(gh, 'PC');
    const p = await pc.repo.create({ name: 'Casa', address: '', notes: '' });
    await pc.repo.saveDraft(p.dir, draft(walls(3)));
    await pc.store.sync();

    const movil = device(gh, 'Móvil');
    expect(await movil.repo.list()).toEqual([]); // antes de sincronizar, la copia local está vacía
    await movil.store.sync();
    expect((await movil.repo.list()).map((x) => x.meta.name)).toEqual(['Casa']);
    expect(Object.keys((await movil.repo.load('Casa')).draft.plan.walls)).toHaveLength(3);
    expect(movil.store.getStatus().revision).toBe(1);

    await movil.repo.saveDraft('Casa', draft(walls(5)));
    await movil.store.sync();
    expect(gh.history().at(-1)).toBe('Reformas (Móvil): Casa');

    const rev = pc.store.getStatus().revision;
    await pc.store.sync();
    expect(Object.keys((await pc.repo.load('Casa')).draft.plan.walls)).toHaveLength(5);
    expect(pc.store.getStatus().revision).toBe(rev + 1);
  });

  it('el plano de fondo (binario) llega igual, con su tipo', async () => {
    const gh = new FakeGitHub();
    const pc = device(gh);
    const p = await pc.repo.create({ name: 'Casa', address: '', notes: '' });
    const bytes = new Uint8Array(3000).map((_, i) => (i * 37) % 256);
    await pc.repo.writeFile(p.dir, 'plano.png', new Blob([bytes], { type: 'image/png' }));
    await pc.store.sync();
    expect(gh.bytes('Casa/plano.png')).toEqual(bytes);
    expect(gh.log).toContain('POST /git/blobs');

    const movil = device(gh, 'Móvil');
    await movil.store.sync();
    const blob = (await movil.repo.readFile('Casa', 'plano.png'))!;
    expect(blob.type).toBe('image/png');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes);
  });

  it('borrar un proyecto lo borra de GitHub y de los otros dispositivos', async () => {
    const gh = new FakeGitHub();
    const pc = device(gh);
    await pc.repo.create({ name: 'Casa', address: '', notes: '' });
    await pc.repo.create({ name: 'Piso', address: '', notes: '' });
    await pc.store.sync();
    const movil = device(gh, 'Móvil');
    await movil.store.sync();
    expect((await movil.repo.list()).length).toBe(2);

    await pc.repo.remove('Casa');
    await pc.store.sync();
    expect(Object.keys(gh.files()).some((f) => f.startsWith('Casa/'))).toBe(false);
    await movil.store.sync();
    expect((await movil.repo.list()).map((x) => x.dir)).toEqual(['Piso']);
  });

  it('si GitHub avanza mientras se sube, se baja lo del otro y se vuelve a subir', async () => {
    const gh = new FakeGitHub();
    const pc = device(gh);
    await pc.repo.create({ name: 'Casa', address: '', notes: '' });
    await pc.store.sync();
    await pc.repo.create({ name: 'Piso', address: '', notes: '' });
    gh.beforeUpdateRef = () => gh.commitFiles({ 'Otro/proyecto.json': JSON.stringify({ name: 'Otro', id: 'p-otro' }) }, 'Móvil');
    await pc.store.sync();
    expect(Object.keys(gh.files()).filter((f) => f.endsWith('proyecto.json')).sort()).toEqual(['Casa/proyecto.json', 'Otro/proyecto.json', 'Piso/proyecto.json']);
    expect((await pc.repo.list()).map((x) => x.dir).sort()).toEqual(['Casa', 'Otro', 'Piso']);
    expect(pc.store.getStatus()).toMatchObject({ state: 'idle', pending: 0 });
  });

  it('lo que llega para el proyecto abierto espera a que se cierre', async () => {
    const gh = new FakeGitHub();
    const pc = device(gh);
    await pc.repo.create({ name: 'Casa', address: '', notes: '' });
    await pc.repo.saveDraft('Casa', draft(walls(1)));
    await pc.store.sync();
    const movil = device(gh, 'Móvil');
    await movil.store.sync();

    pc.store.setActive('Casa');
    await movil.repo.saveDraft('Casa', draft(walls(4)));
    await movil.store.sync();
    await pc.store.sync();
    expect(Object.keys((await pc.repo.load('Casa')).draft.plan.walls)).toHaveLength(1);
    pc.store.setActive(null);
    await pc.store.sync();
    expect(Object.keys((await pc.repo.load('Casa')).draft.plan.walls)).toHaveLength(4);
    expect(pc.store.getStatus().conflicts).toEqual([]);
  });

  it('cambios aquí y en otro dispositivo a la vez: se queda lo de GitHub y lo de aquí, como versión', async () => {
    const gh = new FakeGitHub();
    const pc = device(gh);
    await pc.repo.create({ name: 'Casa', address: '', notes: '' });
    await pc.repo.create({ name: 'Piso', address: '', notes: '' });
    await pc.store.sync();
    const movil = device(gh, 'Móvil');
    await movil.store.sync();

    await movil.repo.saveDraft('Casa', draft(walls(2)));
    await movil.store.sync();
    await pc.repo.saveDraft('Casa', draft(walls(7)));
    await pc.repo.saveDraft('Piso', draft(walls(1)));
    await pc.store.sync();
    expect(pc.store.getStatus()).toMatchObject({ state: 'idle', conflicts: [], pending: 0 });
    const casa = await pc.repo.load('Casa');
    expect(Object.keys(casa.draft.plan.walls)).toHaveLength(2);
    expect(casa.versions.map((v) => [v.number, v.name, Object.keys(v.plan.walls).length])).toEqual([[1, 'Cambios desde PC', 7]]);
    expect(Object.keys(JSON.parse(gh.files()['Casa/versiones/v001.json']).plan.walls)).toHaveLength(7);
    expect(Object.keys(JSON.parse(gh.files()['Piso/borrador.json']).plan.walls)).toHaveLength(1);
    expect(pc.store.getStatus().notices).toEqual([
      '«Casa» había cambiado aquí y en otro dispositivo a la vez. Se ha quedado lo de GitHub, y lo de este dispositivo está en la versión «Cambios desde PC» (v1).',
    ]);
    // El aviso sigue al volver a abrir la aplicación, hasta que se lee.
    const again = device(gh, 'PC', pc.cache);
    await again.store.sync();
    expect(again.store.getStatus().notices).toHaveLength(1);
    await again.store.dismissNotices();
    expect(again.store.getStatus().notices).toEqual([]);

    // La misma versión nueva (v002) en los dos: la de aquí pasa a la siguiente.
    await movil.store.sync();
    const version = (name: string, n: number) => ({ format: FORMAT, id: `v-${name}`, number: 2, name, note: '', date: new Date().toISOString(), parent: null, plan: walls(n) });
    await movil.repo.saveVersion('Casa', version('Del móvil', 3));
    await movil.store.sync();
    await again.repo.saveVersion('Casa', version('Del PC', 4));
    await again.store.sync();
    const vs = (await again.repo.load('Casa')).versions.map((v) => [v.number, v.name]);
    expect(vs).toEqual([
      [1, 'Cambios desde PC'],
      [2, 'Del móvil'],
      [3, 'Del PC (PC)'],
    ]);
    expect(JSON.parse(gh.files()['Casa/versiones/v003.json']).name).toBe('Del PC (PC)');
  });

  it('el conflicto del proyecto abierto espera a que se cierre; los muebles propios se juntan', async () => {
    const gh = new FakeGitHub();
    const pc = device(gh);
    await pc.repo.create({ name: 'Casa', address: '', notes: '' });
    await pc.repo.saveMyFurniture([{ id: 'mf-1', type: 'mesa', label: 'Mesa', width: 120, depth: 80, height: 75, elevation: 0, mirror: false }]);
    await pc.store.sync();
    const movil = device(gh, 'Móvil');
    await movil.store.sync();

    pc.store.setActive('Casa');
    await movil.repo.saveDraft('Casa', draft(walls(2)));
    await movil.repo.saveMyFurniture([...(await movil.repo.loadMyFurniture()), { id: 'mf-2', type: 'silla', label: 'Silla', width: 45, depth: 50, height: 90, elevation: 0, mirror: false }]);
    await movil.store.sync();
    await pc.repo.saveDraft('Casa', draft(walls(5)));
    await pc.repo.saveMyFurniture([...(await pc.repo.loadMyFurniture()), { id: 'mf-3', type: 'sofa', label: 'Sofá', width: 200, depth: 90, height: 85, elevation: 0, mirror: false }]);
    await pc.store.sync();
    // Abierto: no se toca; los muebles, sí (son de todos los proyectos).
    expect(pc.store.getStatus()).toMatchObject({ state: 'conflict', conflicts: ['Casa'] });
    expect(Object.keys((await pc.repo.load('Casa')).draft.plan.walls)).toHaveLength(5);
    expect((await pc.repo.loadMyFurniture()).map((m) => m.id)).toEqual(['mf-1', 'mf-2', 'mf-3']);
    expect(JSON.parse(gh.files()['mis-muebles.json']).map((m: { id: string }) => m.id)).toEqual(['mf-1', 'mf-2', 'mf-3']);
    expect(Object.keys(JSON.parse(gh.files()['Casa/borrador.json']).plan.walls)).toHaveLength(2);
    // Al cerrarlo, se arregla.
    pc.store.setActive(null);
    await pc.store.sync();
    expect(pc.store.getStatus()).toMatchObject({ state: 'idle', conflicts: [], pending: 0 });
    const casa = await pc.repo.load('Casa');
    expect(Object.keys(casa.draft.plan.walls)).toHaveLength(2);
    expect(Object.keys(casa.versions[0].plan.walls)).toHaveLength(5);
    expect(pc.store.getStatus().notices.map((n) => n.slice(0, 30))).toEqual(['Tus muebles y precios propios ', '«Casa» había cambiado aquí y e']);
  });

  it('borrado en un sitio y cambiado en el otro: se queda, cambiado', async () => {
    const gh = new FakeGitHub();
    const pc = device(gh);
    await pc.repo.create({ name: 'Casa', address: '', notes: '' });
    await pc.repo.create({ name: 'Piso', address: '', notes: '' });
    await pc.repo.saveVersion('Piso', { format: FORMAT, id: 'v-1', number: 1, name: 'Estado actual', note: '', date: new Date().toISOString(), parent: null, plan: walls(1) });
    await pc.store.sync();
    const movil = device(gh, 'Móvil');
    await movil.store.sync();

    // Casa: el móvil la cambia y el PC la borra. Piso: al revés.
    await movil.repo.saveDraft('Casa', draft(walls(3)));
    await movil.repo.remove('Piso');
    await movil.store.sync();
    await pc.repo.remove('Casa');
    await pc.repo.saveDraft('Piso', draft(walls(4)));
    await pc.store.sync();
    expect((await pc.repo.list()).map((p) => p.dir).sort()).toEqual(['Casa', 'Piso']);
    expect(Object.keys((await pc.repo.load('Casa')).draft.plan.walls)).toHaveLength(3);
    const piso = await pc.repo.load('Piso');
    expect(Object.keys(piso.draft.plan.walls)).toHaveLength(4);
    expect(piso.versions).toHaveLength(1);
    expect(Object.keys(gh.files()).filter((f) => f.startsWith('Piso/')).sort()).toEqual(['Piso/borrador.json', 'Piso/proyecto.json', 'Piso/versiones/v001.json']);
    expect(pc.store.getStatus().notices).toHaveLength(2);
    await movil.store.sync();
    expect((await movil.repo.list()).map((p) => p.dir).sort()).toEqual(['Casa', 'Piso']);
  });

  it('si algo está dañado no se arregla solo: se elige con qué quedarse', async () => {
    const gh = new FakeGitHub();
    const pc = device(gh);
    await pc.repo.create({ name: 'Casa', address: '', notes: '' });
    await pc.store.sync();
    await gh.commitFiles({ 'Casa/borrador.json': JSON.stringify(draft(walls(2))) });
    await pc.store.write('Casa/borrador.json', '{ dañado');
    await pc.store.sync();
    expect(pc.store.getStatus()).toMatchObject({ state: 'conflict', conflicts: ['Casa'] });
    await pc.store.resolve('Casa', 'theirs');
    expect(Object.keys((await pc.repo.load('Casa')).draft.plan.walls)).toHaveLength(2);
    expect(pc.store.getStatus()).toMatchObject({ state: 'idle', conflicts: [], pending: 0 });

    await gh.commitFiles({ 'Casa/borrador.json': JSON.stringify(draft(walls(3))) });
    await pc.store.write('Casa/borrador.json', '{ dañado otra vez');
    await pc.store.sync();
    await pc.store.resolve('Casa', 'mine');
    expect(gh.files()['Casa/borrador.json']).toBe('{ dañado otra vez');
  });

  it('si se pierde la respuesta tras subir, al volver no sube otra vez ni da conflicto', async () => {
    const gh = new FakeGitHub();
    const pc = device(gh);
    await pc.repo.create({ name: 'Casa', address: '', notes: '' });
    await pc.store.sync();
    await pc.repo.saveDraft('Casa', draft(walls(2)));
    gh.loseRefResponse = true;
    await pc.store.sync();
    expect(pc.store.getStatus()).toMatchObject({ state: 'offline', pending: 1 });
    const before = commits(gh);
    await pc.store.sync();
    expect(commits(gh)).toBe(before);
    expect(pc.store.getStatus()).toMatchObject({ state: 'idle', pending: 0, conflicts: [], notices: [] });
  });

  it('sola: sube tras los cambios, sin commits a medias al copiar, y con un conflicto pendiente no insiste', async () => {
    const gh = new FakeGitHub();
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const opts = { fetch: gh.fetch, auto: true, delay: 40, quickDelay: 10, maxWait: 200, retry: 50 };
    const pc = new GitHubFileStore(conn(gh, 'PC'), new MemorySyncCache(), opts);
    const repo = new Repository(pc);
    await pc.sync();
    await repo.create({ name: 'Casa', address: '', notes: '' });
    for (let i = 0; i < 40 && pc.getStatus().pending; i++) await wait(10);
    expect(Object.keys(gh.files())).toContain('Casa/proyecto.json');
    // Una tanda (copiar o importar): un solo commit al acabar, aunque tarde más que la espera.
    const before = commits(gh);
    await pc.batch(async () => {
      for (const name of ['A', 'B', 'C']) {
        await repo.create({ name, address: '', notes: '' });
        await wait(25);
      }
    });
    expect(commits(gh)).toBe(before + 1);
    // Conflicto en el proyecto abierto: deja de llamar a GitHub hasta que algo cambie.
    pc.setActive('Casa');
    await gh.commitFiles({ 'Casa/borrador.json': JSON.stringify(draft(walls(1))) });
    await repo.saveDraft('Casa', draft(walls(2)));
    for (let i = 0; i < 40 && pc.getStatus().state !== 'conflict'; i++) await wait(10);
    expect(pc.getStatus().state).toBe('conflict');
    const calls = gh.log.length;
    await wait(150);
    expect(gh.log.length).toBe(calls);
    // Al cerrarlo, se arregla solo.
    pc.setActive(null);
    for (let i = 0; i < 40 && pc.getStatus().state !== 'idle'; i++) await wait(10);
    expect(pc.getStatus()).toMatchObject({ state: 'idle', conflicts: [] });
    pc.dispose();
  });

  it('sin conexión sigue con la copia local y sube al volver; avisa si el código de acceso falla', async () => {
    const gh = new FakeGitHub();
    const pc = device(gh);
    await pc.repo.create({ name: 'Casa', address: '', notes: '' });
    await pc.store.sync();
    gh.offline = true;
    await pc.repo.saveDraft('Casa', draft(walls(2)));
    await pc.store.sync();
    expect(pc.store.getStatus()).toMatchObject({ state: 'offline', pending: 1, message: 'Sin conexión con GitHub.' });
    expect(Object.keys((await pc.repo.load('Casa')).draft.plan.walls)).toHaveLength(2);
    gh.offline = false;
    await pc.store.sync();
    expect(pc.store.getStatus()).toMatchObject({ state: 'idle', pending: 0, message: null });
    expect(Object.keys(JSON.parse(gh.files()['Casa/borrador.json']).plan.walls)).toHaveLength(2);

    gh.failNext = 401;
    await pc.store.sync();
    expect(pc.store.getStatus().state).toBe('error');
    expect(pc.store.getStatus().message).toContain('no es válido o ha caducado');
    await pc.repo.saveDraft('Casa', draft(walls(3)));
    gh.failNext = 403;
    gh.log.length = 0;
    await pc.store.sync();
    expect(pc.store.getStatus().message).toContain('Contents: Read and write');
  });

  it('copia a GitHub los proyectos de la carpeta o del navegador, sin duplicarlos', async () => {
    const local = new Repository(new MemoryStore());
    const a = await local.create({ name: 'Casa', address: '', notes: '' });
    await local.saveDraft(a.dir, draft(walls(2)));
    await local.create({ name: 'Piso', address: '', notes: '' });
    await local.saveMyFurniture([{ id: 'mf-1', type: 'mesa', label: 'Mi mesa', width: 120, depth: 80, height: 75, elevation: 0, mirror: false }]);

    const gh = new FakeGitHub();
    const pc = device(gh);
    await pc.store.sync();
    const r = await copyProjects(local, pc.repo);
    expect(r.projects.map((p) => p.name).sort()).toEqual(['Casa', 'Piso']);
    await pc.store.sync();
    expect(Object.keys(gh.files()).sort()).toEqual(['Casa/borrador.json', 'Casa/proyecto.json', 'Piso/borrador.json', 'Piso/proyecto.json', 'README.md', 'mis-muebles.json']);
    expect(commits(gh)).toBe(2);
    // Otra vez: nada nuevo.
    const again = await copyProjects(local, pc.repo);
    expect(again).toMatchObject({ projects: [], furniture: 0, prices: 0, errors: [] });
  });
});

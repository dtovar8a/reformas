// Proyectos guardados en un repositorio privado de GitHub, con una copia local en el navegador.
//
// La aplicación lee y escribe siempre en la copia local (va igual de rápida y funciona sin conexión) y
// la sincroniza con GitHub por tandas: todo lo cambiado va en un solo commit. El borrador del proyecto
// abierto se guarda solo cada poco; se sube tras un rato sin cambios (o como mucho cada pocos minutos).
// Lo demás (versiones, presupuesto, borrados…) sube enseguida. Al abrir la aplicación o la lista de
// proyectos, y al volver a ella, se baja lo que ha cambiado en otro dispositivo.
//
// Para no perder nada, cada fichero recuerda de qué versión de GitHub parte (base). Si un fichero ha
// cambiado aquí y también en GitHub desde entonces, es un conflicto: ese proyecto deja de sincronizarse
// hasta que el usuario elige con qué quedarse. Los ficheros del proyecto abierto en el editor no se
// cambian por debajo: lo que llegue de otro dispositivo se aplica al cerrarlo.

import type { FileStore } from './fileStore';
import { blobSha, GitHubApi, GitHubError, type FetchFn, type GitHubConnection, type Head, type TreeChange, type TreeFiles } from './github';
import type { SyncCache } from './syncCache';
import { MIME_TYPES } from './transfer';

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error' | 'conflict';

export interface SyncStatus {
  state: SyncState;
  /** Ficheros cambiados aquí que faltan por subir. */
  pending: number;
  /** Qué ha fallado (sin conexión, código de acceso…). */
  message: string | null;
  /** Carpetas con cambios aquí y en otro dispositivo: proyectos, o '' para los muebles y precios propios. */
  conflicts: string[];
  /** Última sincronización completa. */
  lastSync: string | null;
  /** Cambia cada vez que llega algo de GitHub: la lista de proyectos se vuelve a leer. */
  revision: number;
}

export interface SyncOptions {
  fetch?: FetchFn;
  /** Sincroniza solo (al abrir, tras los cambios, al volver a la aplicación…). Sin ello, solo con sync(). */
  auto?: boolean;
  /** Espera tras el último guardado del borrador del proyecto abierto antes de subir (ms). */
  delay?: number;
  /** Espera para lo demás: versiones, presupuesto, borrados, proyectos nuevos… */
  quickDelay?: number;
  /** Como mucho, aunque se siga editando sin parar. */
  maxWait?: number;
  /** Nuevo intento sin conexión o tras un fallo de GitHub. */
  retry?: number;
}

interface SyncMeta {
  head: Head | null;
  /** Árbol de la cabeza de la rama: ruta → sha. */
  remote: TreeFiles;
  /** De qué versión de GitHub parte cada fichero de la copia local. */
  base: TreeFiles;
  conflicts: string[];
  lastSync: string | null;
}

/** Ficheros cambiados aquí y no subidos, con un contador de escrituras (para no perder las que llegan mientras se sube). */
type Dirty = Record<string, number>;

const enc = new TextEncoder();
const dec = new TextDecoder();
const TEXT = /\.(json|md|txt)$/i;

const split = (path: string): string[] => path.split('/').filter(Boolean);
const norm = (path: string): string => split(path).join('/');
/** Carpeta de primer nivel (el proyecto), o '' para los ficheros de la raíz. */
export const topDir = (path: string): string => (path.includes('/') ? path.slice(0, path.indexOf('/')) : '');

async function bytesOf(data: string | Blob): Promise<Uint8Array> {
  return typeof data === 'string' ? enc.encode(data) : new Uint8Array(await data.arrayBuffer());
}

function decode(path: string, bytes: Uint8Array): string | Blob {
  if (TEXT.test(path)) return dec.decode(bytes);
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return new Blob([bytes as BlobPart], { type: MIME_TYPES[ext] ?? 'application/octet-stream' });
}

const emptyMeta = (): SyncMeta => ({ head: null, remote: {}, base: {}, conflicts: [], lastSync: null });

export class GitHubFileStore implements FileStore {
  readonly kind = 'github';
  readonly api: GitHubApi;
  readonly conn: GitHubConnection;
  private readonly cache: SyncCache;
  private readonly opts: Required<Omit<SyncOptions, 'fetch'>>;
  private readonly ready: Promise<void>;
  private meta: SyncMeta = emptyMeta();
  private dirty: Dirty = {};
  private paths = new Set<string>();
  private active: string | null = null;
  /** Escrituras en la copia local, una detrás de otra (también las que llegan de GitHub). */
  private serial: Promise<unknown> = Promise.resolve();
  private running: Promise<void> | null = null;
  private queued: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private firstPending: number | null = null;
  private dueQuick: number | null = null;
  private dueSlow: number | null = null;
  private status: SyncStatus = { state: 'idle', pending: 0, message: null, conflicts: [], lastSync: null, revision: 0 };
  private listeners = new Set<() => void>();
  private disposed = false;
  /** Tandas de escrituras en marcha (copiar proyectos): mientras, no se sube nada a medias. */
  private holds = 0;

  constructor(conn: GitHubConnection, cache: SyncCache, opts: SyncOptions = {}) {
    this.conn = conn;
    this.cache = cache;
    this.api = new GitHubApi(conn, opts.fetch);
    this.opts = { auto: opts.auto ?? false, delay: opts.delay ?? 20000, quickDelay: opts.quickDelay ?? 1500, maxWait: opts.maxWait ?? 180000, retry: opts.retry ?? 60000 };
    this.ready = this.load();
    if (this.opts.auto && typeof window !== 'undefined') {
      window.addEventListener('online', this.onOnline);
      document.addEventListener('visibilitychange', this.onVisibility);
      void this.ready.then(() => this.sync());
    }
  }

  private onOnline = () => void this.sync();

  /** Al dejar la aplicación (otra app en el móvil, otra pestaña) se sube lo pendiente; al volver, se baja lo nuevo. */
  private onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      if (this.pendingCount()) void this.sync();
    } else void this.sync();
  };

  /** Deja de sincronizar (al cambiar de sitio de guardado). Lo pendiente sigue en la copia local. */
  dispose(): void {
    this.disposed = true;
    this.clearSchedule();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.onOnline);
      document.removeEventListener('visibilitychange', this.onVisibility);
    }
  }

  get label(): string {
    return `${this.conn.owner}/${this.conn.repo}`;
  }

  private async load(): Promise<void> {
    this.meta = { ...emptyMeta(), ...((await this.cache.getMeta<SyncMeta>('sync')) ?? {}) };
    this.dirty = (await this.cache.getMeta<Dirty>('dirty')) ?? {};
    this.paths = new Set(await this.cache.keys());
    this.update({ conflicts: this.meta.conflicts, lastSync: this.meta.lastSync, pending: this.pendingCount() });
  }

  // -------------------------------------------------------------------------
  // Estado, para la interfaz

  getStatus = (): SyncStatus => this.status;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private update(patch: Partial<SyncStatus>): void {
    this.status = { ...this.status, ...patch };
    for (const fn of this.listeners) fn();
  }

  private pendingCount(): number {
    return Object.keys(this.dirty).length;
  }

  // -------------------------------------------------------------------------
  // FileStore: todo sobre la copia local

  private children(path: string): { dirs: Set<string>; files: Set<string> } {
    const prefix = split(path).map((s) => s + '/').join('');
    const dirs = new Set<string>();
    const files = new Set<string>();
    for (const k of this.paths) {
      if (!k.startsWith(prefix)) continue;
      const rest = k.slice(prefix.length);
      const i = rest.indexOf('/');
      if (i === -1) files.add(rest);
      else dirs.add(rest.slice(0, i));
    }
    return { dirs, files };
  }

  async listDirs(path: string): Promise<string[]> {
    await this.ready;
    return [...this.children(path).dirs];
  }

  async listFiles(path: string): Promise<string[]> {
    await this.ready;
    return [...this.children(path).files];
  }

  async readText(path: string): Promise<string | null> {
    await this.ready;
    const v = await this.cache.get(norm(path));
    if (v === undefined) return null;
    return typeof v === 'string' ? v : v.text();
  }

  async readBlob(path: string): Promise<Blob | null> {
    await this.ready;
    const v = await this.cache.get(norm(path));
    if (v === undefined) return null;
    return typeof v === 'string' ? new Blob([v]) : v;
  }

  private locked<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.serial.then(fn, fn);
    this.serial = run.catch(() => undefined);
    return run;
  }

  private async markDirty(paths: string[]): Promise<void> {
    for (const p of paths) this.dirty[p] = (this.dirty[p] ?? 0) + 1;
    await this.cache.putMeta('dirty', this.dirty);
    this.update({ pending: this.pendingCount() });
    // El borrador y los datos del proyecto abierto se guardan solos cada poco: esos esperan a que se pare
    // (salvo con la aplicación ya oculta: entonces, enseguida).
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    const slow = !hidden && paths.every((p) => this.active !== null && topDir(p) === this.active && /\/(borrador|proyecto)\.json$/.test(p));
    this.schedule(!slow);
  }

  async write(path: string, data: string | Blob): Promise<void> {
    await this.ready;
    const p = norm(path);
    await this.locked(async () => {
      await this.cache.put(p, data);
      this.paths.add(p);
      await this.markDirty([p]);
    });
  }

  async remove(path: string): Promise<void> {
    await this.ready;
    const p = norm(path);
    await this.locked(async () => {
      if (!this.paths.has(p)) return;
      await this.cache.delete(p);
      this.paths.delete(p);
      await this.markDirty([p]);
    });
  }

  async removeDir(path: string): Promise<void> {
    await this.ready;
    const prefix = norm(path) + '/';
    await this.locked(async () => {
      const gone = [...this.paths].filter((k) => k.startsWith(prefix));
      if (!gone.length) return;
      for (const k of gone) {
        await this.cache.delete(k);
        this.paths.delete(k);
      }
      await this.markDirty(gone);
    });
  }

  /** El proyecto abierto en el editor: lo que llegue de GitHub para él espera a que se cierre. */
  setActive(dir: string | null): void {
    const was = this.active;
    this.active = dir;
    if (was !== null && dir === null) this.schedule(true);
  }

  /** Sincroniza, sin esperar más de lo indicado (sin conexión, la aplicación sigue con la copia local). */
  async refresh(timeoutMs = 6000): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([this.sync(), new Promise<void>((r) => (timer = setTimeout(r, timeoutMs)))]);
    clearTimeout(timer);
  }

  // -------------------------------------------------------------------------
  // Cuándo se sincroniza

  private schedule(quick: boolean): void {
    if (!this.opts.auto || this.disposed || this.holds) return;
    const now = Date.now();
    this.firstPending ??= now;
    if (quick) this.dueQuick ??= now + this.opts.quickDelay;
    else this.dueSlow = now + this.opts.delay;
    const due = Math.min(this.dueQuick ?? Infinity, this.dueSlow ?? Infinity, this.firstPending + this.opts.maxWait);
    this.arm(due - now);
  }

  private arm(ms: number): void {
    if (this.disposed) return;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.sync();
    }, Math.max(0, ms));
  }

  private clearSchedule(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.firstPending = this.dueQuick = this.dueSlow = null;
  }

  // -------------------------------------------------------------------------
  // Sincronizar: bajar lo nuevo de GitHub y subir lo de aquí

  /** Muchas escrituras seguidas (copiar o importar proyectos) que se suben juntas, en un commit, al acabar. */
  async batch<T>(fn: () => Promise<T>): Promise<T> {
    this.holds++;
    try {
      return await fn();
    } finally {
      this.holds--;
      if (!this.holds) await this.sync();
    }
  }

  /** Sincroniza ya. Si hay una en marcha, se hace otra al acabar (una sola, aunque se pida varias veces). */
  sync(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.queued) return this.queued;
    if (!this.running) return (this.running = this.run().finally(() => (this.running = null)));
    this.queued = this.running.then(() => {
      this.queued = null;
      return this.sync();
    });
    return this.queued;
  }

  private async run(): Promise<void> {
    await this.ready;
    this.clearSchedule();
    this.update({ state: 'syncing', message: null });
    try {
      for (let attempt = 0; ; attempt++) {
        await this.pull();
        if (await this.push()) break;
        // La rama ha avanzado mientras se subía (otro dispositivo): se baja lo suyo y se vuelve a intentar.
        if (attempt >= 3) throw new GitHubError('GitHub cambia a la vez desde otro sitio; se vuelve a intentar en un momento.', 'other');
      }
      this.meta.lastSync = new Date().toISOString();
      await this.saveMeta();
      const pending = this.pendingCount();
      // Lo escrito mientras tanto ya ha pedido su propia sincronización (schedule). Lo que queda pendiente
      // por un conflicto o por el proyecto abierto no se reintenta solo: espera a que se resuelva o se cierre.
      this.update({ state: this.meta.conflicts.length ? 'conflict' : 'idle', message: null, pending, conflicts: this.meta.conflicts, lastSync: this.meta.lastSync });
    } catch (e) {
      const err = e instanceof GitHubError ? e : new GitHubError(e instanceof Error ? e.message : String(e), 'other');
      this.update({
        state: err.kind === 'offline' ? 'offline' : 'error',
        message: err.message,
        pending: this.pendingCount(),
        conflicts: this.meta.conflicts,
      });
      // Sin conexión o con GitHub saturado se reintenta solo; con el código de acceso mal, al volver a pedirlo.
      if (this.opts.auto && (err.kind === 'offline' || err.kind === 'ratelimit' || err.kind === 'other')) {
        this.arm(err.retryAfter ? err.retryAfter * 1000 : this.opts.retry);
      }
    }
  }

  private async saveMeta(): Promise<void> {
    await this.cache.putMeta('sync', this.meta);
  }

  private async saveDirty(): Promise<void> {
    await this.cache.putMeta('dirty', this.dirty);
  }

  private async localSha(path: string): Promise<string | undefined> {
    const v = await this.cache.get(path);
    return v === undefined ? undefined : blobSha(await bytesOf(v));
  }

  /** Lee la cabeza de la rama y aplica a la copia local lo que haya cambiado. */
  private async pull(): Promise<void> {
    let head = await this.api.head();
    if (!head) {
      await this.api.init();
      head = await this.api.head();
      if (!head) throw new GitHubError('No se ha podido preparar el repositorio.', 'other');
    }
    if (head.commit !== this.meta.head?.commit) {
      this.meta.remote = await this.api.tree(head.tree);
      this.meta.head = head;
      await this.saveMeta();
    }
    await this.reconcile();
  }

  private async reconcile(): Promise<void> {
    const { remote, base } = this.meta;
    const conflicts = new Set<string>();
    const apply: string[] = [];
    for (const p of new Set([...Object.keys(remote), ...Object.keys(base)])) {
      const r = remote[p];
      if (r === base[p]) continue;
      if (p in this.dirty) {
        // Cambiado aquí y allí: si ha quedado igual, no pasa nada; si no, es un conflicto.
        if ((await this.localSha(p)) === r) {
          await this.locked(async () => {
            this.setBase(p, r);
            delete this.dirty[p];
            await this.saveDirty();
          });
        } else conflicts.add(topDir(p));
        continue;
      }
      if (this.active !== null && topDir(p) === this.active) continue;
      apply.push(p);
    }
    // Lo nuevo de GitHub, unos cuantos ficheros a la vez.
    let next = 0;
    const worker = async () => {
      while (next < apply.length) {
        const p = apply[next++];
        const r = remote[p];
        const data = r === undefined ? undefined : decode(p, await this.api.blob(r));
        await this.locked(async () => {
          if (p in this.dirty) return; // se ha escrito mientras se bajaba: se mira en la próxima
          if (data === undefined) {
            await this.cache.delete(p);
            this.paths.delete(p);
          } else {
            await this.cache.put(p, data);
            this.paths.add(p);
          }
          this.setBase(p, r);
        });
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(6, apply.length) }, worker));
    } finally {
      // Lo ya bajado queda apuntado aunque falle el resto.
      this.meta.conflicts = [...conflicts].sort();
      await this.saveMeta();
      this.update({ conflicts: this.meta.conflicts, pending: this.pendingCount(), ...(apply.length ? { revision: this.status.revision + 1 } : {}) });
    }
  }

  private setBase(path: string, sha: string | undefined): void {
    if (sha === undefined) delete this.meta.base[path];
    else this.meta.base[path] = sha;
  }

  /** Sube lo cambiado aquí en un commit. Devuelve false si la rama ha avanzado entretanto. */
  private async push(): Promise<boolean> {
    const head = this.meta.head!;
    const snapshot: Dirty = { ...this.dirty };
    const blocked = new Set(this.meta.conflicts);
    const changes: TreeChange[] = [];
    const result: Record<string, string | null> = {};
    let cleaned = false;
    for (const [p, n] of Object.entries(snapshot)) {
      if (blocked.has(topDir(p))) continue;
      // Aún no se ha visto lo último de GitHub para este fichero (el proyecto está abierto): espera.
      if (this.meta.remote[p] !== this.meta.base[p]) continue;
      const data = await this.cache.get(p);
      if (data === undefined) {
        if (this.meta.remote[p] !== undefined) {
          changes.push({ path: p, delete: true });
          result[p] = null;
          continue;
        }
      } else {
        const bytes = await bytesOf(data);
        const sha = await blobSha(bytes);
        if (sha !== this.meta.remote[p]) {
          changes.push(typeof data === 'string' ? { path: p, content: data } : { path: p, sha: await this.api.createBlob(bytes) });
          result[p] = sha;
          continue;
        }
      }
      // Nada que subir: igual que en GitHub.
      if (this.dirty[p] === n) {
        delete this.dirty[p];
        cleaned = true;
      }
    }
    if (cleaned) await this.saveDirty();
    if (!changes.length) return true;

    const tree = await this.api.createTree(head.tree, changes);
    const commit = await this.api.createCommit(this.message(Object.keys(result)), tree, head.commit);
    if (!(await this.api.updateRef(commit))) return false;

    await this.locked(async () => {
      this.meta.head = { commit, tree };
      for (const [p, sha] of Object.entries(result)) {
        if (sha === null) delete this.meta.remote[p];
        else this.meta.remote[p] = sha;
        this.setBase(p, sha ?? undefined);
        if (this.dirty[p] === snapshot[p]) delete this.dirty[p];
      }
      await this.saveMeta();
      await this.saveDirty();
    });
    return true;
  }

  private message(paths: string[]): string {
    const dirs = [...new Set(paths.map(topDir))];
    const names = dirs.filter(Boolean);
    if (dirs.includes('')) names.push('muebles y precios propios');
    const list = names.length > 3 ? `${names.slice(0, 3).join(', ')} y ${names.length - 3} más` : names.join(', ');
    return `Reformas (${this.conn.device}): ${list}`;
  }

  // -------------------------------------------------------------------------
  // Conflictos

  /**
   * Resuelve el conflicto de un proyecto (o de los comunes, con ''): «theirs» se queda con lo de GitHub
   * (se pierde lo de aquí), «mine» con lo de este dispositivo (se sube encima de lo de GitHub).
   */
  async resolve(dir: string, keep: 'mine' | 'theirs'): Promise<void> {
    await this.ready;
    const run = async () => {
      const inDir = (p: string) => topDir(p) === dir;
      if (keep === 'mine') {
        await this.locked(async () => {
          for (const p of Object.keys(this.dirty).filter(inDir)) this.setBase(p, this.meta.remote[p]);
        });
      } else {
        const all = new Set([...this.paths, ...Object.keys(this.meta.remote), ...Object.keys(this.dirty)].filter(inDir));
        for (const p of all) {
          const r = this.meta.remote[p];
          const data = r === undefined ? undefined : (await this.localSha(p)) === r ? null : decode(p, await this.api.blob(r));
          await this.locked(async () => {
            delete this.dirty[p];
            if (data === undefined) {
              await this.cache.delete(p);
              this.paths.delete(p);
            } else if (data !== null) {
              await this.cache.put(p, data);
              this.paths.add(p);
            }
            this.setBase(p, r);
          });
        }
        await this.saveDirty();
        this.update({ revision: this.status.revision + 1 });
      }
      this.meta.conflicts = this.meta.conflicts.filter((d) => d !== dir);
      await this.saveMeta();
      this.update({ conflicts: this.meta.conflicts, pending: this.pendingCount() });
    };
    // Después de la sincronización en marcha, si la hay.
    await (this.running ?? Promise.resolve()).catch(() => undefined);
    await run();
    await this.sync();
    if (this.status.state === 'offline' || this.status.state === 'error') throw new Error(this.status.message ?? 'No se ha podido sincronizar.');
  }
}

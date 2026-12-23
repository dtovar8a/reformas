// Copia local de los proyectos guardados en GitHub, en IndexedDB: los ficheros (texto o blob) y el
// estado de la sincronización. Una base de datos por repositorio y rama, aparte de la de «En este
// navegador», para que no se mezclen.

import type { GitHubConnection } from './github';

export interface SyncCache {
  get(path: string): Promise<string | Blob | undefined>;
  put(path: string, data: string | Blob): Promise<void>;
  delete(path: string): Promise<void>;
  /** Las rutas de todos los ficheros. */
  keys(): Promise<string[]>;
  getMeta<T>(key: string): Promise<T | undefined>;
  putMeta(key: string, value: unknown): Promise<void>;
}

/** Nombre de la base de datos de la copia local de un repositorio y rama. */
export const cacheName = (c: Pick<GitHubConnection, 'owner' | 'repo' | 'branch'>): string =>
  `reformas-github:${c.owner.toLowerCase()}/${c.repo.toLowerCase()}#${c.branch}`;

type StoreName = 'files' | 'meta';

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class IdbSyncCache implements SyncCache {
  private db: Promise<IDBDatabase> | null = null;
  constructor(private readonly name: string) {}

  private open(): Promise<IDBDatabase> {
    if (!this.db) {
      this.db = new Promise((resolve, reject) => {
        const req = indexedDB.open(this.name, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
          if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
        };
        req.onsuccess = () => {
          // Si otra pestaña con una versión nueva necesita cambiar la base de datos, no se bloquea.
          req.result.onversionchange = () => req.result.close();
          resolve(req.result);
        };
        req.onerror = () => reject(req.error);
      });
    }
    return this.db;
  }

  private async store(name: StoreName, mode: IDBTransactionMode): Promise<IDBObjectStore> {
    return (await this.open()).transaction(name, mode).objectStore(name);
  }

  async get(path: string): Promise<string | Blob | undefined> {
    return done((await this.store('files', 'readonly')).get(path)) as Promise<string | Blob | undefined>;
  }

  async put(path: string, data: string | Blob): Promise<void> {
    await done((await this.store('files', 'readwrite')).put(data, path));
  }

  async delete(path: string): Promise<void> {
    await done((await this.store('files', 'readwrite')).delete(path));
  }

  async keys(): Promise<string[]> {
    return (await done((await this.store('files', 'readonly')).getAllKeys())) as string[];
  }

  async getMeta<T>(key: string): Promise<T | undefined> {
    return done((await this.store('meta', 'readonly')).get(key)) as Promise<T | undefined>;
  }

  async putMeta(key: string, value: unknown): Promise<void> {
    await done((await this.store('meta', 'readwrite')).put(value, key));
  }
}

/** Borra la copia local de un repositorio (al olvidar la conexión). */
export function deleteCache(name: string): Promise<void> {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}

/** Copia local en memoria, para las pruebas. */
export class MemorySyncCache implements SyncCache {
  files = new Map<string, string | Blob>();
  meta = new Map<string, unknown>();
  async get(path: string) {
    return this.files.get(path);
  }
  async put(path: string, data: string | Blob) {
    this.files.set(path, data);
  }
  async delete(path: string) {
    this.files.delete(path);
  }
  async keys() {
    return [...this.files.keys()];
  }
  async getMeta<T>(key: string) {
    return structuredClone(this.meta.get(key)) as T | undefined;
  }
  async putMeta(key: string, value: unknown) {
    this.meta.set(key, structuredClone(value));
  }
}

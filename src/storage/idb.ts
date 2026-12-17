// Acceso mínimo a IndexedDB: una base "reformas" con dos almacenes, "files" y "config".

type StoreName = 'files' | 'config';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('reformas', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
        if (!db.objectStoreNames.contains('config')) db.createObjectStore('config');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(name: StoreName, mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const db = await openDb();
  return db.transaction(name, mode).objectStore(name);
}

export async function idbGet<T>(name: StoreName, key: string): Promise<T | undefined> {
  return done((await store(name, 'readonly')).get(key)) as Promise<T | undefined>;
}

export async function idbSet(name: StoreName, key: string, value: unknown): Promise<void> {
  await done((await store(name, 'readwrite')).put(value, key));
}

export async function idbDelete(name: StoreName, key: string | IDBKeyRange): Promise<void> {
  await done((await store(name, 'readwrite')).delete(key));
}

export async function idbKeys(name: StoreName, range?: IDBKeyRange): Promise<string[]> {
  return (await done((await store(name, 'readonly')).getAllKeys(range))) as string[];
}

/** Rango de claves que empiezan por un prefijo. */
export const prefixRange = (prefix: string): IDBKeyRange => IDBKeyRange.bound(prefix, prefix + '￿');

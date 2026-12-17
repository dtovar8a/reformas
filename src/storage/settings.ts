// Dónde guarda el usuario sus proyectos. Se recuerda en IndexedDB, junto con el acceso a la carpeta.

import { DirFileStore, IdbFileStore, type FileStore } from './fileStore';
import { idbDelete, idbGet, idbSet } from './idb';

export type StorageKind = 'carpeta' | 'navegador';

export const folderSupported = (): boolean => typeof window.showDirectoryPicker === 'function';

export type StorageStatus =
  | { state: 'unset' }
  | { state: 'ready'; store: FileStore }
  /** Hay una carpeta recordada, pero el navegador pide permiso otra vez (hace falta un clic). */
  | { state: 'needs-permission'; handle: FileSystemDirectoryHandle };

export async function loadStorage(): Promise<StorageStatus> {
  const kind = await idbGet<StorageKind>('config', 'storage');
  if (kind === 'navegador') return { state: 'ready', store: new IdbFileStore() };
  if (kind === 'carpeta' && folderSupported()) {
    const handle = await idbGet<FileSystemDirectoryHandle>('config', 'dirHandle');
    if (handle) {
      const perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm === 'granted') return { state: 'ready', store: new DirFileStore(handle) };
      return { state: 'needs-permission', handle };
    }
  }
  return { state: 'unset' };
}

/** Pide permiso para la carpeta recordada. Debe llamarse desde un clic. */
export async function grantFolder(handle: FileSystemDirectoryHandle): Promise<FileStore | null> {
  const perm = await handle.requestPermission({ mode: 'readwrite' });
  return perm === 'granted' ? new DirFileStore(handle) : null;
}

/** Abre el selector de carpetas. Debe llamarse desde un clic. Devuelve null si se cancela. */
export async function chooseFolder(): Promise<FileStore | null> {
  if (!window.showDirectoryPicker) return null;
  try {
    const handle = await window.showDirectoryPicker({ id: 'reformas', mode: 'readwrite', startIn: 'documents' });
    await idbSet('config', 'storage', 'carpeta');
    await idbSet('config', 'dirHandle', handle);
    return new DirFileStore(handle);
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return null;
    throw e;
  }
}

export async function chooseBrowser(): Promise<FileStore> {
  await idbSet('config', 'storage', 'navegador');
  await idbDelete('config', 'dirHandle');
  return new IdbFileStore();
}

export async function forgetStorage(): Promise<void> {
  await idbDelete('config', 'storage');
}

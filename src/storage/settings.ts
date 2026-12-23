// Dónde guarda el usuario sus proyectos. Se recuerda en IndexedDB, junto con el acceso a la carpeta o la
// conexión con GitHub (el código de acceso se queda solo en este navegador).

import { DirFileStore, IdbFileStore, type FileStore } from './fileStore';
import { GitHubApi, type FetchFn, type GitHubConnection } from './github';
import { GitHubFileStore, type SyncOptions } from './githubStore';
import { flushSave } from '../state/pendingSave';
import { idbDelete, idbGet, idbSet } from './idb';
import { cacheName, deleteCache, IdbSyncCache } from './syncCache';

export type StorageKind = 'carpeta' | 'navegador' | 'github';

export const folderSupported = (): boolean => typeof window.showDirectoryPicker === 'function';

export type StorageStatus =
  | { state: 'unset' }
  | { state: 'ready'; store: FileStore }
  /** Hay una carpeta recordada, pero el navegador pide permiso otra vez (hace falta un clic). */
  | { state: 'needs-permission'; handle: FileSystemDirectoryHandle };

export async function loadStorage(): Promise<StorageStatus> {
  const kind = await idbGet<StorageKind>('config', 'storage');
  if (kind === 'navegador') return { state: 'ready', store: new IdbFileStore() };
  if (kind === 'github') {
    const conn = await savedConnection();
    if (conn) return { state: 'ready', store: githubStore(conn) };
  }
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
  if (perm !== 'granted') return null;
  stopGitHub();
  return new DirFileStore(handle);
}

/** Abre el selector de carpetas. Debe llamarse desde un clic. Devuelve null si se cancela. */
export async function chooseFolder(): Promise<FileStore | null> {
  if (!window.showDirectoryPicker) return null;
  try {
    const handle = await window.showDirectoryPicker({ id: 'reformas', mode: 'readwrite', startIn: 'documents' });
    await idbSet('config', 'storage', 'carpeta');
    await idbSet('config', 'dirHandle', handle);
    stopGitHub();
    return new DirFileStore(handle);
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return null;
    throw e;
  }
}

/** Pide al navegador que no borre lo guardado en él aunque le falte espacio (o tras días sin usar la aplicación). */
function keepStorage(): void {
  void navigator.storage?.persist?.().catch(() => false);
}

export async function chooseBrowser(): Promise<FileStore> {
  keepStorage();
  await idbSet('config', 'storage', 'navegador');
  await idbDelete('config', 'dirHandle');
  stopGitHub();
  return new IdbFileStore();
}

export async function forgetStorage(): Promise<void> {
  await idbDelete('config', 'storage');
}

// ---------------------------------------------------------------------------
// GitHub

/** El almacén de GitHub en uso: uno solo por página, para que no sincronicen dos a la vez. */
let current: GitHubFileStore | null = null;

function syncOptions(): SyncOptions {
  // Las pruebas de extremo a extremo acortan las esperas.
  const fast = Number(localStorage.getItem('reformas.syncDelay'));
  return fast > 0 ? { auto: true, delay: fast, quickDelay: fast, maxWait: fast * 4, retry: fast * 4 } : { auto: true };
}

function githubStore(conn: GitHubConnection): GitHubFileStore {
  const same = current && cacheName(current.conn) === cacheName(conn) && current.conn.token === conn.token && current.conn.device === conn.device;
  if (same) return current!;
  stopGitHub();
  current = new GitHubFileStore(conn, new IdbSyncCache(cacheName(conn)), syncOptions());
  // Si otra pestaña pide usar la aplicación, antes se guarda lo pendiente del editor.
  current.beforeRelease = flushSave;
  // Acceso para las pruebas automáticas (e2e/smoke.mjs).
  const hooks = window as unknown as { __reformas?: Record<string, unknown> };
  hooks.__reformas = { ...hooks.__reformas, github: current };
  return current;
}

function stopGitHub(): void {
  current?.dispose();
  current = null;
}

export async function savedConnection(): Promise<GitHubConnection | null> {
  return (await idbGet<GitHubConnection>('config', 'github')) ?? null;
}

/** Nombre de este dispositivo para los commits, si el usuario no pone otro. */
export function guessDevice(): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Linux/.test(ua)) return 'Linux';
  return 'Navegador';
}

/** Limpia lo escrito en el formulario. Lanza un error si falta algo. */
export function cleanConnection(input: GitHubConnection): GitHubConnection {
  // Se admite también la dirección del repositorio («https://github.com/usuario/repo») o «usuario/repo».
  let owner = input.owner.trim().replace(/^@/, '');
  let repo = input.repo.trim();
  const url = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(repo) ?? /^([^/\s]+)\/([^/\s]+)$/.exec(repo);
  if (url) [owner, repo] = [url[1], url[2]];
  const conn: GitHubConnection = { owner, repo, branch: input.branch.trim() || 'main', token: input.token.trim(), device: input.device.trim() || guessDevice() };
  if (!conn.owner) throw new Error('Falta tu usuario de GitHub.');
  if (!conn.repo) throw new Error('Falta el repositorio de datos.');
  if (!conn.token) throw new Error('Falta el código de acceso.');
  if (!/^[\w.-]+$/.test(conn.owner) || !/^[\w.-]+$/.test(conn.repo)) throw new Error('El usuario y el repositorio solo llevan letras, números, guiones, puntos y guiones bajos.');
  return conn;
}

/**
 * Comprueba la conexión: que el código de acceso abre el repositorio, que es privado y que tiene la rama
 * (o está vacío: se prepara al sincronizar por primera vez). Devuelve la conexión limpia.
 */
export async function checkConnection(input: GitHubConnection, fetchFn?: FetchFn): Promise<GitHubConnection> {
  const conn = cleanConnection(input);
  const api = new GitHubApi(conn, fetchFn);
  const info = await api.repoInfo();
  if (!info.private) {
    throw new Error(
      `El repositorio «${conn.owner}/${conn.repo}» es público: cualquiera podría ver tus proyectos. Hazlo privado en GitHub (Settings → General → Change visibility) o usa otro.`,
    );
  }
  await api.head();
  return conn;
}

/** Comprueba la conexión y la recuerda en este navegador. */
export async function connectGitHub(input: GitHubConnection): Promise<GitHubFileStore> {
  const conn = await checkConnection(input);
  keepStorage();
  await idbSet('config', 'github', conn);
  await idbSet('config', 'storage', 'github');
  return githubStore(conn);
}

/** Olvida la conexión con GitHub en este navegador: el código de acceso y la copia local. */
export async function forgetGitHub(): Promise<void> {
  const conn = await savedConnection();
  stopGitHub();
  await idbDelete('config', 'github');
  if ((await idbGet<StorageKind>('config', 'storage')) === 'github') await forgetStorage();
  if (conn) await deleteCache(cacheName(conn));
}

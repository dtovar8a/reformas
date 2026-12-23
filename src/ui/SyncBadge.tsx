// Estado de la sincronización con GitHub: en la lista de proyectos y en la cabecera del editor. Pulsarlo
// sincroniza en el momento.

import { useSyncExternalStore } from 'react';
import type { FileStore } from '../storage/fileStore';
import { GitHubFileStore, type SyncStatus } from '../storage/githubStore';

const none = () => () => undefined;
const nothing = () => null;

/** Estado de la sincronización, o null si los proyectos no están en GitHub. */
export function useSyncStatus(fs: FileStore | null): SyncStatus | null {
  const gh = fs instanceof GitHubFileStore ? fs : null;
  return useSyncExternalStore(gh ? gh.subscribe : none, gh ? gh.getStatus : nothing);
}

/** Sincroniza ya, si los proyectos están en GitHub. */
export const syncNow = (fs: FileStore): void => {
  if (fs instanceof GitHubFileStore) void fs.sync();
};

/** En el editor, el conflicto del proyecto abierto (se arregla al cerrarlo); en la lista, solo los que hay que resolver a mano. */
const conflicted = (s: SyncStatus, inEditor: boolean) => (inEditor ? s.conflicts : s.stuck).length > 0;

function text(s: SyncStatus, inEditor: boolean): string {
  if (conflicted(s, inEditor) && s.state !== 'syncing') return inEditor ? 'Cambiado también en otro dispositivo' : 'Conflicto con otro dispositivo';
  if (s.state === 'syncing') return 'Sincronizando…';
  if (s.state === 'offline') return s.pending ? 'Sin conexión · pendiente de subir' : 'Sin conexión';
  if (s.state === 'error') return 'Error al sincronizar';
  return s.pending ? 'Pendiente de subir' : 'Sincronizado';
}

function title(s: SyncStatus, inEditor: boolean): string {
  const parts: string[] = [];
  if (s.message) parts.push(s.message);
  if (conflicted(s, inEditor)) {
    parts.push(
      inEditor
        ? 'Este proyecto ha cambiado también en otro dispositivo. Al cerrarlo, lo de aquí se guarda como una versión nueva y se trae lo de GitHub: no se pierde nada.'
        : 'Hay un proyecto que ha cambiado aquí y en otro dispositivo y no se ha podido juntar solo.',
    );
  }
  if (s.pending) parts.push(s.pending === 1 ? '1 fichero por subir.' : `${s.pending} ficheros por subir.`);
  if (s.lastSync) parts.push(`Última sincronización: ${new Date(s.lastSync).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}.`);
  parts.push('Pulsa para sincronizar ahora.');
  return parts.join(' ');
}

export function SyncBadge({ fs, className = '', inEditor = false }: { fs: FileStore; className?: string; inEditor?: boolean }) {
  const s = useSyncStatus(fs);
  if (!s) return null;
  // El estado «conflicto» del almacén, sin conflicto que enseñar aquí, es como «sincronizado».
  const base = s.state === 'conflict' ? 'idle' : s.state;
  const state = conflicted(s, inEditor) && base !== 'syncing' ? 'conflict' : base === 'idle' && s.pending ? 'pending' : base;
  const label = text(s, inEditor);
  return (
    <button
      type="button"
      className={`sync-badge sync-${state} ${className}`}
      title={title(s, inEditor)}
      aria-label={`${label}. Sincronizar ahora`}
      data-state={state}
      onClick={() => syncNow(fs)}
    >
      <span className="sync-dot" aria-hidden="true" />
      <span className="sync-text">{label}</span>
    </button>
  );
}

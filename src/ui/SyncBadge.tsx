// Estado de la sincronización con GitHub: en la lista de proyectos y en la cabecera del editor.

import { useSyncExternalStore } from 'react';
import type { FileStore } from '../storage/fileStore';
import { GitHubFileStore, type SyncStatus } from '../storage/githubStore';

const none = () => () => undefined;
const nothing = () => null;

/** Estado de la sincronización, o null si los proyectos no están en GitHub. */
export function useSyncStatus(fs: FileStore): SyncStatus | null {
  const gh = fs instanceof GitHubFileStore ? fs : null;
  return useSyncExternalStore(gh ? gh.subscribe : none, gh ? gh.getStatus : nothing);
}

function text(s: SyncStatus): string {
  if (s.state === 'conflict') return 'Conflicto con otro dispositivo';
  if (s.state === 'syncing') return 'Sincronizando…';
  if (s.state === 'offline') return s.pending ? 'Sin conexión · pendiente de subir' : 'Sin conexión';
  if (s.state === 'error') return 'Error al sincronizar';
  return s.pending ? 'Pendiente de subir' : 'Sincronizado';
}

function title(s: SyncStatus): string {
  const parts: string[] = [];
  if (s.message) parts.push(s.message);
  if (s.state === 'conflict') parts.push('Resuélvelo en la lista de proyectos.');
  if (s.pending) parts.push(s.pending === 1 ? '1 fichero por subir.' : `${s.pending} ficheros por subir.`);
  if (s.lastSync) parts.push(`Última sincronización: ${new Date(s.lastSync).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}.`);
  return parts.join(' ') || 'Proyectos guardados en GitHub.';
}

export function SyncBadge({ fs, className = '' }: { fs: FileStore; className?: string }) {
  const s = useSyncStatus(fs);
  if (!s) return null;
  const state = s.state === 'idle' && s.pending ? 'pending' : s.conflicts.length ? 'conflict' : s.state;
  return (
    <span className={`sync-badge sync-${state} ${className}`} role="status" title={title(s)} data-state={state}>
      <span className="sync-dot" aria-hidden="true" />
      {s.conflicts.length && s.state !== 'conflict' ? `${text(s)} · conflicto` : text(s)}
    </span>
  );
}

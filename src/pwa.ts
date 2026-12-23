// Aplicación instalable: registra el service worker (solo en la web compilada) y avisa cuando hay una
// versión nueva esperando, para que el usuario elija cuándo recargar.

import { flushSave, pendingSave } from './state/pendingSave';

type Listener = (waiting: ServiceWorker | null) => void;
let waiting: ServiceWorker | null = null;
const listeners = new Set<Listener>();
const emit = (w: ServiceWorker | null) => {
  waiting = w;
  for (const l of listeners) l(w);
};

export function onUpdate(l: Listener): () => void {
  listeners.add(l);
  l(waiting);
  return () => listeners.delete(l);
}

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        // Ya había una versión nueva esperando de otra visita.
        if (reg.waiting && navigator.serviceWorker.controller) emit(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const sw = reg.installing;
          sw?.addEventListener('statechange', () => {
            // Si no había ninguno, es la primera instalación: no hay nada que actualizar.
            if (sw.state === 'installed' && navigator.serviceWorker.controller) emit(sw);
          });
        });
      })
      .catch(() => undefined);
  });
}

/** Pasa a la versión nueva: guarda lo pendiente y recarga cuando el nuevo service worker manda. */
export async function applyUpdate(): Promise<void> {
  if (!waiting) return;
  if (pendingSave()) await flushSave();
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  waiting.postMessage('skip-waiting');
}

// Tema claro, oscuro o el del sistema. Se guarda en el navegador; el botón de la cabecera y el menú ⋮
// (en pantallas estrechas) comparten el mismo estado.

import { useSyncExternalStore } from 'react';
import { IconTheme } from './icons';

type Theme = 'auto' | 'claro' | 'oscuro';
const KEY = 'reformas-tema';
const LABEL: Record<Theme, string> = { auto: 'Tema: automático', claro: 'Tema: claro', oscuro: 'Tema: oscuro' };
const NEXT: Record<Theme, Theme> = { auto: 'claro', claro: 'oscuro', oscuro: 'auto' };

function apply(t: Theme) {
  const root = document.documentElement;
  if (t === 'auto') delete root.dataset.theme;
  else root.dataset.theme = t === 'claro' ? 'light' : 'dark';
}

const stored = (): Theme => (localStorage.getItem(KEY) as Theme | null) ?? 'auto';
let current: Theme | null = null;
const listeners = new Set<() => void>();
const get = (): Theme => (current ??= stored());

export function initTheme() {
  apply(get());
}

/** Pasa al tema siguiente: automático → claro → oscuro. */
export function nextTheme(): void {
  current = NEXT[get()];
  apply(current);
  localStorage.setItem(KEY, current);
  for (const l of listeners) l();
}

/** El nombre del tema actual («Tema: claro»…), al día. */
export function useThemeLabel(): string {
  const t = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    get,
  );
  return LABEL[t];
}

export function ThemeToggle({ className }: { className?: string }) {
  const label = useThemeLabel();
  return (
    <button type="button" className={`icon-btn${className ? ` ${className}` : ''}`} title={label} aria-label={label} onClick={nextTheme}>
      <IconTheme />
    </button>
  );
}

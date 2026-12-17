import { useEffect, useState } from 'react';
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

export function initTheme() {
  apply((localStorage.getItem(KEY) as Theme | null) ?? 'auto');
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(KEY) as Theme | null) ?? 'auto');
  useEffect(() => {
    apply(theme);
    localStorage.setItem(KEY, theme);
  }, [theme]);
  return (
    <button type="button" className="icon-btn" title={LABEL[theme]} aria-label={LABEL[theme]} onClick={() => setTheme(NEXT[theme])}>
      <IconTheme />
    </button>
  );
}

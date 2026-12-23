// Sección plegable que recuerda, en este navegador, si la tenías abierta. Se recuerda por su nombre:
// «Medidas» queda abierta o cerrada en los muros, los muebles y todo lo que la tenga.

import { useState, type ReactNode } from 'react';

const KEY = 'reformas.folds';
let memo: Record<string, boolean> | null = null;

function folds(): Record<string, boolean> {
  if (memo) return memo;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    memo = v && typeof v === 'object' ? (v as Record<string, boolean>) : {};
  } catch {
    memo = {};
  }
  return memo;
}

function remember(id: string, open: boolean) {
  memo = { ...folds(), [id]: open };
  try {
    localStorage.setItem(KEY, JSON.stringify(memo));
  } catch {
    // Sin almacenamiento local: vale hasta cerrar.
  }
}

export function Fold({ id, title, children, defaultOpen = true }: { id: string; title: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(() => folds()[id] ?? defaultOpen);
  return (
    <details
      className="fold"
      open={open}
      onToggle={(e) => {
        const now = e.currentTarget.open;
        if (now === open) return;
        setOpen(now);
        remember(id, now);
      }}
    >
      <summary className="fold-title">{title}</summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}

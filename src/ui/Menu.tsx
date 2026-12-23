// Menú desplegable de un botón: se abre con clic, se mueve con las flechas y se cierra con Esc,
// al elegir o al pulsar fuera.

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

export interface MenuItem {
  label: ReactNode;
  /** Atajo de teclado, a la derecha. */
  hint?: string;
  title?: string;
  disabled?: boolean;
  onSelect: () => void;
}

export function Menu({ label, items, title, className }: { label: ReactNode; items: MenuItem[]; title?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const button = () => root.current?.querySelector<HTMLButtonElement>('.menu-button');
  const entries = () => [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];

  useEffect(() => {
    if (!open) return;
    entries()[0]?.focus();
    const down = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Solo cierra el menú: que no cancele también lo que se esté haciendo en el plano.
      e.stopPropagation();
      setOpen(false);
      button()?.focus();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);

  const onKey = (e: KeyboardEvent) => {
    const list = entries();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    let to = -1;
    if (e.key === 'ArrowDown') to = (at + 1) % list.length;
    else if (e.key === 'ArrowUp') to = (at - 1 + list.length) % list.length;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = list.length - 1;
    else if (e.key === 'Tab') setOpen(false);
    if (to < 0) return;
    e.preventDefault();
    list[to]?.focus();
  };

  return (
    <div className={`menu${className ? ` ${className}` : ''}`} ref={root}>
      <button type="button" className="btn menu-button" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} title={title} onClick={() => setOpen(!open)}>
        {label}
        <span className="menu-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div role="menu" id={id} className="menu-list" onKeyDown={onKey}>
          {items.map((it, i) => (
            <button
              key={i}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              title={it.title}
              onClick={() => {
                setOpen(false);
                it.onSelect();
              }}
            >
              <span>{it.label}</span>
              {it.hint && <kbd>{it.hint}</kbd>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

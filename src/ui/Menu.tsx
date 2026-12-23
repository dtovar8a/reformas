// Menús: el desplegable de un botón (Menu) y el que sale en un punto, como el del clic derecho
// (ContextMenu). Se mueven con las flechas y se cierran con Esc, al elegir o al pulsar fuera.

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';

export interface MenuItem {
  label: ReactNode;
  /** Atajo de teclado, a la derecha. */
  hint?: string;
  title?: string;
  disabled?: boolean;
  /** Raya encima, para separarlo de lo anterior. */
  separated?: boolean;
  onSelect: () => void;
}

/** Cierra al pulsar fuera de root o con Esc (que no llega a lo de debajo: no cancela nada del plano). */
function useDismiss(root: RefObject<HTMLElement | null>, open: boolean, close: (byKey: boolean) => void) {
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close(false);
    };
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close(true);
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [open, root, close]);
}

/** La lista de un menú: enfoca la primera opción y se recorre con las flechas, Inicio y Fin. */
function MenuList({
  id,
  items,
  label,
  onPick,
  onTab,
  className,
  style,
  needsPress = false,
}: {
  id?: string;
  items: MenuItem[];
  label?: string;
  onPick: () => void;
  onTab: () => void;
  className: string;
  style?: React.CSSProperties;
  /** Abierto con el dedo: el clic que sigue a levantarlo no cuenta; hay que volver a tocar (o usar el teclado). */
  needsPress?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const armed = useRef(!needsPress);
  const entries = () => [...(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];
  useEffect(() => {
    entries()[0]?.focus();
  }, []);
  const onKey = (e: KeyboardEvent) => {
    const list = entries();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    let to = -1;
    if (e.key === 'ArrowDown') to = (at + 1) % list.length;
    else if (e.key === 'ArrowUp') to = (at - 1 + list.length) % list.length;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = list.length - 1;
    else if (e.key === 'Tab') onTab();
    if (to < 0) return;
    e.preventDefault();
    list[to]?.focus();
  };
  return (
    <div ref={ref} role="menu" id={id} aria-label={label} className={className} style={style} onKeyDown={onKey} onPointerDown={() => (armed.current = true)}>
      {items.map((it, i) => (
        <button
          key={i}
          type="button"
          role="menuitem"
          className={it.separated ? 'menu-sep' : undefined}
          disabled={it.disabled}
          title={it.title}
          onClick={(e) => {
            // detail 0: con el teclado.
            if (!armed.current && e.detail !== 0) return;
            onPick();
            it.onSelect();
          }}
        >
          <span>{it.label}</span>
          {it.hint && <kbd>{it.hint}</kbd>}
        </button>
      ))}
    </div>
  );
}

/**
 * Botón con su menú desplegable. Con ariaLabel, el botón es solo un icono (label), sin flecha: el menú
 * ⋮ de las pantallas estrechas.
 */
export function Menu({ label, items, title, className, ariaLabel }: { label: ReactNode; items: MenuItem[]; title?: string; className?: string; ariaLabel?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const button = () => root.current?.querySelector<HTMLButtonElement>('.menu-button');
  const close = useRef((byKey: boolean) => {
    setOpen(false);
    if (byKey) button()?.focus();
  }).current;
  useDismiss(root, open, close);
  return (
    <div className={`menu${className ? ` ${className}` : ''}`} ref={root}>
      <button
        type="button"
        className={`${ariaLabel ? 'icon-btn' : 'btn'} menu-button`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={ariaLabel}
        title={title}
        onClick={() => setOpen(!open)}
      >
        {label}
        {!ariaLabel && (
          <span className="menu-caret" aria-hidden="true">
            ▾
          </span>
        )}
      </button>
      {open && <MenuList id={id} items={items} className="menu-list" onPick={() => setOpen(false)} onTab={() => setOpen(false)} />}
    </div>
  );
}

/**
 * Menú en un punto (x, y), relativo a su contenedor (que va con position: relative); si no cabe, se
 * mete dentro. Al cerrarse, el foco vuelve a donde estaba.
 */
export function ContextMenu({ x, y, items, label, onClose, touch = false }: { x: number; y: number; items: MenuItem[]; label: string; onClose: () => void; touch?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ x, y });
  const before = useRef<Element | null>(document.activeElement);
  const close = useRef(() => {
    onClose();
    (before.current as HTMLElement | null)?.focus?.();
  }).current;
  useDismiss(root, true, close);
  useLayoutEffect(() => {
    const el = root.current;
    const box = el?.parentElement?.getBoundingClientRect();
    if (!el || !box) return;
    const r = el.getBoundingClientRect();
    setAt({ x: Math.max(4, Math.min(x, box.width - r.width - 4)), y: Math.max(4, Math.min(y, box.height - r.height - 4)) });
  }, [x, y]);
  return (
    // Lo que se hace en el menú no llega al plano de debajo (ni sus teclas a los atajos).
    <div
      ref={root}
      className="context-menu"
      style={{ left: at.x, top: at.y }}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <MenuList items={items} label={label} className="menu-list menu-list-context" onPick={onClose} onTab={close} needsPress={touch} />
    </div>
  );
}

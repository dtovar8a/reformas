// Ayuda de los paneles en una línea: la primera frase a la vista y el resto tras «?».

import { Children, useId, useState, type ReactNode } from 'react';

export function Help({ summary, children, className }: { summary: ReactNode; children?: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const cls = `help muted small${className ? ` ${className}` : ''}`;
  // Sin nada más que contar (o solo con condiciones que no se cumplen), sin «?».
  if (!Children.toArray(children).some((c) => c !== '')) return <p className={cls}>{summary}</p>;
  return (
    <div className={cls}>
      <p>
        {summary}{' '}
        <button type="button" className="help-more" aria-expanded={open} aria-controls={id} aria-label="Más ayuda" title={open ? 'Menos ayuda' : 'Más ayuda'} onClick={() => setOpen(!open)}>
          ?
        </button>
      </p>
      {open && (
        <div id={id} className="help-body">
          {children}
        </div>
      )}
    </div>
  );
}

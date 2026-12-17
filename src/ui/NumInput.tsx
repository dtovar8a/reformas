import { useEffect, useState } from 'react';
import { num2, parseNum } from '../model/format';

interface Props {
  value: number;
  label: string;
  min?: number;
  className?: string;
  placeholder?: string;
  /** Se llama al pulsar Intro o salir del campo, con el número ya validado. */
  onCommit: (v: number) => void;
}

/** Campo numérico compacto, sin etiqueta visible (para tablas). Acepta coma decimal y puntos de miles. */
export function NumInput({ value, label, min = 0, className, placeholder, onCommit }: Props) {
  const show = (v: number) => (v === 0 && placeholder !== undefined ? '' : num2(v));
  const [text, setText] = useState(show(value));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(show(value));
    setBad(false);
  }, [value]);
  const commit = () => {
    const v = text.trim() === '' && placeholder !== undefined ? 0 : parseNum(text);
    if (v === null || v < min) {
      setBad(true);
      return;
    }
    setBad(false);
    if (Math.abs(v - value) > 1e-9) onCommit(v);
    else setText(show(value));
  };
  return (
    <input
      className={`cell-num ${bad ? 'is-bad' : ''} ${className ?? ''}`}
      inputMode="decimal"
      aria-label={label}
      aria-invalid={bad}
      placeholder={placeholder}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        } else if (e.key === 'Escape') {
          // Que no cierre la ventana: solo deshace lo escrito.
          e.preventDefault();
          e.stopPropagation();
          setText(show(value));
          setBad(false);
        }
      }}
    />
  );
}

import { useId, useState } from 'react';
import { num2, parseNum } from '../model/format';

interface Props {
  label: string;
  value: number;
  unit?: string;
  min?: number;
  max?: number;
  disabled?: boolean;
  /** Se llama al pulsar Intro o salir del campo, con el número ya validado. */
  onCommit: (v: number) => void;
}

/** Campo numérico que acepta coma decimal y solo aplica el cambio al confirmar. */
export function NumberField({ label, value, unit, min, max, disabled, onCommit }: Props) {
  const id = useId();
  const [text, setText] = useState(num2(value));
  const [bad, setBad] = useState(false);
  // Si el valor cambia desde fuera, el texto lo sigue en el mismo dibujo (sin un instante con el anterior).
  const [shown, setShown] = useState(value);
  if (!Object.is(value, shown)) {
    setShown(value);
    setText(num2(value));
    setBad(false);
  }
  const commit = () => {
    const v = parseNum(text);
    if (v === null || (min !== undefined && v < min) || (max !== undefined && v > max)) {
      setBad(true);
      return;
    }
    setBad(false);
    if (Math.abs(v - value) > 1e-9) onCommit(v);
    else setText(num2(value));
  };
  return (
    <label className={`field ${disabled ? 'is-disabled' : ''}`} htmlFor={id}>
      <span className="field-label">{label}</span>
      <span className={`field-input ${bad ? 'is-bad' : ''}`}>
        <input
          id={id}
          inputMode="decimal"
          value={text}
          disabled={disabled}
          aria-invalid={bad}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            } else if (e.key === 'Escape') {
              setText(num2(value));
              setBad(false);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        {unit && <span className="field-unit">{unit}</span>}
      </span>
    </label>
  );
}

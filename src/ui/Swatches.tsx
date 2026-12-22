// Muestras de color para elegir uno (con «+» para cualquier otro): pintura, alicatado, pelo, ropa…

export function Swatches({ colors, value, onPick, label }: { colors: { label: string; color: string }[]; value: string | undefined; onPick: (c: string) => void; label: string }) {
  const custom = value && !colors.some((c) => c.color === value) ? value : null;
  return (
    <div className="finish-swatches" role="radiogroup" aria-label={label}>
      {colors.map((c) => (
        <button key={c.color} type="button" role="radio" aria-checked={value === c.color} title={c.label} aria-label={c.label} style={{ background: c.color }} onClick={() => onPick(c.color)} />
      ))}
      <label className={`finish-custom ${custom ? 'is-on' : ''}`} title="Otro color" style={custom ? { background: custom } : undefined}>
        <input type="color" aria-label={`${label}: otro color`} value={value ?? '#ffffff'} onChange={(e) => onPick(e.target.value)} />
        <span aria-hidden="true">+</span>
      </label>
    </div>
  );
}

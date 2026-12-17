import { num2 } from '../model/format';

const STEPS_M = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100];

/** Barra de escala de tres tramos, como en el artefacto de la reforma. */
export function ScaleBar({ zoom }: { zoom: number }) {
  const step = STEPS_M.find((m) => m * 100 * zoom >= 40) ?? STEPS_M[STEPS_M.length - 1];
  const w = step * 100 * zoom;
  return (
    <div className="scalebar" aria-label={`Escala: cada tramo mide ${num2(step)} m`}>
      <svg width={w * 3 + 24} height={30}>
        {[0, 1, 2].map((i) => (
          <rect key={i} x={4 + i * w} y={4} width={w} height={6} className={i % 2 ? 'sb-light' : 'sb-dark'} />
        ))}
        {[0, 1, 2, 3].map((i) => (
          <text key={i} x={4 + i * w} y={24} className="sb-text">
            {i === 3 ? `${num2(step * 3)} m` : num2(step * i)}
          </text>
        ))}
      </svg>
    </div>
  );
}

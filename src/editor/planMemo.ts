import type { Plan } from '../model/types';

/**
 * Comparador para memo: la capa solo se vuelve a dibujar si cambia alguna de estas partes del plano
 * o cualquiera de sus otras props. Así, al arrastrar un mueble no se redibujan los muros ni las cotas.
 * Cada parte del plano es un objeto nuevo cuando cambia algo de ella, y el mismo cuando no.
 */
export function samePlanParts(...keys: (keyof Plan)[]) {
  return (prev: Readonly<{ plan: Plan }>, next: Readonly<{ plan: Plan }>): boolean => {
    const a = prev as Readonly<Record<string, unknown>>;
    const b = next as Readonly<Record<string, unknown>>;
    for (const k in a) if (k !== 'plan' && !Object.is(a[k], b[k])) return false;
    for (const k in b) if (!(k in a)) return false;
    return keys.every((k) => prev.plan[k] === next.plan[k]);
  };
}

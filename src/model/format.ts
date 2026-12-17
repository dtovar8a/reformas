// Números y fechas en español.

const m2 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const m1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const n0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const n2 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });

/** Longitud en metros con dos decimales: 350 → "3,50". */
export const metres = (cm: number): string => m2.format(cm / 100);

/** Longitud en metros con un decimal: 1090 → "10,9". */
export const metres1 = (cm: number): string => m1.format(cm / 100);

export const cm0 = (cm: number): string => n0.format(cm);
export const num2 = (v: number): string => n2.format(v);

/** Superficie en m² con dos decimales: 78.1 → "78,10 m²". */
export const sqm = (v: number): string => `${m2.format(v)} m²`;

const dateFmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const date = (iso: string): string => dateFmt.format(new Date(iso));
export const dateTime = (iso: string): string => dateTimeFmt.format(new Date(iso));

/** Lee un número escrito con coma o punto decimal. */
export function parseNum(text: string): number | null {
  const v = Number(text.trim().replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(v) ? v : null;
}

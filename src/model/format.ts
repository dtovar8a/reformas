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

/**
 * Lee un número escrito con coma o punto decimal, y con puntos de miles si lleva coma o grupos de tres
 * cifras ("1.250,5", "12.000"). Ignora espacios, € y %.
 */
export function parseNum(text: string): number | null {
  let t = text.trim().replace(/[\s€%]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (t === '') return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

const eurFmt = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
/** Importe en euros: 1234.5 → "1234,50 €". */
export const eur = (v: number): string => eurFmt.format(v);

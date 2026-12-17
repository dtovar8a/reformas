const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

/** Identificador corto y aleatorio, con un prefijo que indica qué es (n, w, o, p, v). */
export function newId(prefix: string): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
  return `${prefix}_${s}`;
}

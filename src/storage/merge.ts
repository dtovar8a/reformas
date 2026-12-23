// Conflictos con otro dispositivo: un proyecto que ha cambiado aquí y en GitHub a la vez se arregla solo,
// sin perder nada. Se queda lo de GitHub (lo último que se subió) y lo de este dispositivo se guarda
// aparte: el borrador, como una versión nueva («Cambios desde <dispositivo>»), y una versión cambiada en
// los dos sitios, como otra versión. Los muebles y precios propios (comunes a todos los proyectos) se juntan.
//
// Aquí solo se decide el contenido; githubStore.ts baja lo de GitHub y escribe el resultado.

import { newId } from '../model/ids';
import { FORMAT, type Draft, type Version } from '../model/types';
import { stableJson } from './repository';

/** Un fichero en conflicto: lo de aquí y lo de GitHub (undefined si no está). Ruta relativa al proyecto. */
export interface ConflictFile {
  path: string;
  local: string | Blob | undefined;
  remote: string | Blob | undefined;
}

export interface MergeResult {
  /** Contenido final de cada fichero (null: no está), con la ruta relativa al proyecto. */
  files: Record<string, string | Blob | null>;
  /** Versiones nuevas con lo de este dispositivo. */
  saved: { number: number; name: string }[];
}

const versionFile = (n: number) => `versiones/v${String(n).padStart(3, '0')}.json`;

function parse<T>(data: string | Blob | undefined): T | null {
  if (typeof data !== 'string') return null;
  try {
    return JSON.parse(data) as T;
  } catch {
    return null;
  }
}

/**
 * Arregla el conflicto de un proyecto que está aquí y en GitHub. numbers: los números de versión que hay
 * (aquí y en GitHub), para no repetirlos.
 */
export function mergeProject(conflicts: ConflictFile[], numbers: number[], device: string, now = new Date().toISOString()): MergeResult {
  const files: MergeResult['files'] = {};
  const saved: MergeResult['saved'] = [];
  let next = Math.max(0, ...numbers) + 1;
  const keepAside = (v: Omit<Version, 'id' | 'number' | 'format'>) => {
    const number = next++;
    files[versionFile(number)] = stableJson({ ...v, format: FORMAT, id: newId('v'), number } satisfies Version, 1);
    saved.push({ number, name: v.name });
  };

  for (const f of conflicts) {
    // Lo que se borró en un sitio y se cambió en el otro, se queda (cambiado).
    if (f.remote === undefined || f.local === undefined) {
      files[f.path] = f.remote ?? f.local ?? null;
      continue;
    }
    files[f.path] = f.remote;
    if (f.path === 'borrador.json') {
      const mine = parse<Draft>(f.local);
      const theirs = parse<Draft>(f.remote);
      if (!mine?.plan) throw new Error('El borrador de este dispositivo está dañado.');
      if (theirs?.plan && stableJson(theirs.plan) === stableJson(mine.plan)) continue;
      keepAside({
        name: `Cambios desde ${device}`,
        note: `El borrador que había en ${device} cuando el proyecto cambió también en otro dispositivo.`,
        date: now,
        parent: mine.baseVersion ?? null,
        plan: mine.plan,
      });
    } else if (/^versiones\/v\d+\.json$/.test(f.path)) {
      const mine = parse<Version>(f.local);
      const theirs = parse<Version>(f.remote);
      if (!mine?.plan) throw new Error('Una versión de este dispositivo está dañada.');
      if (theirs && stableJson({ ...theirs, edited: undefined }) === stableJson({ ...mine, edited: undefined })) continue;
      keepAside({ name: `${mine.name} (${device})`, note: mine.note, date: mine.date, ...(mine.edited ? { edited: mine.edited } : {}), parent: mine.parent ?? null, plan: mine.plan });
    }
    // Los datos del proyecto, el presupuesto y el plano de fondo: los de GitHub.
  }
  return { files, saved };
}

/** Los comunes (mis-muebles.json y mis-precios.json): se juntan; si uno está en los dos, el de GitHub. */
export function mergeCommon(conflicts: ConflictFile[]): MergeResult {
  const files: MergeResult['files'] = {};
  for (const f of conflicts) {
    const mine = parse<unknown>(f.local);
    const theirs = parse<unknown>(f.remote);
    if (f.path === 'mis-muebles.json' && Array.isArray(mine) && Array.isArray(theirs)) {
      const ids = new Set(theirs.map((m) => (m as { id?: unknown }).id));
      files[f.path] = stableJson([...theirs, ...mine.filter((m) => !ids.has((m as { id?: unknown }).id))], 2);
    } else if (f.path === 'mis-precios.json' && mine && theirs && typeof mine === 'object' && typeof theirs === 'object') {
      files[f.path] = stableJson({ ...(mine as object), ...(theirs as object) }, 2);
    } else files[f.path] = f.remote ?? f.local ?? null;
  }
  return { files, saved: [] };
}

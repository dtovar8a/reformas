// Exportar e importar proyectos en un .zip, para llevarlos de un sitio a otro (del navegador a una
// carpeta, de un equipo a otro, de la versión local a la publicada) o para guardar una copia.
//
// El .zip es una carpeta de proyectos como la de guardar «En una carpeta de tu disco»: una carpeta por
// proyecto (proyecto.json, borrador.json, el plano de fondo, presupuesto.json y versiones/) y, en la
// raíz, los comunes (mis-muebles.json y mis-precios.json). Descomprimido, se puede abrir tal cual.
//
// Al importar, cada proyecto va a una carpeta nueva (con « (2)» si el nombre ya está), y los muebles
// propios y los precios se añaden a los que ya hay, sin cambiar ninguno.

import { sanitizePrices } from '../model/budget';
import { sanitizeMyFurniture } from '../model/furniture';
import type { FileStore } from './fileStore';
import { folderName, stableJson, type Repository } from './repository';
import { unzip, zip, ZipError, type ZipEntry } from './zip';

const PROJECT = 'proyecto.json';
const MY_FURNITURE = 'mis-muebles.json';
const MY_PRICES = 'mis-precios.json';

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Todos los ficheros que cuelgan de path (con sus subcarpetas), con la ruta relativa a path. */
async function walk(fs: FileStore, path: string): Promise<string[]> {
  const out = (await fs.listFiles(path)).slice();
  for (const d of await fs.listDirs(path)) for (const f of await walk(fs, `${path}/${d}`)) out.push(`${d}/${f}`);
  return out.sort();
}

/** .zip con estos proyectos (por su carpeta) y los muebles propios y los precios. */
export async function exportProjects(repo: Repository, dirs: string[]): Promise<Blob> {
  const entries: ZipEntry[] = [];
  for (const dir of dirs) {
    for (const rel of await walk(repo.fs, dir)) {
      const blob = await repo.fs.readBlob(`${dir}/${rel}`);
      if (blob) entries.push({ path: `${dir}/${rel}`, data: new Uint8Array(await blob.arrayBuffer()) });
    }
  }
  const furniture = await repo.loadMyFurniture();
  if (furniture.length) entries.push({ path: MY_FURNITURE, data: enc.encode(stableJson(furniture, 2)) });
  const prices = await repo.loadPrices();
  if (Object.keys(prices).length) entries.push({ path: MY_PRICES, data: enc.encode(stableJson(prices, 2)) });
  return zip(entries);
}

export interface ImportResult {
  /** Proyectos importados: carpeta y nombre. */
  projects: { dir: string; name: string }[];
  /** Muebles propios y precios añadidos. */
  furniture: number;
  prices: number;
  /** Lo que no se ha podido importar, por fichero. */
  errors: string[];
}

export const MIME_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml' };

/** Ruta segura dentro del .zip: sin «..», sin unidades ni rutas absolutas, y sin lo que añade macOS. */
function safePath(path: string): string | null {
  const segs = path.split('/').filter((s) => s && s !== '.');
  if (!segs.length || segs.some((s) => s === '..' || /^[a-zA-Z]:$/.test(s)) || segs[0] === '__MACOSX' || segs[segs.length - 1] === '.DS_Store') return null;
  return segs.join('/');
}

function parseJson(data: Uint8Array | undefined): unknown {
  if (!data) return null;
  try {
    return JSON.parse(dec.decode(data));
  } catch {
    return null;
  }
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Importa los proyectos de estos .zip (y sus muebles propios y precios). */
export async function importProjects(repo: Repository, files: { name: string; data: Blob }[]): Promise<ImportResult> {
  const result: ImportResult = { projects: [], furniture: 0, prices: 0, errors: [] };
  for (const file of files) {
    let entries: ZipEntry[];
    try {
      entries = await unzip(file.data);
    } catch (e) {
      result.errors.push(`«${file.name}»: ${e instanceof ZipError ? e.message : 'no se ha podido leer.'}`);
      continue;
    }
    const byPath = new Map<string, Uint8Array>();
    for (const e of entries) {
      const p = safePath(e.path);
      if (p) byPath.set(p, e.data);
    }
    // Un proyecto es una carpeta con proyecto.json (a cualquier profundidad: el .zip puede llevar una
    // carpeta por encima), o el propio .zip si lo lleva en la raíz.
    const found = [...byPath.keys()].filter((p) => p === PROJECT || p.endsWith(`/${PROJECT}`)).map((p) => p.slice(0, -PROJECT.length).replace(/\/$/, ''));
    // En el orden del .zip, sin los que van dentro de otro proyecto.
    const roots = found.filter((r) => !found.some((q) => q !== r && (q === '' || r.startsWith(`${q}/`))));
    const inside = (p: string) => roots.some((r) => r === '' || p.startsWith(`${r}/`));
    if (!roots.length) result.errors.push(`«${file.name}» no tiene ningún proyecto de Reformas.`);

    for (const root of roots) {
      const pre = root ? `${root}/` : '';
      const raw = parseJson(byPath.get(`${pre}${PROJECT}`));
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        result.errors.push(`«${file.name}»: el proyecto «${root || file.name}» está dañado (${PROJECT}).`);
        continue;
      }
      const meta = raw as { name?: unknown };
      const original = typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : root.split('/').pop() || 'Proyecto';
      // Carpeta nueva, como al crear: con « (2)» si ya hay una con ese nombre, y el nombre igual.
      const taken = new Set((await repo.fs.listDirs('')).map((d) => d.toLowerCase()));
      const base = folderName(root.split('/').pop() || original);
      let dir = base;
      let n = 1;
      while (taken.has(dir.toLowerCase())) dir = `${base} (${++n})`;
      const name = n > 1 ? `${original} (${n})` : original;
      try {
        for (const [p, data] of byPath) {
          if (!p.startsWith(pre) || p === `${pre}${PROJECT}`) continue;
          const rel = p.slice(pre.length);
          const ext = rel.split('.').pop()?.toLowerCase() ?? '';
          await repo.fs.write(`${dir}/${rel}`, ext === 'json' ? dec.decode(data) : new Blob([data as BlobPart], { type: MIME_TYPES[ext] ?? 'application/octet-stream' }));
        }
        // El proyecto.json, el último: hasta tenerlo, la carpeta no sale en la lista.
        await repo.fs.write(`${dir}/${PROJECT}`, stableJson({ ...raw, name }, 2));
        result.projects.push({ dir, name });
      } catch (e) {
        result.errors.push(`«${file.name}»: no se ha podido importar «${original}» (${message(e)}).`);
        await repo.fs.removeDir(dir).catch(() => undefined);
      }
    }

    // Comunes (los de fuera de los proyectos): se añaden los que no hay, sin cambiar los que ya están.
    const common = (name: string) => [...byPath.keys()].find((p) => (p === name || p.endsWith(`/${name}`)) && !inside(p));
    const fp = common(MY_FURNITURE);
    if (fp) {
      const mine = await repo.loadMyFurniture();
      const ids = new Set(mine.map((m) => m.id));
      const add = sanitizeMyFurniture(parseJson(byPath.get(fp))).filter((m) => !ids.has(m.id));
      if (add.length) {
        await repo.saveMyFurniture([...mine, ...add]);
        result.furniture += add.length;
      }
    }
    const pp = common(MY_PRICES);
    if (pp) {
      const mine = await repo.loadPrices();
      const add = Object.entries(sanitizePrices(parseJson(byPath.get(pp)))).filter(([k]) => !(k in mine));
      if (add.length) {
        await repo.savePrices({ ...mine, ...Object.fromEntries(add) });
        result.prices += add.length;
      }
    }
  }
  return result;
}

/**
 * Copia a otro sitio de guardado (de la carpeta o el navegador a GitHub) los proyectos que no tiene ya
 * (por su id, para no duplicarlos si se copia dos veces), con los muebles propios y los precios.
 */
export async function copyProjects(from: Repository, to: Repository): Promise<ImportResult> {
  const have = new Set((await to.list()).map((p) => p.meta.id));
  const dirs = (await from.list()).filter((p) => !have.has(p.meta.id)).map((p) => p.dir);
  if (dirs.length) return importProjects(to, [{ name: from.fs.label, data: await exportProjects(from, dirs) }]);
  // Sin proyectos que copiar: solo los comunes que falten.
  const result: ImportResult = { projects: [], furniture: 0, prices: 0, errors: [] };
  const mine = await to.loadMyFurniture();
  const ids = new Set(mine.map((m) => m.id));
  const furniture = (await from.loadMyFurniture()).filter((m) => !ids.has(m.id));
  if (furniture.length) {
    await to.saveMyFurniture([...mine, ...furniture]);
    result.furniture = furniture.length;
  }
  const prices = await to.loadPrices();
  const add = Object.entries(await from.loadPrices()).filter(([k]) => !(k in prices));
  if (add.length) {
    await to.savePrices({ ...prices, ...Object.fromEntries(add) });
    result.prices = add.length;
  }
  return result;
}

/** Texto para el usuario con lo importado. */
export function importSummary(r: ImportResult): string {
  const names = r.projects.map((p) => `«${p.name}»`);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0];
  const parts: string[] = [];
  if (r.projects.length) parts.push(`${r.projects.length === 1 ? 'Importado' : `Importados ${r.projects.length} proyectos:`} ${list}.`);
  const extra = [r.furniture ? `${r.furniture} ${r.furniture === 1 ? 'mueble propio' : 'muebles propios'}` : '', r.prices ? `${r.prices} ${r.prices === 1 ? 'precio' : 'precios'}` : '']
    .filter(Boolean)
    .join(' y ');
  if (extra) parts.push(`${r.projects.length ? 'También' : 'Añadidos'} ${extra}.`);
  if (!parts.length && !r.errors.length) parts.push('No había nada que importar.');
  return parts.join(' ');
}

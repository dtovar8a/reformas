// Un "sistema de ficheros" mínimo con dos implementaciones aquí: una carpeta del disco (API de acceso
// al sistema de archivos, Chrome y Edge) o el propio navegador (IndexedDB). La tercera, un repositorio
// privado de GitHub, está en githubStore.ts. Las rutas usan "/" y la raíz es "".

import { idbDelete, idbGet, idbKeys, idbSet, prefixRange } from './idb';

export interface FileStore {
  readonly kind: 'carpeta' | 'navegador' | 'github';
  /** Nombre que se enseña al usuario. */
  readonly label: string;
  /** Trae lo cambiado en otro sitio (GitHub), sin esperar más de lo indicado. */
  refresh?(timeoutMs?: number): Promise<void>;
  /** El proyecto abierto en el editor: sus ficheros no se cambian por debajo mientras está abierto. */
  setActive?(dir: string | null): void;
  listDirs(path: string): Promise<string[]>;
  listFiles(path: string): Promise<string[]>;
  readText(path: string): Promise<string | null>;
  readBlob(path: string): Promise<Blob | null>;
  write(path: string, data: string | Blob): Promise<void>;
  remove(path: string): Promise<void>;
  removeDir(path: string): Promise<void>;
}

const split = (path: string): string[] => path.split('/').filter(Boolean);

// ---------------------------------------------------------------------------
// Carpeta del disco

export class DirFileStore implements FileStore {
  readonly kind = 'carpeta';
  constructor(private readonly root: FileSystemDirectoryHandle) {}

  get label(): string {
    return this.root.name;
  }

  private async dir(segments: string[], create: boolean): Promise<FileSystemDirectoryHandle | null> {
    let d = this.root;
    try {
      for (const s of segments) d = await d.getDirectoryHandle(s, { create });
      return d;
    } catch (e) {
      if (!create && (e as DOMException).name === 'NotFoundError') return null;
      if (!create && (e as DOMException).name === 'TypeMismatchError') return null;
      throw e;
    }
  }

  private async entries(path: string): Promise<{ name: string; kind: string }[]> {
    const d = await this.dir(split(path), false);
    if (!d) return [];
    const out: { name: string; kind: string }[] = [];
    for await (const h of d.values()) out.push({ name: h.name, kind: h.kind });
    return out;
  }

  async listDirs(path: string): Promise<string[]> {
    return (await this.entries(path)).filter((e) => e.kind === 'directory').map((e) => e.name);
  }

  async listFiles(path: string): Promise<string[]> {
    return (await this.entries(path)).filter((e) => e.kind === 'file').map((e) => e.name);
  }

  private async file(path: string): Promise<File | null> {
    const segs = split(path);
    const name = segs.pop();
    if (!name) return null;
    const d = await this.dir(segs, false);
    if (!d) return null;
    try {
      return await (await d.getFileHandle(name)).getFile();
    } catch (e) {
      const n = (e as DOMException).name;
      if (n === 'NotFoundError' || n === 'TypeMismatchError') return null;
      throw e;
    }
  }

  async readText(path: string): Promise<string | null> {
    const f = await this.file(path);
    return f ? f.text() : null;
  }

  async readBlob(path: string): Promise<Blob | null> {
    return this.file(path);
  }

  async write(path: string, data: string | Blob): Promise<void> {
    const segs = split(path);
    const name = segs.pop()!;
    const d = (await this.dir(segs, true))!;
    const fh = await d.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(data);
    await w.close();
  }

  async remove(path: string): Promise<void> {
    const segs = split(path);
    const name = segs.pop()!;
    const d = await this.dir(segs, false);
    if (!d) return;
    try {
      await d.removeEntry(name);
    } catch (e) {
      if ((e as DOMException).name !== 'NotFoundError') throw e;
    }
  }

  async removeDir(path: string): Promise<void> {
    const segs = split(path);
    const name = segs.pop()!;
    const d = await this.dir(segs, false);
    if (!d) return;
    try {
      await d.removeEntry(name, { recursive: true });
    } catch (e) {
      if ((e as DOMException).name !== 'NotFoundError') throw e;
    }
  }
}

// ---------------------------------------------------------------------------
// Navegador (IndexedDB): cada fichero es una entrada con su ruta completa como clave.

export class IdbFileStore implements FileStore {
  readonly kind = 'navegador';
  readonly label = 'este navegador';

  private async children(path: string): Promise<{ dirs: Set<string>; files: Set<string> }> {
    const prefix = split(path).map((s) => s + '/').join('');
    const keys = await idbKeys('files', prefix ? prefixRange(prefix) : undefined);
    const dirs = new Set<string>();
    const files = new Set<string>();
    for (const k of keys) {
      const rest = k.slice(prefix.length);
      const i = rest.indexOf('/');
      if (i === -1) files.add(rest);
      else dirs.add(rest.slice(0, i));
    }
    return { dirs, files };
  }

  async listDirs(path: string): Promise<string[]> {
    return [...(await this.children(path)).dirs];
  }

  async listFiles(path: string): Promise<string[]> {
    return [...(await this.children(path)).files];
  }

  async readText(path: string): Promise<string | null> {
    const v = await idbGet<string | Blob>('files', split(path).join('/'));
    if (v === undefined) return null;
    return typeof v === 'string' ? v : v.text();
  }

  async readBlob(path: string): Promise<Blob | null> {
    const v = await idbGet<string | Blob>('files', split(path).join('/'));
    if (v === undefined) return null;
    return typeof v === 'string' ? new Blob([v]) : v;
  }

  async write(path: string, data: string | Blob): Promise<void> {
    await idbSet('files', split(path).join('/'), data);
  }

  async remove(path: string): Promise<void> {
    await idbDelete('files', split(path).join('/'));
  }

  async removeDir(path: string): Promise<void> {
    const prefix = split(path).join('/') + '/';
    await idbDelete('files', prefixRange(prefix));
  }
}

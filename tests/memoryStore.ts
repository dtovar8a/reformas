// Sistema de ficheros en memoria, para probar el guardado sin disco ni IndexedDB.

import type { FileStore } from '../src/storage/fileStore';

export class MemoryStore implements FileStore {
  readonly kind = 'navegador';
  readonly label = 'memoria';
  files = new Map<string, string | Blob>();
  private children(path: string): string[] {
    const pre = path ? `${path}/` : '';
    return [...this.files.keys()].filter((k) => k.startsWith(pre)).map((k) => k.slice(pre.length));
  }
  async listDirs(path: string) {
    return [...new Set(this.children(path).filter((r) => r.includes('/')).map((r) => r.split('/')[0]))];
  }
  async listFiles(path: string) {
    return this.children(path).filter((r) => !r.includes('/'));
  }
  async readText(path: string) {
    const v = this.files.get(path);
    return v === undefined ? null : typeof v === 'string' ? v : await v.text();
  }
  async readBlob(path: string) {
    const v = this.files.get(path);
    return v === undefined ? null : typeof v === 'string' ? new Blob([v]) : v;
  }
  async write(path: string, data: string | Blob) {
    this.files.set(path, data);
  }
  async remove(path: string) {
    this.files.delete(path);
  }
  async removeDir(path: string) {
    for (const k of [...this.files.keys()]) if (k.startsWith(`${path}/`)) this.files.delete(k);
  }
}

// Proyectos sobre un FileStore. Cada proyecto es una carpeta:
//
//   <nombre del proyecto>/
//     proyecto.json        datos del proyecto y del plano de fondo
//     borrador.json        el plano en el que se está trabajando (se guarda solo)
//     plano.png|jpg|...    el plano importado
//     presupuesto.json     correcciones de medición, partidas a mano e IVA del presupuesto
//     versiones/v001.json  versiones guardadas por el usuario
//
// Y en la raíz, comunes a todos los proyectos: mis-muebles.json y mis-precios.json.

import { sanitizeBudget, sanitizePrices, type Budget, type Prices } from '../model/budget';
import { newId } from '../model/ids';
import { sanitizeMyFurniture, type MyFurniture } from '../model/furniture';
import { emptyPlan, sanitizePlan } from '../model/plan';
import type { Draft, Plan, ProjectMeta, Version } from '../model/types';
import { FORMAT } from '../model/types';
import type { FileStore } from './fileStore';

export interface ProjectSummary {
  dir: string;
  meta: ProjectMeta;
  versions: number;
}

export interface ProjectBundle {
  dir: string;
  meta: ProjectMeta;
  draft: Draft;
  versions: Version[];
}

export interface ProjectInput {
  name: string;
  address: string;
  notes: string;
}

/** JSON con las claves ordenadas y los números redondeados a centésimas de cm. */
export function stableJson(value: unknown, indent?: number): string {
  const norm = (v: unknown): unknown => {
    if (typeof v === 'number') return Math.round(v * 100) / 100;
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v).sort()) {
        const x = (v as Record<string, unknown>)[k];
        if (x !== undefined) out[k] = norm(x);
      }
      return out;
    }
    return v;
  };
  return JSON.stringify(norm(value), null, indent);
}

export const planJson = (plan: Plan): string => stableJson(plan);

/** Nombre de carpeta válido en Windows, macOS y Linux. */
export function folderName(name: string): string {
  const clean = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 80);
  return clean || 'Proyecto';
}

const PROJECT = 'proyecto.json';
const DRAFT = 'borrador.json';
const VERSIONS = 'versiones';
const MY_FURNITURE = 'mis-muebles.json';
const MY_PRICES = 'mis-precios.json';
const BUDGET = 'presupuesto.json';
const versionFile = (n: number) => `v${String(n).padStart(3, '0')}.json`;

function parse<T>(text: string | null): T | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function sanitizeMeta(raw: Partial<ProjectMeta>, dir: string): ProjectMeta {
  const now = new Date().toISOString();
  return {
    format: raw.format ?? FORMAT,
    id: raw.id ?? newId('p'),
    name: raw.name ?? dir,
    address: raw.address ?? '',
    notes: raw.notes ?? '',
    created: raw.created ?? now,
    modified: raw.modified ?? now,
    background: raw.background ?? null,
    ...(typeof raw.viewRotation === 'number' && Number.isFinite(raw.viewRotation) && raw.viewRotation % 360 !== 0
      ? { viewRotation: ((raw.viewRotation % 360) + 360) % 360 }
      : {}),
    ...(typeof raw.refVersion === 'string' && raw.refVersion ? { refVersion: raw.refVersion } : {}),
  };
}

export class Repository {
  constructor(readonly fs: FileStore) {}

  async list(): Promise<ProjectSummary[]> {
    const dirs = await this.fs.listDirs('');
    const out: ProjectSummary[] = [];
    for (const dir of dirs) {
      const raw = parse<Partial<ProjectMeta>>(await this.fs.readText(`${dir}/${PROJECT}`));
      if (!raw) continue;
      const files = await this.fs.listFiles(`${dir}/${VERSIONS}`);
      out.push({ dir, meta: sanitizeMeta(raw, dir), versions: files.filter((f) => /^v\d+\.json$/.test(f)).length });
    }
    return out.sort((p, q) => q.meta.modified.localeCompare(p.meta.modified));
  }

  async create(input: ProjectInput): Promise<ProjectSummary> {
    const taken = new Set((await this.fs.listDirs('')).map((d) => d.toLowerCase()));
    const base = folderName(input.name);
    let dir = base;
    for (let i = 2; taken.has(dir.toLowerCase()); i++) dir = `${base} (${i})`;
    const now = new Date().toISOString();
    const meta: ProjectMeta = {
      format: FORMAT,
      id: newId('p'),
      name: input.name.trim(),
      address: input.address.trim(),
      notes: input.notes.trim(),
      created: now,
      modified: now,
      background: null,
    };
    await this.saveMeta(dir, meta);
    await this.saveDraft(dir, { format: FORMAT, plan: emptyPlan(), baseVersion: null, modified: now });
    return { dir, meta, versions: 0 };
  }

  async load(dir: string): Promise<ProjectBundle> {
    const raw = parse<Partial<ProjectMeta>>(await this.fs.readText(`${dir}/${PROJECT}`));
    if (!raw) throw new Error(`No se encuentra el proyecto «${dir}».`);
    const meta = sanitizeMeta(raw, dir);
    const d = parse<Partial<Draft>>(await this.fs.readText(`${dir}/${DRAFT}`));
    const versions = await this.listVersions(dir);
    const draft: Draft = {
      format: FORMAT,
      plan: sanitizePlan(d?.plan),
      baseVersion: d?.baseVersion && versions.some((v) => v.id === d.baseVersion) ? d.baseVersion : null,
      modified: d?.modified ?? meta.modified,
    };
    return { dir, meta, draft, versions };
  }

  async saveMeta(dir: string, meta: ProjectMeta): Promise<void> {
    await this.fs.write(`${dir}/${PROJECT}`, stableJson(meta, 2));
  }

  async saveDraft(dir: string, draft: Draft): Promise<void> {
    await this.fs.write(`${dir}/${DRAFT}`, stableJson(draft, 1));
  }

  async listVersions(dir: string): Promise<Version[]> {
    const files = (await this.fs.listFiles(`${dir}/${VERSIONS}`)).filter((f) => /^v\d+\.json$/.test(f));
    const out: Version[] = [];
    for (const f of files) {
      const v = parse<Version>(await this.fs.readText(`${dir}/${VERSIONS}/${f}`));
      if (v && typeof v.id === 'string') out.push({ ...v, plan: sanitizePlan(v.plan) });
    }
    return out.sort((p, q) => p.number - q.number);
  }

  /** Guarda una versión nueva o vuelve a escribir una que ya existe (van por su número). */
  async saveVersion(dir: string, version: Version): Promise<void> {
    await this.fs.write(`${dir}/${VERSIONS}/${versionFile(version.number)}`, stableJson(version, 1));
  }

  async removeVersion(dir: string, number: number): Promise<void> {
    await this.fs.remove(`${dir}/${VERSIONS}/${versionFile(number)}`);
  }

  async writeFile(dir: string, name: string, data: Blob): Promise<void> {
    await this.fs.write(`${dir}/${name}`, data);
  }

  async readFile(dir: string, name: string): Promise<Blob | null> {
    return this.fs.readBlob(`${dir}/${name}`);
  }

  async removeFile(dir: string, name: string): Promise<void> {
    await this.fs.remove(`${dir}/${name}`);
  }

  async remove(dir: string): Promise<void> {
    await this.fs.removeDir(dir);
  }

  /** Muebles guardados por el usuario: un fichero en la raíz, común a todos los proyectos. */
  async loadMyFurniture(): Promise<MyFurniture[]> {
    return sanitizeMyFurniture(parse<unknown>(await this.fs.readText(MY_FURNITURE)));
  }

  async saveMyFurniture(list: MyFurniture[]): Promise<void> {
    await this.fs.write(MY_FURNITURE, stableJson(list, 2));
  }

  /** Precios del presupuesto: un fichero en la raíz, común a todos los proyectos. */
  async loadPrices(): Promise<Prices> {
    return sanitizePrices(parse<unknown>(await this.fs.readText(MY_PRICES)));
  }

  async savePrices(prices: Prices): Promise<void> {
    await this.fs.write(MY_PRICES, stableJson(prices, 2));
  }

  /** Presupuesto del proyecto: correcciones de medición, partidas a mano e IVA. */
  async loadBudget(dir: string): Promise<Budget> {
    return sanitizeBudget(parse<unknown>(await this.fs.readText(`${dir}/${BUDGET}`)));
  }

  async saveBudget(dir: string, budget: Budget): Promise<void> {
    await this.fs.write(`${dir}/${BUDGET}`, stableJson(budget, 2));
  }
}

// Acceso a un repositorio privado de GitHub con la API de datos de Git (blobs, árboles, commits y
// referencias), para guardar en él los proyectos. Sin servidor: el navegador llama a api.github.com con
// un código de acceso (token fino) que el usuario pega en la aplicación y que se guarda solo en ese
// navegador. Con la API de datos, varios ficheros van en un solo commit.

export interface GitHubConnection {
  owner: string;
  repo: string;
  branch: string;
  token: string;
  /** Nombre de este dispositivo, para los mensajes de los commits. */
  device: string;
}

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export type GitHubErrorKind = 'offline' | 'auth' | 'forbidden' | 'notfound' | 'ratelimit' | 'other';

export class GitHubError extends Error {
  readonly kind: GitHubErrorKind;
  readonly status: number;
  /** Segundos que pide GitHub esperar antes de volver a intentarlo. */
  readonly retryAfter: number | null;
  constructor(message: string, kind: GitHubErrorKind, status = 0, retryAfter: number | null = null) {
    super(message);
    this.kind = kind;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/** La cabeza de la rama: el commit y su árbol. */
export interface Head {
  commit: string;
  tree: string;
}

/** Ruta → sha del blob, de todos los ficheros del árbol. */
export type TreeFiles = Record<string, string>;

/** Un cambio del árbol: contenido nuevo (texto o blob ya subido) o borrado. */
export type TreeChange = { path: string; content: string } | { path: string; sha: string } | { path: string; delete: true };

const API = 'https://api.github.com';
const TIMEOUT = 20000;

const enc = new TextEncoder();

/** Sha de Git de un blob: SHA-1 de «blob <tamaño>\0» seguido del contenido. */
export async function blobSha(data: Uint8Array): Promise<string> {
  const head = enc.encode(`blob ${data.length}\0`);
  const all = new Uint8Array(head.length + data.length);
  all.set(head);
  all.set(data, head.length);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', all));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function toBase64(data: Uint8Array): string {
  let s = '';
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64.replace(/\s/g, ''));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const encPath = (p: string) => p.split('/').map(encodeURIComponent).join('/');

export class GitHubApi {
  private readonly conn: GitHubConnection;
  private readonly fetchFn: FetchFn;
  constructor(conn: GitHubConnection, fetchFn?: FetchFn) {
    this.conn = conn;
    this.fetchFn = fetchFn ?? ((input, init) => fetch(input, init));
  }

  private get base(): string {
    return `${API}/repos/${encodeURIComponent(this.conn.owner)}/${encodeURIComponent(this.conn.repo)}`;
  }

  private get name(): string {
    return `${this.conn.owner}/${this.conn.repo}`;
  }

  /** Llamada a la API. Devuelve la respuesta (también 404, 409 y 422, que cada método interpreta). */
  private async call(method: string, path: string, body?: unknown, accept = 'application/vnd.github+json'): Promise<Response> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
    let res: Response;
    try {
      res = await this.fetchFn(`${this.base}${path}`, {
        method,
        headers: {
          Accept: accept,
          Authorization: `Bearer ${this.conn.token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        // La cabeza de la rama cambia: nada de respuestas guardadas por el navegador.
        cache: 'no-store',
        signal: ctrl.signal,
      });
    } catch {
      throw new GitHubError('Sin conexión con GitHub.', 'offline');
    } finally {
      clearTimeout(timer);
    }
    if (res.ok || res.status === 404 || res.status === 409 || res.status === 422) return res;
    throw await this.failure(res);
  }

  private async failure(res: Response): Promise<GitHubError> {
    const text = await res.text().catch(() => '');
    let msg = '';
    try {
      msg = String((JSON.parse(text) as { message?: unknown }).message ?? '');
    } catch {
      msg = text.slice(0, 160);
    }
    const retry = Number(res.headers.get('retry-after'));
    const reset = Number(res.headers.get('x-ratelimit-reset'));
    const limited = res.status === 429 || (res.status === 403 && (res.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(msg)));
    if (limited) {
      const wait = retry > 0 ? retry : reset > 0 ? Math.max(1, Math.round(reset - Date.now() / 1000)) : 60;
      return new GitHubError(`GitHub pide esperar un poco (demasiadas peticiones). Se vuelve a intentar en ${Math.ceil(wait / 60)} min.`, 'ratelimit', res.status, wait);
    }
    if (res.status === 401) return new GitHubError('El código de acceso no es válido o ha caducado. Crea otro en GitHub y vuelve a conectar.', 'auth', 401);
    if (res.status === 403)
      return new GitHubError(`El código de acceso no tiene permiso para guardar en «${this.name}». En GitHub, dale «Contents: Read and write» sobre ese repositorio.`, 'forbidden', 403);
    if (res.status >= 500) return new GitHubError(`GitHub no responde bien ahora mismo (${res.status}). Se vuelve a intentar más tarde.`, 'offline', res.status);
    return new GitHubError(`GitHub ha respondido ${res.status}${msg ? `: ${msg}` : ''}.`, 'other', res.status);
  }

  private notFound(): GitHubError {
    return new GitHubError(`No se encuentra el repositorio «${this.name}», o el código de acceso no tiene acceso a él.`, 'notfound', 404);
  }

  /** Datos del repositorio: si existe, si es privado y su rama principal. */
  async repoInfo(): Promise<{ private: boolean; defaultBranch: string }> {
    const res = await this.call('GET', '');
    if (res.status === 404) throw this.notFound();
    if (!res.ok) throw await this.failure(res);
    const j = (await res.json()) as { private?: boolean; default_branch?: string };
    return { private: j.private !== false, defaultBranch: j.default_branch ?? 'main' };
  }

  /** Cabeza de la rama, o null si el repositorio está vacío (sin ningún commit todavía). */
  async head(): Promise<Head | null> {
    const res = await this.call('GET', `/git/ref/heads/${encPath(this.conn.branch)}`);
    if (res.status === 409) return null;
    if (res.status === 404) {
      // ¿No está el repositorio, o no está la rama?
      await this.repoInfo();
      throw new GitHubError(`El repositorio «${this.name}» no tiene la rama «${this.conn.branch}».`, 'notfound', 404);
    }
    if (!res.ok) throw await this.failure(res);
    const commit = ((await res.json()) as { object: { sha: string } }).object.sha;
    const c = await this.call('GET', `/git/commits/${commit}`);
    if (!c.ok) throw await this.failure(c);
    return { commit, tree: ((await c.json()) as { tree: { sha: string } }).tree.sha };
  }

  /** Primer commit de un repositorio vacío (la API de datos de Git no funciona hasta que hay uno). */
  async init(): Promise<void> {
    const text = '# Datos de Reformas\n\nProyectos guardados por la aplicación Reformas. Una carpeta por proyecto.\n';
    const res = await this.call('PUT', '/contents/README.md', {
      message: `Reformas (${this.conn.device}): repositorio de datos`,
      content: toBase64(enc.encode(text)),
      branch: this.conn.branch,
    });
    if (!res.ok && res.status !== 422) throw await this.failure(res);
  }

  /** Todos los ficheros de un árbol (con sus subcarpetas). */
  async tree(sha: string): Promise<TreeFiles> {
    const res = await this.call('GET', `/git/trees/${sha}?recursive=1`);
    if (!res.ok) throw await this.failure(res);
    const j = (await res.json()) as { tree: { path: string; type: string; sha: string }[]; truncated?: boolean };
    if (j.truncated) throw new GitHubError('El repositorio tiene demasiados ficheros para leerlo de una vez.', 'other');
    const out: TreeFiles = {};
    for (const e of j.tree) if (e.type === 'blob') out[e.path] = e.sha;
    return out;
  }

  async blob(sha: string): Promise<Uint8Array> {
    const res = await this.call('GET', `/git/blobs/${sha}`);
    if (!res.ok) throw await this.failure(res);
    const j = (await res.json()) as { content: string; encoding: string };
    return j.encoding === 'base64' ? fromBase64(j.content) : enc.encode(j.content);
  }

  async createBlob(data: Uint8Array): Promise<string> {
    const res = await this.call('POST', '/git/blobs', { content: toBase64(data), encoding: 'base64' });
    if (!res.ok) throw await this.failure(res);
    return ((await res.json()) as { sha: string }).sha;
  }

  async createTree(base: string, changes: TreeChange[]): Promise<string> {
    const tree = changes.map((c) =>
      'delete' in c
        ? { path: c.path, mode: '100644', type: 'blob', sha: null }
        : 'content' in c
          ? { path: c.path, mode: '100644', type: 'blob', content: c.content }
          : { path: c.path, mode: '100644', type: 'blob', sha: c.sha },
    );
    const res = await this.call('POST', '/git/trees', { base_tree: base, tree });
    if (!res.ok) throw await this.failure(res);
    return ((await res.json()) as { sha: string }).sha;
  }

  async createCommit(message: string, tree: string, parent: string): Promise<string> {
    const res = await this.call('POST', '/git/commits', { message, tree, parents: [parent] });
    if (!res.ok) throw await this.failure(res);
    return ((await res.json()) as { sha: string }).sha;
  }

  /** Mueve la rama al commit. Devuelve false si la rama ha avanzado entretanto (no es un avance directo). */
  async updateRef(commit: string): Promise<boolean> {
    const res = await this.call('PATCH', `/git/refs/heads/${encPath(this.conn.branch)}`, { sha: commit, force: false });
    if (res.status === 422 || res.status === 409) return false;
    if (!res.ok) throw await this.failure(res);
    return true;
  }
}

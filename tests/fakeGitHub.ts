// GitHub simulado: lo justo de la API (repositorio, contents para el primer commit y la API de datos de
// Git: refs, commits, árboles y blobs) para probar la sincronización sin red ni código de acceso. Lo usan
// las pruebas unitarias y las de extremo a extremo (e2e/smoke.mjs lo importa tal cual con Node: sin
// imports y solo con TypeScript que se puede quitar sin más).

export interface FakeResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

interface Commit {
  tree: string;
  parents: string[];
  message: string;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

async function sha1(data: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-1', data as BufferSource));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function gitBlobSha(data: Uint8Array): Promise<string> {
  const head = enc.encode(`blob ${data.length}\0`);
  const all = new Uint8Array(head.length + data.length);
  all.set(head);
  all.set(data, head.length);
  return sha1(all);
}

function b64(data: Uint8Array): string {
  let s = '';
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(s);
}

function unb64(s: string): Uint8Array {
  const bin = atob(s.replace(/\s/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export class FakeGitHub {
  owner: string;
  repo: string;
  branch: string;
  token: string;
  isPrivate = true;
  /** Sin red: las llamadas fallan como sin conexión. */
  offline = false;
  /** Responde con este estado a la próxima llamada (401, 403, 500…). */
  failNext: number | null = null;
  /** Mueve la rama pero no llega la respuesta (se corta la conexión justo después de subir). */
  loseRefResponse = false;
  /** Se llama justo antes de mover la rama (para simular otro dispositivo que sube a la vez). */
  beforeUpdateRef: (() => Promise<void>) | null = null;
  blobs = new Map<string, Uint8Array>();
  /** Árboles guardados planos: ruta → sha del blob. */
  trees = new Map<string, Record<string, string>>();
  commits = new Map<string, Commit>();
  refs = new Map<string, string>();
  /** Llamadas recibidas: «MÉTODO /ruta». */
  log: string[] = [];
  private seq = 0;

  constructor(opts: { owner?: string; repo?: string; branch?: string; token?: string } = {}) {
    this.owner = opts.owner ?? 'usuaria';
    this.repo = opts.repo ?? 'reformas-datos';
    this.branch = opts.branch ?? 'main';
    this.token = opts.token ?? 'github_pat_prueba';
  }

  // -------------------------------------------------------------------------
  // Para las pruebas

  /** Ficheros de la cabeza de la rama: ruta → texto. */
  files(): Record<string, string> {
    const head = this.refs.get(this.branch);
    if (!head) return {};
    const tree = this.trees.get(this.commits.get(head)!.tree)!;
    const out: Record<string, string> = {};
    for (const [p, s] of Object.entries(tree)) out[p] = dec.decode(this.blobs.get(s)!);
    return out;
  }

  bytes(path: string): Uint8Array | undefined {
    const head = this.refs.get(this.branch);
    if (!head) return undefined;
    const s = this.trees.get(this.commits.get(head)!.tree)![path];
    return s ? this.blobs.get(s) : undefined;
  }

  /** Mensajes de los commits de la rama, del primero al último. */
  history(): string[] {
    const out: string[] = [];
    let c = this.refs.get(this.branch);
    while (c) {
      const commit = this.commits.get(c)!;
      out.unshift(commit.message);
      c = commit.parents[0];
    }
    return out;
  }

  /** Commit hecho «desde otro dispositivo»: texto nuevo, o null para borrar. */
  async commitFiles(changes: Record<string, string | null>, message = 'Otro dispositivo'): Promise<void> {
    const head = this.refs.get(this.branch);
    const base = head ? { ...this.trees.get(this.commits.get(head)!.tree)! } : {};
    for (const [p, text] of Object.entries(changes)) {
      if (text === null) delete base[p];
      else base[p] = await this.putBlob(enc.encode(text));
    }
    const tree = await this.putTree(base);
    const commit = await this.putCommit({ tree, parents: head ? [head] : [], message });
    this.refs.set(this.branch, commit);
  }

  // -------------------------------------------------------------------------
  // Objetos

  private async putBlob(data: Uint8Array): Promise<string> {
    const s = await gitBlobSha(data);
    this.blobs.set(s, data);
    return s;
  }

  private async putTree(files: Record<string, string>): Promise<string> {
    const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)));
    const s = await sha1(enc.encode(`tree ${JSON.stringify(sorted)}`));
    this.trees.set(s, sorted);
    return s;
  }

  private async putCommit(c: Commit): Promise<string> {
    const s = await sha1(enc.encode(`commit ${JSON.stringify(c)} ${++this.seq}`));
    this.commits.set(s, c);
    return s;
  }

  // -------------------------------------------------------------------------
  // API

  /** fetch simulado, para pasarlo al almacén en las pruebas unitarias. */
  fetch = async (input: string, init: RequestInit = {}): Promise<Response> => {
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries((init.headers ?? {}) as Record<string, string>)) headers[k.toLowerCase()] = v;
    if (this.offline) throw new TypeError('Failed to fetch');
    const r = await this.handle(init.method ?? 'GET', input, headers, typeof init.body === 'string' ? init.body : null);
    if (this.loseRefResponse && init.method === 'PATCH' && r.status === 200) {
      this.loseRefResponse = false;
      throw new TypeError('Failed to fetch');
    }
    return new Response(r.status === 204 ? null : r.body, { status: r.status, headers: r.headers });
  };

  async handle(method: string, url: string, headers: Record<string, string>, body: string | null): Promise<FakeResponse> {
    const u = new URL(url);
    const prefix = `/repos/${this.owner}/${this.repo}`;
    const path = decodeURIComponent(u.pathname);
    this.log.push(`${method} ${path.startsWith(prefix) ? path.slice(prefix.length) || '/' : path}`);
    const json = (status: number, value: unknown, extra: Record<string, string> = {}): FakeResponse => ({
      status,
      headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', ...extra },
      body: JSON.stringify(value),
    });
    if (method === 'OPTIONS') {
      const allow = 'authorization, content-type, accept, x-github-api-version';
      return { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': allow, 'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE' }, body: '' };
    }
    if (this.failNext) {
      const status = this.failNext;
      this.failNext = null;
      return json(status, { message: status === 401 ? 'Bad credentials' : status === 403 ? 'Resource not accessible by personal access token' : 'Server Error' });
    }
    if (headers['authorization'] !== `Bearer ${this.token}`) return json(401, { message: 'Bad credentials' });
    if (!path.startsWith(prefix + '/') && path !== prefix) return json(404, { message: 'Not Found' });
    const rest = path.slice(prefix.length);
    const data = body ? (JSON.parse(body) as Record<string, unknown>) : {};
    const empty = this.refs.size === 0;

    if (method === 'GET' && rest === '') return json(200, { name: this.repo, private: this.isPrivate, default_branch: this.branch });

    if (method === 'PUT' && rest.startsWith('/contents/')) {
      const file = rest.slice('/contents/'.length);
      const branch = (data.branch as string) ?? this.branch;
      const parent = this.refs.get(branch);
      const base = parent ? { ...this.trees.get(this.commits.get(parent)!.tree)! } : {};
      if (base[file] && !data.sha) return json(422, { message: '"sha" wasn\'t supplied.' });
      base[file] = await this.putBlob(unb64(data.content as string));
      const tree = await this.putTree(base);
      const commit = await this.putCommit({ tree, parents: parent ? [parent] : [], message: data.message as string });
      this.refs.set(branch, commit);
      return json(201, { content: { path: file, sha: base[file] }, commit: { sha: commit } });
    }

    if (rest.startsWith('/git/') && empty) return json(409, { message: 'Git Repository is empty.' });

    let m: RegExpExecArray | null;
    if (method === 'GET' && (m = /^\/git\/ref\/heads\/(.+)$/.exec(rest))) {
      const c = this.refs.get(m[1]);
      return c ? json(200, { ref: `refs/heads/${m[1]}`, object: { sha: c, type: 'commit' } }) : json(404, { message: 'Not Found' });
    }
    if (method === 'GET' && (m = /^\/git\/commits\/(\w+)$/.exec(rest))) {
      const c = this.commits.get(m[1]);
      return c ? json(200, { sha: m[1], tree: { sha: c.tree }, parents: c.parents.map((sha) => ({ sha })), message: c.message }) : json(404, { message: 'Not Found' });
    }
    if (method === 'GET' && (m = /^\/git\/trees\/(\w+)$/.exec(rest))) {
      const t = this.trees.get(m[1]);
      if (!t) return json(404, { message: 'Not Found' });
      const dirs = new Set<string>();
      for (const p of Object.keys(t)) {
        const segs = p.split('/');
        for (let i = 1; i < segs.length; i++) dirs.add(segs.slice(0, i).join('/'));
      }
      const tree = [
        ...[...dirs].map((p) => ({ path: p, mode: '040000', type: 'tree', sha: 'd'.repeat(40) })),
        ...Object.entries(t).map(([p, s]) => ({ path: p, mode: '100644', type: 'blob', sha: s, size: this.blobs.get(s)!.length })),
      ];
      return json(200, { sha: m[1], tree, truncated: false });
    }
    if (method === 'GET' && (m = /^\/git\/blobs\/(\w+)$/.exec(rest))) {
      const b = this.blobs.get(m[1]);
      return b ? json(200, { sha: m[1], size: b.length, encoding: 'base64', content: b64(b) }) : json(404, { message: 'Not Found' });
    }
    if (method === 'POST' && rest === '/git/blobs') {
      const bytes = data.encoding === 'base64' ? unb64(data.content as string) : enc.encode(data.content as string);
      return json(201, { sha: await this.putBlob(bytes) });
    }
    if (method === 'POST' && rest === '/git/trees') {
      const baseTree = this.trees.get(data.base_tree as string);
      if (!baseTree) return json(422, { message: 'Invalid tree info' });
      const files = { ...baseTree };
      for (const e of data.tree as { path: string; sha?: string | null; content?: string }[]) {
        if (e.sha === null) {
          if (!(e.path in files)) return json(422, { message: `tree.sha: ${e.path} does not exist` });
          delete files[e.path];
        } else if (typeof e.content === 'string') files[e.path] = await this.putBlob(enc.encode(e.content));
        else if (e.sha && this.blobs.has(e.sha)) files[e.path] = e.sha;
        else return json(422, { message: 'Invalid tree info' });
      }
      return json(201, { sha: await this.putTree(files) });
    }
    if (method === 'POST' && rest === '/git/commits') {
      const parents = data.parents as string[];
      if (!this.trees.has(data.tree as string) || parents.some((p) => !this.commits.has(p))) return json(422, { message: 'Invalid commit' });
      return json(201, { sha: await this.putCommit({ tree: data.tree as string, parents, message: data.message as string }) });
    }
    if (method === 'PATCH' && (m = /^\/git\/refs\/heads\/(.+)$/.exec(rest))) {
      if (this.beforeUpdateRef) {
        const hook = this.beforeUpdateRef;
        this.beforeUpdateRef = null;
        await hook();
      }
      const c = this.commits.get(data.sha as string);
      const now = this.refs.get(m[1]);
      if (!c) return json(422, { message: 'Object does not exist' });
      if (!data.force && now && c.parents[0] !== now) return json(422, { message: 'Update is not a fast forward' });
      this.refs.set(m[1], data.sha as string);
      return json(200, { ref: `refs/heads/${m[1]}`, object: { sha: data.sha, type: 'commit' } });
    }
    return json(404, { message: `No simulado: ${method} ${rest}` });
  }
}

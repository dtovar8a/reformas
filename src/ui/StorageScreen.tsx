// Elegir dónde se guardan los proyectos: una carpeta del disco, el navegador o un repositorio privado
// de GitHub (los mismos proyectos en el ordenador y en el móvil).

import { useEffect, useState, type ChangeEvent } from 'react';
import type { FileStore } from '../storage/fileStore';
import type { GitHubConnection } from '../storage/github';
import { Repository } from '../storage/repository';
import { chooseBrowser, chooseFolder, connectGitHub, folderSupported, forgetGitHub, grantFolder, guessDevice, savedConnection } from '../storage/settings';
import { copyProjects, importSummary } from '../storage/transfer';
import { Confirm } from './Dialog';
import { ThemeToggle } from './theme';

interface Props {
  /** Carpeta recordada a la que hay que volver a dar permiso. */
  pending: FileSystemDirectoryHandle | null;
  /** Dónde se guarda ahora (al cambiar): sus proyectos se pueden copiar a GitHub. */
  current?: FileStore | null;
  /** Abrir directamente la conexión con GitHub (para revisarla). */
  startGithub?: boolean;
  onReady: (store: FileStore) => void;
  onCancel?: () => void;
}

const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';
const NEW_REPO_URL = 'https://github.com/new?name=reformas-datos&visibility=private';

export function StorageScreen({ pending, current, startGithub, onReady, onCancel }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [github, setGithub] = useState(!!startGithub);
  const run = async (fn: () => Promise<FileStore | null>) => {
    setError(null);
    try {
      const store = await fn();
      if (store) onReady(store);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const canFolder = folderSupported();

  return (
    <div className="welcome">
      <div className="welcome-top">
        <ThemeToggle />
      </div>
      <div className="welcome-card">
        <p className="eyebrow">Diseño de viviendas</p>
        <h1>Reformas</h1>
        {github ? (
          <GitHubForm current={current ?? null} onReady={onReady} onBack={() => (startGithub && onCancel ? onCancel() : setGithub(false))} />
        ) : pending ? (
          <>
            <p className="lead">
              Tus proyectos están en la carpeta <strong>«{pending.name}»</strong>. El navegador pide permiso para usarla cada vez que abres la aplicación (salvo que
              elijas «Permitir siempre»).
            </p>
            <div className="btn-col">
              <button type="button" className="btn btn-primary btn-big" onClick={() => void run(() => grantFolder(pending))}>
                Abrir la carpeta «{pending.name}»
              </button>
              <button type="button" className="btn" onClick={() => void run(chooseFolder)}>
                Elegir otra carpeta
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="lead">¿Dónde quieres guardar tus proyectos?</p>
            <div className="choice-grid">
              <button type="button" className="choice" disabled={!canFolder} onClick={() => void run(chooseFolder)}>
                <span className="choice-title">En una carpeta de tu disco</span>
                <span className="choice-text">
                  Cada proyecto es una carpeta con su plano y sus versiones. Si eliges una carpeta de OneDrive, tienes copia de seguridad y los proyectos en
                  cualquier ordenador.
                </span>
                {!canFolder && <span className="choice-text warn">Este navegador no lo permite. Usa Chrome o Edge en un ordenador.</span>}
              </button>
              <button type="button" className="choice" onClick={() => void run(chooseBrowser)}>
                <span className="choice-title">En este navegador</span>
                <span className="choice-text">Funciona en cualquier navegador, pero los proyectos solo están aquí y se pierden si borras los datos de navegación.</span>
              </button>
              <button type="button" className="choice choice-github" onClick={() => setGithub(true)}>
                <span className="choice-title">En GitHub</span>
                <span className="choice-text">
                  Los mismos proyectos en el ordenador, la tableta y el móvil, en un repositorio privado tuyo y con su historial. Hace falta un código de acceso de
                  GitHub.
                </span>
              </button>
            </div>
          </>
        )}
        {error && <p className="error">{error}</p>}
        {onCancel && !github && (
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Volver
          </button>
        )}
      </div>
    </div>
  );
}

const whereOf = (fs: FileStore) => (fs.kind === 'carpeta' ? `la carpeta «${fs.label}»` : 'este navegador');

function GitHubForm({ current, onReady, onBack }: { current: FileStore | null; onReady: (store: FileStore) => void; onBack: () => void }) {
  const [form, setForm] = useState<GitHubConnection>({ owner: '', repo: 'reformas-datos', branch: 'main', token: '', device: guessDevice() });
  const [saved, setSaved] = useState(false);
  /** Hasta leer la conexión guardada no se enseña el formulario: así no se rellena mientras se escribe. */
  const [loaded, setLoaded] = useState(false);
  const [toCopy, setToCopy] = useState(0);
  const [copy, setCopy] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [forgetting, setForgetting] = useState(false);
  const source = current && current.kind !== 'github' ? current : null;

  useEffect(() => {
    let alive = true;
    void savedConnection()
      .catch(() => null)
      .then((c) => {
        if (!alive) return;
        if (c) {
          setForm(c);
          setSaved(true);
        }
        setLoaded(true);
      });
    if (source) void new Repository(source).list().then((l) => alive && setToCopy(l.length), () => undefined);
    return () => {
      alive = false;
    };
  }, [source]);

  const set = (k: keyof GitHubConnection) => (e: ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const connect = async () => {
    setError(null);
    try {
      setBusy('Comprobando…');
      const store = await connectGitHub(form);
      setBusy('Bajando lo que hay en GitHub…');
      await store.sync();
      const st = store.getStatus();
      if (st.state === 'error' || st.state === 'offline') throw new Error(st.message ?? 'No se ha podido sincronizar con GitHub.');
      if (source && copy && toCopy) {
        setBusy(toCopy === 1 ? 'Copiando el proyecto a GitHub…' : `Copiando ${toCopy} proyectos a GitHub…`);
        const r = await store.batch(() => copyProjects(new Repository(source), new Repository(store)));
        if (r.errors.length) throw new Error(`${importSummary(r)} ${r.errors.join(' ')}`.trim());
      }
      onReady(store);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };

  if (!loaded) return null;

  return (
    <form
      className="github-form"
      onSubmit={(e) => {
        e.preventDefault();
        void connect();
      }}
    >
      <p className="lead">Guardar en GitHub</p>
      <p className="muted small">
        Los proyectos van a un repositorio privado tuyo (por ejemplo «reformas-datos») y los ves desde cualquier dispositivo con este mismo paso. El código de acceso
        se guarda solo en este navegador.
      </p>
      <div className="github-fields">
        <label className="field">
          <span className="field-label">Tu usuario de GitHub</span>
          <input value={form.owner} onChange={set('owner')} placeholder="usuario" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
        </label>
        <label className="field">
          <span className="field-label">Repositorio de datos</span>
          <input value={form.repo} onChange={set('repo')} placeholder="reformas-datos" autoCapitalize="none" spellCheck={false} required />
        </label>
        <label className="field github-token">
          <span className="field-label">Código de acceso</span>
          <input type="password" value={form.token} onChange={set('token')} placeholder="github_pat_…" autoComplete="off" autoCapitalize="none" spellCheck={false} required />
        </label>
        <label className="field">
          <span className="field-label">Rama</span>
          <input value={form.branch} onChange={set('branch')} placeholder="main" autoCapitalize="none" spellCheck={false} />
        </label>
        <label className="field">
          <span className="field-label">Este dispositivo</span>
          <input value={form.device} onChange={set('device')} placeholder={guessDevice()} title="Sale en el historial de GitHub, para saber desde dónde se guardó cada cambio" />
        </label>
      </div>
      <details className="github-help">
        <summary>Cómo preparar el repositorio y el código de acceso</summary>
        <ol>
          <li>
            Crea en GitHub un repositorio <strong>privado</strong>, por ejemplo «reformas-datos» (
            <a href={NEW_REPO_URL} target="_blank" rel="noreferrer">
              crear repositorio
            </a>
            ). Puede estar vacío: la aplicación lo prepara.
          </li>
          <li>
            Crea un código de acceso de tipo «Fine-grained» (
            <a href={TOKEN_URL} target="_blank" rel="noreferrer">
              crear código
            </a>
            ): en <em>Repository access</em>, solo ese repositorio; en <em>Permissions → Contents</em>, <em>Read and write</em>. Elige cuándo caduca.
          </li>
          <li>Copia el código (empieza por «github_pat_») y pégalo aquí. En el móvil, haz lo mismo (o crea otro código para él, y así lo puedes anular por separado).</li>
        </ol>
      </details>
      {source && toCopy > 0 && (
        <label className="check github-copy">
          <input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} />
          <span>
            Copiar a GitHub {toCopy === 1 ? 'el proyecto' : `los ${toCopy} proyectos`} de {whereOf(source)} (con tus muebles y precios). Los que ya estén no se
            duplican.
          </span>
        </label>
      )}
      {error && <p className="error">{error}</p>}
      <div className="github-actions">
        <button type="submit" className="btn btn-primary btn-big" disabled={!!busy}>
          {busy ?? 'Conectar'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onBack} disabled={!!busy}>
          Volver
        </button>
        {saved && (
          <button type="button" className="btn btn-ghost btn-danger-quiet github-forget" onClick={() => setForgetting(true)} disabled={!!busy}>
            Olvidar la conexión en este navegador
          </button>
        )}
      </div>
      {forgetting && (
        <Confirm
          title="Olvidar la conexión con GitHub"
          text={
            <>
              Se borran de este navegador el código de acceso y la copia local de los proyectos de GitHub; lo que no se haya subido se pierde. En GitHub no se toca
              nada.
            </>
          }
          confirm="Olvidar"
          danger
          onCancel={() => setForgetting(false)}
          onConfirm={async () => {
            setForgetting(false);
            await forgetGitHub();
            // Si se estaba usando, se vuelve a elegir dónde guardar desde el principio.
            if (current?.kind === 'github') {
              location.reload();
              return;
            }
            setSaved(false);
            setForm({ owner: '', repo: 'reformas-datos', branch: 'main', token: '', device: guessDevice() });
          }}
        />
      )}
    </form>
  );
}

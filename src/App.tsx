import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { FileStore } from './storage/fileStore';
import { GitHubFileStore } from './storage/githubStore';
import { Repository } from './storage/repository';
import { loadStorage, type StorageStatus } from './storage/settings';
import { BlockedScreen } from './ui/BlockedScreen';
import { ProjectsScreen } from './ui/ProjectsScreen';
import { StorageScreen } from './ui/StorageScreen';
import { useSyncStatus } from './ui/SyncBadge';
import { UpdateBanner } from './ui/UpdateBanner';

// El editor (plano, 3D, presupuesto…) se carga al abrir un proyecto: la lista sale antes.
const EditorScreen = lazy(() => import('./editor/EditorScreen').then((m) => ({ default: m.EditorScreen })));

/** Ruta en el hash: "#/" es la lista de proyectos y "#/proyecto/<carpeta>" un proyecto. */
function parseHash(): { project: string | null } {
  const m = /^#\/proyecto\/(.+)$/.exec(location.hash);
  if (!m) return { project: null };
  try {
    return { project: decodeURIComponent(m[1]) };
  } catch {
    return { project: null };
  }
}

const go = (project: string | null) => {
  location.hash = project ? `#/proyecto/${encodeURIComponent(project)}` : '#/';
};

export function App() {
  const [status, setStatus] = useState<StorageStatus | null>(null);
  // Cambiando dónde se guarda: desde la elección, o directamente la conexión con GitHub.
  const [changing, setChanging] = useState<false | 'any' | 'github'>(false);
  const [route, setRoute] = useState(parseHash);

  useEffect(() => {
    loadStorage().then(setStatus, () => setStatus({ state: 'unset' }));
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const store = status?.state === 'ready' ? status.store : null;
  const repo = useMemo(() => (store ? new Repository(store) : null), [store]);
  const sync = useSyncStatus(store);

  const ready = (s: FileStore) => {
    setStatus({ state: 'ready', store: s });
    setChanging(false);
    go(null);
  };

  let screen: ReactNode;
  if (!status) screen = <div className="screen-message muted">Cargando…</div>;
  else if (!repo || changing) {
    screen = (
      <StorageScreen
        pending={status.state === 'needs-permission' && !changing ? status.handle : null}
        current={changing ? store : null}
        startGithub={changing === 'github'}
        onReady={ready}
        onCancel={changing ? () => setChanging(false) : undefined}
      />
    );
  } else if (sync?.blocked && store instanceof GitHubFileStore) {
    screen = <BlockedScreen store={store} />;
  } else if (route.project) {
    screen = (
      <Suspense fallback={<div className="screen-message muted">Cargando…</div>}>
        <EditorScreen key={route.project} repo={repo} dir={route.project} onBack={() => go(null)} />
      </Suspense>
    );
  }
  else screen = <ProjectsScreen repo={repo} onOpen={(dir) => go(dir)} onChangeStorage={(github) => setChanging(github ? 'github' : 'any')} />;
  return (
    <>
      {screen}
      <UpdateBanner />
    </>
  );
}

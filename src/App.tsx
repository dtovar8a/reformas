import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { FileStore } from './storage/fileStore';
import { Repository } from './storage/repository';
import { loadStorage, type StorageStatus } from './storage/settings';
import { ProjectsScreen } from './ui/ProjectsScreen';
import { StorageScreen } from './ui/StorageScreen';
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
  const [changing, setChanging] = useState(false);
  const [route, setRoute] = useState(parseHash);

  useEffect(() => {
    loadStorage().then(setStatus, () => setStatus({ state: 'unset' }));
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const store = status?.state === 'ready' ? status.store : null;
  const repo = useMemo(() => (store ? new Repository(store) : null), [store]);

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
        onReady={ready}
        onCancel={changing ? () => setChanging(false) : undefined}
      />
    );
  } else if (route.project) {
    screen = (
      <Suspense fallback={<div className="screen-message muted">Cargando…</div>}>
        <EditorScreen key={route.project} repo={repo} dir={route.project} onBack={() => go(null)} />
      </Suspense>
    );
  }
  else screen = <ProjectsScreen repo={repo} onOpen={(dir) => go(dir)} onChangeStorage={() => setChanging(true)} />;
  return (
    <>
      {screen}
      <UpdateBanner />
    </>
  );
}

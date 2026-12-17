import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { EditorScreen } from './editor/EditorScreen';
import type { FileStore } from './storage/fileStore';
import { Repository } from './storage/repository';
import { loadStorage, type StorageStatus } from './storage/settings';
import { ProjectsScreen } from './ui/ProjectsScreen';
import { StorageScreen } from './ui/StorageScreen';
import { UpdateBanner } from './ui/UpdateBanner';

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
      <StorageScreen pending={status.state === 'needs-permission' && !changing ? status.handle : null} onReady={ready} onCancel={changing ? () => setChanging(false) : undefined} />
    );
  } else if (route.project) screen = <EditorScreen key={route.project} repo={repo} dir={route.project} onBack={() => go(null)} />;
  else screen = <ProjectsScreen repo={repo} onOpen={(dir) => go(dir)} onChangeStorage={() => setChanging(true)} />;
  return (
    <>
      {screen}
      <UpdateBanner />
    </>
  );
}

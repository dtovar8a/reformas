import { useEffect, useMemo, useState } from 'react';
import { EditorScreen } from './editor/EditorScreen';
import type { FileStore } from './storage/fileStore';
import { Repository } from './storage/repository';
import { loadStorage, type StorageStatus } from './storage/settings';
import { ProjectsScreen } from './ui/ProjectsScreen';
import { StorageScreen } from './ui/StorageScreen';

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

  if (!status) return <div className="screen-message muted">Cargando…</div>;
  if (!repo || changing) {
    return (
      <StorageScreen pending={status.state === 'needs-permission' && !changing ? status.handle : null} onReady={ready} onCancel={changing ? () => setChanging(false) : undefined} />
    );
  }
  if (route.project) return <EditorScreen key={route.project} repo={repo} dir={route.project} onBack={() => go(null)} />;
  return <ProjectsScreen repo={repo} onOpen={(dir) => go(dir)} onChangeStorage={() => setChanging(true)} />;
}

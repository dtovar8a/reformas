// Elegir dónde se guardan los proyectos: una carpeta del disco (recomendado) o el navegador.

import { useState } from 'react';
import type { FileStore } from '../storage/fileStore';
import { chooseBrowser, chooseFolder, folderSupported, grantFolder } from '../storage/settings';
import { ThemeToggle } from './theme';

interface Props {
  /** Carpeta recordada a la que hay que volver a dar permiso. */
  pending: FileSystemDirectoryHandle | null;
  onReady: (store: FileStore) => void;
  onCancel?: () => void;
}

export function StorageScreen({ pending, onReady, onCancel }: Props) {
  const [error, setError] = useState<string | null>(null);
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
        {pending ? (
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
            <p className="lead">¿Dónde quieres guardar tus proyectos? Todo se queda en tu equipo: nada se sube a internet.</p>
            <div className="choice-grid">
              <button type="button" className="choice" disabled={!canFolder} onClick={() => void run(chooseFolder)}>
                <span className="choice-title">En una carpeta de tu disco</span>
                <span className="choice-text">
                  Recomendado. Cada proyecto es una carpeta con su plano y sus versiones. Si eliges una carpeta de OneDrive, tienes copia de seguridad y los proyectos
                  en cualquier ordenador.
                </span>
                {!canFolder && <span className="choice-text warn">Este navegador no lo permite. Usa Chrome o Edge en un ordenador.</span>}
              </button>
              <button type="button" className="choice" onClick={() => void run(chooseBrowser)}>
                <span className="choice-title">En este navegador</span>
                <span className="choice-text">Funciona en cualquier navegador, pero los proyectos solo están aquí y se pierden si borras los datos de navegación.</span>
              </button>
            </div>
          </>
        )}
        {error && <p className="error">{error}</p>}
        {onCancel && (
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Volver
          </button>
        )}
      </div>
    </div>
  );
}

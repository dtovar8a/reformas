// Con los proyectos en GitHub, la aplicación se usa en una sola pestaña o ventana a la vez del mismo
// navegador (si no, cada una tendría su idea de lo que falta por subir y se pisarían). Las demás esperan
// aquí; «Usar aquí» le pide a la otra que guarde lo suyo y deje paso.

import { useState } from 'react';
import type { GitHubFileStore } from '../storage/githubStore';
import { ThemeToggle } from './theme';

export function BlockedScreen({ store }: { store: GitHubFileStore }) {
  const [waiting, setWaiting] = useState(false);
  return (
    <div className="welcome">
      <div className="welcome-top">
        <ThemeToggle />
      </div>
      <div className="welcome-card blocked-card">
        <p className="eyebrow">Diseño de viviendas</p>
        <h1>Reformas</h1>
        <p className="lead">Reformas está abierta en otra pestaña o ventana.</p>
        <p className="muted">
          Con los proyectos en GitHub se usa en una sola a la vez, para que no se pisen los cambios que aún no se han subido. Puedes seguir allí, o usarla aquí: la
          otra guarda lo suyo y se queda en espera.
        </p>
        <div className="btn-col">
          <button
            type="button"
            className="btn btn-primary btn-big"
            disabled={waiting}
            onClick={async () => {
              setWaiting(true);
              try {
                await store.takeOver();
              } finally {
                setWaiting(false);
              }
            }}
          >
            {waiting ? 'Esperando a la otra pestaña…' : 'Usar aquí'}
          </button>
        </div>
        {waiting && <p className="muted small">Si tarda, cierra la otra pestaña o ventana.</p>}
      </div>
    </div>
  );
}

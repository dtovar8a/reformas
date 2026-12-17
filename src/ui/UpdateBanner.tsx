import { useEffect, useState } from 'react';
import { applyUpdate, onUpdate } from '../pwa';

/** Aviso de versión nueva de la aplicación (cuando se ha publicado otra en GitHub Pages). */
export function UpdateBanner() {
  const [ready, setReady] = useState(false);
  const [closed, setClosed] = useState(false);
  useEffect(() => onUpdate((w) => setReady(!!w)), []);
  if (!ready || closed) return null;
  return (
    <div className="update-banner" role="status">
      <span>Hay una versión nueva de la aplicación.</span>
      <button type="button" className="btn btn-small btn-primary" onClick={() => void applyUpdate()}>
        Actualizar
      </button>
      <button type="button" className="btn-link" onClick={() => setClosed(true)}>
        Luego
      </button>
    </div>
  );
}

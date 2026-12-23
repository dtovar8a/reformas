import { createRoot } from 'react-dom/client';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/public-sans/400.css';
import '@fontsource/public-sans/500.css';
import '@fontsource/public-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles/app.css';
import { App } from './App';
import { flushSave, pendingSave } from './state/pendingSave';
import { DirFileStore } from './storage/fileStore';
import { Repository } from './storage/repository';
import { initTheme } from './ui/theme';
import { registerServiceWorker } from './pwa';

initTheme();
registerServiceWorker();

// Al ocultar o cerrar la pestaña, se guarda enseguida lo que falte.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && pendingSave()) void flushSave();
});
window.addEventListener('beforeunload', (e) => {
  if (pendingSave()) {
    void flushSave();
    e.preventDefault();
  }
});

// Acceso para las pruebas automáticas (e2e/smoke.mjs). El resto lo añade el editor al cargarse.
const hooks = window as unknown as { __reformas?: Record<string, unknown> };
hooks.__reformas = { ...hooks.__reformas, DirFileStore, Repository };

createRoot(document.getElementById('root')!).render(<App />);

// Plugin de Vite: al compilar, escribe dist/sw.js a partir de scripts/sw.template.js con todos los
// ficheros de la compilación y de public/, y una versión que es la huella de esa lista. pdf.js (1,7 MB)
// no se descarga al instalar: se guarda la primera vez que se importa un PDF.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** @param {string} dir */
function listFiles(dir) {
  /** @type {string[]} */
  const out = [];
  /** @param {string} d */
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else out.push(relative(dir, p).split(sep).join('/'));
    }
  };
  walk(dir);
  return out;
}

/** @returns {import('vite').Plugin} */
export function serviceWorker() {
  return {
    name: 'reformas-service-worker',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const pub = join(root, 'public');
      // Lo de public/ que no hace falta sin conexión: los SVG de origen de los iconos y el aviso a Jekyll.
      const skip = new Set(['.nojekyll', 'icon.svg', 'icon-maskable.svg']);
      const publicFiles = listFiles(pub).filter((f) => !skip.has(f));
      // De las fuentes, solo woff2 en latín: el navegador no pide los otros alfabetos ni el woff antiguo.
      const unused = (f) => /\.woff$/.test(f) || (/\.woff2$/.test(f) && /cyrillic|greek|vietnamese|hebrew|math|symbols/.test(f));
      const built = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html' && !unused(f));
      const onDemand = (f) => /^assets\/pdf[.-]/.test(f);
      const files = ['index.html', ...[...new Set([...built.filter((f) => !onDemand(f)), ...publicFiles])].sort()];
      const lazy = built.filter(onDemand).sort();
      const hash = createHash('sha256');
      for (const f of [...files, ...lazy]) hash.update(f);
      for (const f of publicFiles) hash.update(readFileSync(join(pub, f)));
      const source = readFileSync(join(root, 'scripts', 'sw.template.js'), 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(files.map((f) => `./${f}`)))
        .replace('__LAZY__', JSON.stringify(lazy.map((f) => `./${f}`)));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

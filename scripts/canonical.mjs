// Ejecuta una herramienta de node_modules/.bin desde la ruta canónica de la carpeta del proyecto.
// En Windows, si la terminal abre la carpeta como "d:\..." en lugar de "D:\...", Vitest carga sus
// módulos dos veces y las pruebas fallan con "Cannot read properties of undefined (reading 'config')".
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const cwd = realpathSync.native(process.cwd());
const [cmd, ...args] = process.argv.slice(2);
const bin = join(cwd, 'node_modules', '.bin', cmd);
const r = spawnSync(`"${bin}"`, args, { cwd, stdio: 'inherit', shell: true });
process.exit(r.status ?? 1);

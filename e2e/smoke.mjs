// Prueba de humo de extremo a extremo con Edge (o Chrome) instalado en el equipo.
// Uso: npm run build && npm run e2e [-- ruta/a/un/plano.png]
// Guarda capturas en e2e/out/.

import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'e2e', 'out');
mkdirSync(out, { recursive: true });
const planArg = process.argv[2];

const server = await preview({ root, logLevel: 'silent', preview: { port: 4317, strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

let step = 0;
const shot = async (name) => page.screenshot({ path: join(out, `${String(++step).padStart(2, '0')}-${name}.png`) });
const state = (fn) => page.evaluate(fn);
const counts = () =>
  state(() => {
    const p = window.__reformas.useEditor.getState().doc.plan;
    return { nodes: Object.keys(p.nodes).length, walls: Object.keys(p.walls).length, openings: Object.keys(p.openings).length };
  });
const toPage = (p) =>
  page.evaluate(({ x, y }) => {
    const s = window.__reformas.useEditor.getState();
    const r = document.querySelector('.canvas').getBoundingClientRect();
    return { x: r.left + (x - s.view.x) * s.view.zoom + s.viewport.w / 2, y: r.top + (y - s.view.y) * s.view.zoom + s.viewport.h / 2 };
  }, p);
/** Píxel de la imagen de fondo → punto del plano (sin giro). */
const imgToWorld = (px, py) =>
  page.evaluate(({ px, py }) => {
    const s = window.__reformas.useEditor.getState();
    const b = s.doc.bg;
    const img = s.bgImage;
    return { x: b.cx + (px - img.widthPx / 2) * b.cmPerPx, y: b.cy + (py - img.heightPx / 2) * b.cmPerPx };
  }, { px, py });
const clickWorld = async (p, opts) => {
  const q = await toPage(p);
  await page.mouse.move(q.x, q.y);
  await page.mouse.click(q.x, q.y, opts);
};
const check = (cond, msg) => {
  if (!cond) throw new Error(`Falla: ${msg}`);
  console.log(`✓ ${msg}`);
};

try {
  await page.goto(url);
  await page.getByRole('button', { name: /En este navegador/ }).click();
  await page.getByRole('button', { name: /Nuevo proyecto/ }).click();
  await page.getByLabel('Nombre').fill('Reforma Mayor, 1 2ºB');
  await page.getByLabel('Dirección').fill('Calle Mayor 1, 2º B');
  await page.getByRole('button', { name: 'Crear y abrir' }).click();
  await page.getByRole('heading', { name: 'Reforma Mayor, 1 2ºB' }).waitFor();
  check(true, 'crea el proyecto y abre el editor');
  await shot('editor-vacio');

  // Plano de fondo
  const plan = planArg && existsSync(planArg) ? planArg : null;
  if (plan) {
    await page.getByRole('tab', { name: /Plano de fondo/ }).click();
    await page.locator('[data-testid="bg-file"]').setInputFiles(plan);
    await page.waitForFunction(() => !!window.__reformas.useEditor.getState().bgImage);
    check((await state(() => window.__reformas.useEditor.getState().tool)) === 'calibrate', 'importa el plano y pasa a fijar la escala');
    await shot('plano-importado');
    // Barra de escala de la captura: 0 en x≈12 y 3 m en x≈245, a y≈1076.
    await clickWorld(await imgToWorld(12, 1076), { modifiers: ['Shift'] });
    await clickWorld(await imgToWorld(245, 1076), { modifiers: ['Shift'] });
    await page.getByLabel('Medida real').fill('3 m');
    await page.getByRole('button', { name: 'Aplicar' }).click();
    const cmPerPx = await state(() => window.__reformas.useEditor.getState().doc.bg.cmPerPx);
    check(Math.abs(cmPerPx - 300 / 233) < 0.02, `fija la escala (1 px = ${cmPerPx.toFixed(3)} cm)`);
    await shot('escala-fijada');
  }

  // Muros: rectángulo y un tabique interior que cae en T sobre dos muros.
  const P = plan
    ? {
        a: await imgToWorld(220, 610),
        b: await imgToWorld(1055, 610),
        c: await imgToWorld(1055, 1048),
        d: await imgToWorld(220, 1048),
        t1: await imgToWorld(790, 610),
        t2: await imgToWorld(790, 1048),
      }
    : { a: { x: 0, y: 0 }, b: { x: 1070, y: 0 }, c: { x: 1070, y: 560 }, d: { x: 0, y: 560 }, t1: { x: 730, y: 0 }, t2: { x: 730, y: 560 } };
  await page.keyboard.press('t');
  await page.getByRole('button', { name: 'Exterior' }).click();
  for (const k of ['a', 'b', 'c', 'd', 'a']) await clickWorld(P[k]);
  let c = await counts();
  check(c.walls === 4 && c.nodes === 4, `dibuja un recinto cerrado (${c.walls} muros, ${c.nodes} nudos)`);
  await page.getByRole('button', { name: 'Tabique' }).click();
  await clickWorld(P.t1);
  await clickWorld(P.t2);
  await page.keyboard.press('Escape');
  c = await counts();
  check(c.walls === 7 && c.nodes === 6, `el tabique parte los muros en T (${c.walls} muros, ${c.nodes} nudos)`);

  // Longitud escrita con el teclado.
  const inside = { x: (P.a.x + P.t1.x) / 2, y: (P.a.y + P.d.y) / 2 };
  await clickWorld(inside);
  const right = await toPage({ x: inside.x + 100, y: inside.y });
  await page.mouse.move(right.x, right.y);
  await page.keyboard.type('150');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  const typed = await state(() => {
    const p = window.__reformas.useEditor.getState().doc.plan;
    const ls = Object.values(p.walls).map((w) => Math.hypot(p.nodes[w.a].x - p.nodes[w.b].x, p.nodes[w.a].y - p.nodes[w.b].y));
    return ls.some((l) => Math.abs(l - 150) < 0.01);
  });
  check(typed, 'crea un muro de 150 cm escribiendo la longitud');
  await shot('muros');

  // Puerta en el tabique y ventana en la fachada.
  await page.keyboard.press('p');
  await clickWorld({ x: P.t1.x + 15, y: (P.t1.y + P.t2.y) / 2 });
  await page.keyboard.press('n');
  await clickWorld({ x: (P.d.x + P.t2.x) / 2, y: P.d.y });
  c = await counts();
  check(c.openings === 2, 'pone una puerta y una ventana');
  await page.keyboard.press('v');
  await shot('puerta-y-ventana');

  // Mover el tabique arrastrándolo: la puerta va con él.
  const mid = { x: P.t1.x, y: P.t1.y + (P.t2.y - P.t1.y) * 0.25 };
  const from = await toPage(mid);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const to = await toPage({ x: mid.x - 60, y: mid.y });
  await page.mouse.move((from.x + to.x) / 2, from.y, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 3 });
  await page.mouse.up();
  const moved = await state(() => {
    const s = window.__reformas.useEditor.getState();
    const p = s.doc.plan;
    const w = p.walls[s.selection.walls[0]];
    return w ? p.nodes[w.a].x : null;
  });
  check(moved !== null && Math.abs(moved - (P.t1.x - 60)) < 1.5, 'arrastra el tabique 60 cm');
  await shot('tabique-movido');
  const selX = () =>
    state(() => {
      const s = window.__reformas.useEditor.getState();
      const w = s.doc.plan.walls[s.selection.walls[0]];
      return w ? s.doc.plan.nodes[w.a].x : null;
    });
  await page.keyboard.press('Control+z');
  check(Math.abs((await selX()) - P.t1.x) < 1.5, 'deshacer devuelve el tabique a su sitio');
  await page.keyboard.press('Control+y');
  check(Math.abs((await selX()) - (P.t1.x - 60)) < 1.5, 'rehacer lo vuelve a mover');

  // Doble clic: parte un muro.
  c = await counts();
  const q = await toPage({ x: P.a.x + (P.t1.x - P.a.x) * 0.3, y: P.a.y });
  await page.mouse.dblclick(q.x, q.y);
  let c2 = await counts();
  check(c2.walls === c.walls + 1 && c2.nodes === c.nodes + 1, 'el doble clic parte un muro');

  // Borrar el muro de 150 cm.
  const mid150 = await state(() => {
    const p = window.__reformas.useEditor.getState().doc.plan;
    const w = Object.values(p.walls).find((w) => Math.abs(Math.hypot(p.nodes[w.a].x - p.nodes[w.b].x, p.nodes[w.a].y - p.nodes[w.b].y) - 150) < 0.01);
    return { x: (p.nodes[w.a].x + p.nodes[w.b].x) / 2, y: (p.nodes[w.a].y + p.nodes[w.b].y) / 2 };
  });
  await clickWorld(mid150);
  await page.keyboard.press('Delete');
  c = await counts();
  check(c.walls === c2.walls - 1 && c.nodes === c2.nodes - 2, 'borra un muro suelto con sus nudos');

  // Unir nudos arrastrando: un muro suelto cuyo extremo se lleva a una esquina.
  await page.keyboard.press('t');
  const s1 = { x: P.a.x + 120, y: P.a.y + 140 };
  const s2 = { x: P.a.x + 60, y: P.a.y + 60 };
  await clickWorld(s1, { modifiers: ['Shift'] });
  await clickWorld(s2, { modifiers: ['Shift'] });
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  c = await counts();
  const n1 = await toPage(s2);
  const corner = await toPage(P.a);
  await page.mouse.move(n1.x, n1.y);
  await page.mouse.down();
  await page.mouse.move((n1.x + corner.x) / 2, (n1.y + corner.y) / 2, { steps: 4 });
  await page.mouse.move(corner.x + 2, corner.y + 2, { steps: 4 });
  await page.mouse.up();
  c2 = await counts();
  check(c2.nodes === c.nodes - 1 && c2.walls === c.walls, 'al soltar un nudo sobre otro se unen');

  // Cambiar la puerta a corredera desde el panel.
  const doorMid = await state(() => {
    const s = window.__reformas.useEditor.getState();
    const p = s.doc.plan;
    const o = Object.values(p.openings).find((o) => o.kind === 'abatible');
    const w = p.walls[o.wallId];
    const a = p.nodes[w.a];
    const b = p.nodes[w.b];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: a.x + ((b.x - a.x) / l) * o.offset, y: a.y + ((b.y - a.y) / l) * o.offset };
  });
  await clickWorld(doorMid);
  await page.getByLabel('Tipo').selectOption('empotrada');
  check((await state(() => Object.values(window.__reformas.useEditor.getState().doc.plan.openings).some((o) => o.kind === 'empotrada'))), 'cambia la puerta a corredera empotrada');
  await shot('edicion');

  // Guardar versión.
  await page.keyboard.press('Control+s');
  await page.getByLabel('Nombre').fill('Estado actual');
  await page.getByLabel(/Nota/).fill('Prueba automática');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.waitForFunction(() => window.__reformas.useEditor.getState().versions.length === 1);
  check(true, 'guarda la versión 1');
  await page.getByRole('tab', { name: /Versiones/ }).click();
  await shot('versiones');
  const before = await counts();

  // Recargar: el proyecto y el borrador siguen ahí.
  await page.waitForFunction(() => window.__reformas.useEditor.getState().saveState === 'saved');
  await page.reload();
  await page.getByRole('heading', { name: 'Reforma Mayor, 1 2ºB' }).waitFor();
  const after = await counts();
  check(JSON.stringify(before) === JSON.stringify(after), `al recargar se conserva el plano (${after.walls} muros, ${after.openings} huecos)`);
  await page.getByRole('button', { name: /Proyectos/ }).click();
  await page.getByText('1 versión').waitFor();
  check(true, 'la lista de proyectos muestra la versión');
  await shot('proyectos');

  // Guardado en carpeta: se prueba con el almacenamiento privado del navegador (OPFS), que usa la
  // misma API que una carpeta elegida por el usuario.
  const opfs = await page.evaluate(async () => {
    const { DirFileStore, Repository } = window.__reformas;
    const root = await navigator.storage.getDirectory();
    for await (const h of root.values()) await root.removeEntry(h.name, { recursive: true });
    const repo = new Repository(new DirFileStore(root));
    const created = await repo.create({ name: 'Prueba: carpeta/rara*', address: '', notes: '' });
    const bundle = await repo.load(created.dir);
    await repo.saveVersion(created.dir, { format: 1, id: 'v_x', number: 1, name: 'A', note: '', date: new Date().toISOString(), parent: null, plan: bundle.draft.plan });
    await repo.writeFile(created.dir, 'plano.png', new Blob(['x']));
    const second = await repo.create({ name: 'Prueba: carpeta/rara*', address: '', notes: '' });
    const listed = (await repo.list()).map((p) => p.dir).sort();
    await repo.remove(second.dir);
    return {
      listed,
      after: (await repo.list()).length,
      versions: (await repo.listVersions(created.dir)).length,
      img: !!(await repo.readFile(created.dir, 'plano.png')),
    };
  });
  check(
    JSON.stringify(opfs.listed) === JSON.stringify(['Prueba- carpeta-rara-', 'Prueba- carpeta-rara- (2)']) && opfs.after === 1 && opfs.versions === 1 && opfs.img,
    `el guardado en carpeta crea, lista, versiona y borra (${opfs.listed.join(', ')})`,
  );

  // Tema oscuro.
  await page.getByText('Reforma Mayor, 1 2ºB').click();
  await page.getByRole('heading', { name: 'Reforma Mayor, 1 2ºB' }).waitFor();
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
  await page.waitForTimeout(150);
  await shot('editor-oscuro');

  check(errors.length === 0, `sin errores en la consola${errors.length ? ': ' + errors.join(' | ') : ''}`);
} catch (e) {
  await shot('fallo').catch(() => undefined);
  console.error(e);
  if (errors.length) console.error('Errores de la página:', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}

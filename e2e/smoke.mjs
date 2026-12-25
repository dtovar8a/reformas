// Prueba de humo de extremo a extremo con Edge (o Chrome) instalado en el equipo.
// Uso: npm run build && npm run e2e [-- ruta/a/un/plano.png]
// Guarda capturas en e2e/out/.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { FakeGitHub } from '../tests/fakeGitHub.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'e2e', 'out');
mkdirSync(out, { recursive: true });
const planArg = process.argv[2];

const server = await preview({ root, logLevel: 'silent', preview: { port: 4317, strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'msedge', headless: true });
// Con su contexto: así se le puede abrir otra pestaña (la prueba de «una pestaña a la vez»).
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
/** Los 404, 409 y 401 de GitHub (simulado) son respuestas que la aplicación espera y trata: no son errores de la página. */
const githubNoise = (m) => /^Failed to load resource/.test(m.text()) && (m.location()?.url ?? '').startsWith('https://api.github.com/');
page.on('console', (m) => m.type() === 'error' && !githubNoise(m) && errors.push(m.text()));

let step = 0;
const shot = async (name) => page.screenshot({ path: join(out, `${String(++step).padStart(2, '0')}-${name}.png`) });
/** El .zip del proyecto, para abrirlo después en un móvil. */
let projectZip = null;
const state = (fn) => page.evaluate(fn);
/** Un botón de la barra de acciones de Propiedades (Girar, Reflejar, Duplicar, Bloquear, Eliminar). */
const act = (name) => page.locator('.action-bar').getByRole('button', { name, exact: true });
const counts = () =>
  state(() => {
    const p = window.__reformas.useEditor.getState().doc.plan;
    return { nodes: Object.keys(p.nodes).length, walls: Object.keys(p.walls).length, openings: Object.keys(p.openings).length };
  });
const toPage = (p) =>
  page.evaluate(({ x, y }) => {
    const s = window.__reformas.useEditor.getState();
    const r = document.querySelector('.canvas').getBoundingClientRect();
    // Con la vista girada, el punto gira alrededor del centro de la pantalla.
    const t = ((s.view.rot || 0) * Math.PI) / 180;
    const dx = x - s.view.x;
    const dy = y - s.view.y;
    const rx = dx * Math.cos(t) - dy * Math.sin(t);
    const ry = dx * Math.sin(t) + dy * Math.cos(t);
    return { x: r.left + rx * s.view.zoom + s.viewport.w / 2, y: r.top + ry * s.view.zoom + s.viewport.h / 2 };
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
/** Estancias del plano actual, ordenadas por posición de izquierda a derecha. */
const rooms = () =>
  state(() => {
    const { useEditor, detectRooms } = window.__reformas;
    const p = useEditor.getState().doc.plan;
    return detectRooms(p)
      .rooms.map((r) => ({ name: r.name, use: r.use, area: r.area, at: r.labelAt, extra: r.extraTags.length, minX: Math.min(...r.polygon.map((q) => q.x)) }))
      .sort((a, b) => a.minX - b.minX);
  });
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
  // Proyecto vacío: las dos formas de empezar, las pestañas (sin Plano de fondo) y Obras dice por qué no sale.
  const start = page.getByRole('region', { name: 'Empezar el plano' });
  await start.waitFor();
  check(
    (await start.getByRole('button', { name: /Importar plano/ }).isVisible()) && (await start.getByRole('button', { name: /Dibujar muros/ }).isVisible()),
    'el proyecto vacío ofrece «Importar plano» y «Dibujar muros»',
  );
  const tabNames = (await page.getByRole('tab').allTextContents()).join(' · ');
  check(tabNames === 'Propiedades · Catálogo · Acabados · Medidas · Versiones', `las pestañas de la derecha: ${tabNames} (Plano de fondo, solo con un plano)`);
  check(await page.getByRole('button', { name: 'Importar plano de fondo…' }).isVisible(), 'sin plano de fondo, Propiedades ofrece importarlo');
  const toolNames = await page.locator('.toolbar .tool span').allTextContents();
  check(!toolNames.includes('Avisos') && !toolNames.includes('Presupuesto'), `la barra izquierda solo lleva herramientas de dibujo (${toolNames.join(', ')})`);
  await page.getByRole('checkbox', { name: 'Obras' }).click();
  await page.locator('.canvas-notice').getByText(/Guarda una versión para ver las obras/).waitFor();
  check(!(await state(() => !!window.__reformas.useEditor.getState().obrasRef)), 'sin versiones, Obras dice que hay que guardar una');
  await page.keyboard.press('3');
  await page.locator('.v3d').waitFor();
  await page.keyboard.press('o');
  await page.locator('.v3d .canvas-notice').getByText(/Guarda una versión para ver las obras/).waitFor();
  check(true, 'también en 3D (tecla O)');
  await page.keyboard.press('t');
  await page.locator('.v3d .canvas-notice').getByText(/«Muro» dibuja en el plano: pulsa 2/).waitFor();
  check((await state(() => window.__reformas.useEditor.getState().mode)) === '3d', 'en 3D, la letra de una herramienta avisa y no cambia de vista');
  await page.keyboard.press('2');
  await page.locator('.canvas').waitFor();
  await page.getByRole('checkbox', { name: 'Obras' }).click();
  await shot('editor-vacio');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), start.getByRole('button', { name: /Importar plano/ }).click()]);
  check(!!chooser && (await page.getByRole('tab', { name: 'Plano de fondo' }).getAttribute('aria-selected')) === 'true', '«Importar plano» abre la pestaña Plano de fondo y el selector de fichero');
  await page.locator('.canvas-notice').getByRole('button', { name: 'Cerrar' }).click().catch(() => {});

  // Plano de fondo
  const plan = planArg && existsSync(planArg) ? planArg : null;
  if (plan) {
    await page.getByRole('tab', { name: 'Plano de fondo' }).click();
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
  if (plan) await page.keyboard.press('t');
  else {
    await start.getByRole('button', { name: /Dibujar muros/ }).click();
    check((await state(() => window.__reformas.useEditor.getState().tool)) === 'wall' && (await start.count()) === 0, '«Dibujar muros» pasa a la herramienta Muro y la tarjeta se va');
  }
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
  // El campo de longitud, a la vista mientras se dibuja: lo escrito sale en él, y al escribir la primera
  // cifra la dirección queda fija, para poder ir al campo (o a «Aplicar») sin torcer el tramo.
  {
    const walls0 = (await counts()).walls;
    const s0 = { x: inside.x, y: inside.y + 60 };
    await clickWorld(s0);
    const field = page.getByLabel('Longitud del tramo');
    check(await field.isVisible(), 'al dibujar un muro, el campo de longitud está a la vista');
    const aim = await toPage({ x: s0.x, y: s0.y + 120 });
    await page.mouse.move(aim.x, aim.y);
    await page.keyboard.type('12');
    check((await field.inputValue()) === '12', 'lo escrito con el teclado sale en el campo');
    await shot('longitud-muro');
    await field.click();
    await field.fill('80');
    await page.locator('.wall-length').getByRole('button', { name: 'Aplicar' }).click();
    const w80 = await state(() => {
      const p = window.__reformas.useEditor.getState().doc.plan;
      return Object.values(p.walls)
        .map((w) => [p.nodes[w.a], p.nodes[w.b]])
        .find(([a, b]) => Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - 80) < 0.01);
    });
    const down = w80 && Math.abs(w80[0].x - w80[1].x) < 0.01 && Math.min(w80[0].y, w80[1].y) > s0.y - 1;
    check(!!down, `con el campo, el tramo de 80 cm sale hacia donde apuntaba el ratón al escribir (${w80 ? w80.map((n) => `${n.x.toFixed(1)}, ${n.y.toFixed(1)}`).join(' → ') : 'no está'})`);
    await page.keyboard.press('Escape');
    check((await field.count()) === 0, 'al terminar el muro, el campo se va');
    await page.keyboard.press('Control+z');
    check((await counts()).walls === walls0, 'deshacer quita el tramo de prueba');
  }
  await shot('muros');

  // Puerta en el tabique y ventana en la fachada.
  await page.keyboard.press('p');
  await clickWorld({ x: P.t1.x + 15, y: (P.t1.y + P.t2.y) / 2 });
  await page.keyboard.press('n');
  await clickWorld({ x: (P.d.x + P.t2.x) / 2, y: P.d.y });
  c = await counts();
  check(c.openings === 2, 'pone una puerta y una ventana');
  await page.keyboard.press('v');
  // La barra de opciones de cada herramienta cabe en una línea: si creciera, el plano se movería.
  {
    const barH = () => page.locator('.options-bar').evaluate((e) => Math.round(e.getBoundingClientRect().height));
    const base = await barH();
    const tall = [];
    for (const k of ['t', 'p', 'n', 'm', 'i', 's', 'r', 'h']) {
      await page.keyboard.press(k);
      const h = await barH();
      if (h > base + 2) tall.push(`${k}: ${h} px`);
    }
    await page.keyboard.press('Escape');
    await page.keyboard.press('v');
    check(tall.length === 0, `la barra de opciones de cada herramienta cabe en una línea (${base} px${tall.length ? `; más alta: ${tall.join(', ')}` : ''})`);
  }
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
  check((await page.getByRole('tab', { name: 'Plano de fondo' }).count()) === (plan ? 1 : 0), `la pestaña Plano de fondo sale solo con un plano importado (${plan ? 'hay' : 'no hay'})`);
  await page.getByRole('tab', { name: /Versiones/ }).click();
  const refSel = page.locator('.version-ref').getByLabel('Comparar con');
  check((await refSel.inputValue()) === (await state(() => window.__reformas.useEditor.getState().versions[0].id)), 'Versiones muestra la versión de referencia («Comparar con: v1»)');
  await page.locator('.version-ref').getByRole('button', { name: 'Más ayuda' }).click();
  check(/presupuesto/.test(await page.locator('.version-ref .help-body').innerText()), 'la ayuda de una línea se despliega con «?»');
  await shot('versiones');
  // Atajos: todos en una ventana, con «?».
  await page.keyboard.press('?');
  const keysDlg = page.getByRole('dialog', { name: 'Atajos de teclado' });
  await keysDlg.waitFor();
  const keysText = await keysDlg.innerText();
  check(/Ctrl\+Mayús\+L/.test(keysText) && /W A S D/.test(keysText) && /Cifras \+ Intro/.test(keysText), 'la tecla «?» abre los atajos de teclado, todos en una ventana');
  check(await keysDlg.evaluate((d) => d.scrollHeight <= d.clientHeight + 1), 'y caben sin desplazar la ventana');
  check(!/Pulsación larga/.test(keysText), 'con ratón no salen los gestos con el dedo');
  await shot('atajos');
  await keysDlg.getByRole('button', { name: 'Cerrar' }).last().click();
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

  // ---------------------------------------------------------------------------
  // Fase 2: estancias, superficies y obras
  await page.getByText('Reforma Mayor, 1 2ºB').click();
  await page.getByRole('heading', { name: 'Reforma Mayor, 1 2ºB' }).waitFor();
  let R = await rooms();
  check(R.length === 2, `detecta las estancias (${R.map((r) => r.area.toFixed(2) + ' m²').join(', ')})`);
  const tabX = P.t1.x - 60;
  const leftPt = { x: P.a.x + 60, y: P.d.y - 60 };
  const rightPt = { x: (tabX + P.b.x) / 2, y: P.c.y - 80 };

  // Doble clic en una estancia: se escribe su nombre y el uso sale solo.
  const lp = await toPage(leftPt);
  await page.mouse.dblclick(lp.x, lp.y);
  await page.waitForFunction(() => document.activeElement?.getAttribute('list') === 'room-names');
  await page.keyboard.type('Salón');
  await page.keyboard.press('Enter');
  R = await rooms();
  check(R[0].name === 'Salón' && R[0].use === 'dia', 'el doble clic nombra la estancia y le pone uso de día');

  // Clic en otra estancia: uso elegido a mano y luego el nombre.
  await clickWorld(rightPt);
  await page.getByRole('radio', { name: /Húmedas/ }).click();
  const nameField = page.locator('input[list="room-names"]');
  await nameField.fill('Baño');
  await nameField.press('Enter');
  R = await rooms();
  check(R[1].name === 'Baño' && R[1].use === 'agua', 'nombra otra estancia y elige su uso');
  await shot('estancias');

  // Separación: divide el salón sin muro y sin restar superficie.
  const before2 = R[0].area;
  await page.keyboard.press('t');
  await page.getByRole('button', { name: 'Separación' }).click();
  await clickWorld({ x: P.a.x + 250, y: P.a.y });
  await clickWorld({ x: P.a.x + 250, y: P.d.y });
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  R = await rooms();
  check(R.length === 3 && Math.abs(R[0].area + R[1].area - before2) < 0.02, `la separación divide el salón (${R[0].area.toFixed(2)} + ${R[1].area.toFixed(2)} m²)`);
  const unnamed = R.find((r) => !r.name);
  await clickWorld({ x: unnamed.at.x, y: unnamed.at.y + 60 });
  await nameField.fill('Cocina');
  await nameField.press('Enter');
  check((await rooms()).some((r) => r.name === 'Cocina' && r.use === 'dia'), 'nombra la cocina abierta');

  // Arrastrar el nombre dentro de la estancia; Supr lo quita y Ctrl+Z lo devuelve.
  const coc = (await rooms()).find((r) => r.name === 'Cocina');
  const cp = await toPage(coc.at);
  await page.mouse.move(cp.x, cp.y);
  await page.mouse.down();
  await page.mouse.move(cp.x, cp.y + 40, { steps: 4 });
  await page.mouse.move(cp.x, cp.y + 90, { steps: 4 });
  await page.mouse.up();
  const coc2 = (await rooms()).find((r) => r.name === 'Cocina');
  check(coc2 && coc2.at.y - coc.at.y > 60 && (await state(() => !!window.__reformas.useEditor.getState().selection.room)), 'arrastra el nombre de la estancia');
  await page.keyboard.press('Delete');
  check(!(await rooms()).some((r) => r.name === 'Cocina'), 'Supr quita el nombre de la estancia seleccionada');
  await page.keyboard.press('Control+z');
  check((await rooms()).some((r) => r.name === 'Cocina'), 'deshacer lo devuelve');

  // Medidas: superficies.
  await page.getByRole('tab', { name: 'Medidas' }).click();
  const [totU, totC] = await page.locator('.surface-total strong').allTextContents();
  const num = (t) => Number(t.replace(/[^\d,]/g, '').replace(',', '.'));
  check(/m²/.test(totU) && num(totC) > num(totU), `el panel de superficies muestra la útil y la construida (${totU} · ${totC})`);
  await shot('superficies');

  // Obras: quitar el tabique (derribo) y levantar otro (muro nuevo).
  const tabLen = await state(() => {
    const p = window.__reformas.useEditor.getState().doc.plan;
    const w = Object.values(p.walls).find((w) => w.kind === 'tabique' && Object.values(p.openings).some((o) => o.wallId === w.id));
    return Math.hypot(p.nodes[w.a].x - p.nodes[w.b].x, p.nodes[w.a].y - p.nodes[w.b].y);
  });
  await clickWorld({ x: tabX, y: P.a.y + (P.d.y - P.a.y) * 0.25 });
  await page.keyboard.press('Delete');
  R = await rooms();
  check(R.some((r) => r.extra > 0), 'al quitar el tabique, la estancia unida avisa de los dos nombres');
  await page.keyboard.press('t');
  await page.getByRole('button', { name: 'Tabique' }).click();
  await clickWorld({ x: tabX + 160, y: P.a.y });
  await clickWorld({ x: tabX + 160, y: P.d.y });
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await page.keyboard.press('o');
  await page.waitForFunction(() => !!window.__reformas.useEditor.getState().obrasPlan);
  const obras = await state(() => {
    const { useEditor, diffWalls } = window.__reformas;
    const s = useEditor.getState();
    const d = diffWalls(s.obrasPlan, s.doc.plan);
    return { demo: d.demolishedLength, added: d.addedLength };
  });
  check(Math.abs(obras.demo - (tabLen - 80)) < 2, `la vista de obras mide el derribo (${(obras.demo / 100).toFixed(2)} m)`);
  check(Math.abs(obras.added - (P.d.y - P.a.y)) < 2, `y el muro nuevo (${(obras.added / 100).toFixed(2)} m), sin contar la separación`);
  await page.locator('.obras-legend').waitFor();
  await shot('obras');

  // Comparar versiones.
  await page.getByRole('tab', { name: 'Medidas' }).click();
  await page.getByRole('button', { name: /Comparar versiones/ }).click();
  const cols = await page.locator('.compare-table thead th').count();
  check(cols === 3, 'la comparación muestra la versión 1 y el borrador');
  await shot('comparar');
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click();

  // Los nombres se guardan con el borrador.
  const tags = await state(() => Object.keys(window.__reformas.useEditor.getState().doc.plan.rooms).length);
  await page.waitForFunction(() => window.__reformas.useEditor.getState().saveState === 'saved');
  await page.reload();
  await page.getByRole('heading', { name: 'Reforma Mayor, 1 2ºB' }).waitFor();
  check((await state(() => Object.keys(window.__reformas.useEditor.getState().doc.plan.rooms).length)) === tags, `al recargar se conservan los nombres (${tags})`);

  // ---------------------------------------------------------------------------
  // Fase 3: vista 3D (antes, una puerta en el tabique nuevo para verla también en 3D)
  await page.keyboard.press('p');
  await clickWorld({ x: tabX + 160 - 15, y: P.a.y + (P.d.y - P.a.y) * 0.3 });
  await page.keyboard.press('v');
  // Las coordenadas del pie siguen al cursor (van aparte del plano) y un muro se resalta al pasar por él.
  for (const p of [{ x: P.a.x + 40, y: P.a.y + 60 }, { x: P.a.x, y: (P.a.y + P.d.y) / 2 }]) {
    const q = await toPage(p);
    await page.mouse.move(q.x, q.y, { steps: 3 });
  }
  const coordsText = (await page.locator('.coords').textContent()) ?? '';
  check(/^x [\d.,−-]+ · y [\d.,−-]+ m$/.test(coordsText), `las coordenadas siguen al cursor (${coordsText})`);
  check((await page.locator('.hover-wall').count()) > 0, 'al pasar por un muro se resalta');
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  const labels3d = await page.locator('.l3d-name').allTextContents();
  check(labels3d.includes('Salón') && labels3d.includes('Baño'), `la vista 3D muestra el plano con los nombres (${labels3d.join(', ')})`);
  const painted = await page.evaluate(() => {
    // El lienzo WebGL tiene que haber pintado algo distinto del fondo.
    const c = document.querySelector('.v3d-canvas');
    const t = document.createElement('canvas');
    t.width = 64;
    t.height = 64;
    const g = t.getContext('2d');
    g.drawImage(c, 0, 0, 64, 64);
    const d = g.getImageData(0, 0, 64, 64).data;
    const colours = new Set();
    for (let i = 0; i < d.length; i += 4) colours.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`);
    return colours.size;
  });
  check(painted > 8, `el lienzo 3D pinta la escena (${painted} tonos)`);
  await shot('3d-general');
  await page.getByRole('checkbox', { name: 'Muros bajos' }).check();
  await page.waitForTimeout(300);
  await shot('3d-muros-bajos');
  await page.getByRole('button', { name: 'Cenital' }).click();
  await page.waitForTimeout(1000);
  await shot('3d-cenital');
  // Clic en un suelo: selecciona la estancia.
  await page.getByRole('tab', { name: 'Propiedades' }).click();
  const box = await page.locator('.v3d-canvas').boundingBox();
  const target = await page.evaluate(() => {
    const el = [...document.querySelectorAll('.l3d')].find((e) => e.textContent.includes('Salón'));
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.bottom + 30 };
  });
  // Elegir una estancia solo cambia el color de su suelo: los nombres (que se rehacen con la escena) siguen.
  await page.evaluate(() => document.querySelectorAll('.l3d').forEach((e) => (e.dataset.mark = '1')));
  const beforePick = await page.locator('.v3d-canvas').screenshot();
  await page.mouse.click(Math.min(target.x, box.x + box.width - 5), Math.min(target.y, box.y + box.height - 5));
  await page.waitForTimeout(200);
  check((await page.locator('input[list="room-names"]').inputValue().catch(() => '')) === 'Salón', 'un clic en el suelo selecciona la estancia');
  await page.waitForTimeout(300);
  const afterPick = await page.locator('.v3d-canvas').screenshot();
  check(await page.evaluate(() => [...document.querySelectorAll('.l3d')].every((e) => e.dataset.mark === '1')), 'elegir la estancia no rehace la escena 3D');
  check(!beforePick.equals(afterPick), 'y su suelo se marca');
  await shot('3d-estancia-elegida');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar' }).click();
  await shot('menu-exportar');
  await page.getByRole('menuitem', { name: 'Imagen 3D (PNG)' }).click();
  const file = await dl;
  check(/3D\.png$/.test(file.suggestedFilename()), `Exportar › Imagen 3D guarda la vista como imagen (${file.suggestedFilename()})`);
  // Al volver del plano a 3D se reutiliza el motor (el mismo lienzo, ya preparado) y sigue pintando.
  await page.evaluate(() => (document.querySelector('.v3d-canvas').dataset.mark = '1'));
  await page.keyboard.press('2');
  await page.locator('.canvas').waitFor();
  check((await page.locator('.v3d-canvas').count()) === 0, 'en el plano no queda el lienzo 3D');
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  const again = await page.evaluate(() => {
    const c = document.querySelector('.v3d-canvas');
    const t = document.createElement('canvas');
    t.width = 64;
    t.height = 64;
    const g = t.getContext('2d');
    g.drawImage(c, 0, 0, 64, 64);
    const d = g.getImageData(0, 0, 64, 64).data;
    const colours = new Set();
    for (let i = 0; i < d.length; i += 4) colours.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`);
    return { reused: c.dataset.mark === '1', colours: colours.size, labels: document.querySelectorAll('.l3d-name').length };
  });
  check(again.reused && again.colours > 8 && again.labels >= 2, `al volver a 3D reutiliza el motor y pinta la escena (${again.colours} tonos, ${again.labels} nombres)`);
  await page.keyboard.press('2');
  await page.locator('.canvas').waitFor();
  check(true, 'vuelve a 2D con la tecla 2');
  // Desde el plano, Exportar › Imagen 3D abre la vista 3D y guarda la imagen en cuanto se dibuja.
  {
    await page.getByRole('button', { name: 'Exportar' }).click();
    const [img] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.getByRole('menuitem', { name: 'Imagen 3D (PNG)' }).click()]);
    const p = join(out, 'imagen-desde-plano.png');
    await img.saveAs(p);
    const size = (await import('node:fs')).statSync(p).size;
    check((await state(() => window.__reformas.useEditor.getState().mode)) === '3d' && size > 20000, `desde el plano, Exportar › Imagen 3D abre la vista 3D y guarda la imagen (${Math.round(size / 1024)} KB)`);
    await page.keyboard.press('2');
    await page.locator('.canvas').waitFor();
  }

  // Tema oscuro, con las obras a la vista, en 2D y en 3D.
  await page.keyboard.press('o');
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
  await page.waitForTimeout(150);
  await shot('editor-oscuro');
  await page.keyboard.press('3');
  await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
  {
    const verW = await page.getByLabel('Ver', { exact: true }).evaluate((e) => Math.round(e.getBoundingClientRect().width));
    const barH3 = await page.locator('.options-bar').evaluate((e) => Math.round(e.getBoundingClientRect().height));
    check(verW === 150 && barH3 < 70, `en 3D, «Ver» tiene ancho fijo y la barra cabe en una línea (${verW} px, ${barH3} px)`);
  }
  await page.getByRole('checkbox', { name: 'Muros bajos' }).uncheck();
  await page.getByRole('button', { name: 'General' }).click();
  await page.waitForTimeout(1000);
  await shot('3d-oscuro-obras');

  // ---------------------------------------------------------------------------
  // Fase 4: muebles
  await page.evaluate(() => delete document.documentElement.dataset.theme);
  await page.keyboard.press('2');
  await page.locator('.canvas').waitFor();
  await page.keyboard.press('o');
  await page.keyboard.press('m');
  check(
    (await page.getByRole('tab', { name: 'Catálogo' }).getAttribute('aria-selected')) === 'true' &&
      (await page.getByRole('group', { name: 'Qué colocar' }).getByRole('button', { name: 'Muebles' }).getAttribute('aria-pressed')) === 'true',
    'la tecla M abre el Catálogo, en Muebles',
  );
  const nCards = await page.locator('.fu-card').count();
  check(nCards >= 35, `el catálogo trae ${nCards} muebles`);
  const furn = () => state(() => Object.values(window.__reformas.useEditor.getState().doc.plan.furniture));
  const selFurn = () =>
    state(() => {
      const s = window.__reformas.useEditor.getState();
      return s.selection.furniture.map((id) => s.doc.plan.furniture[id]);
    });
  /** Grosor del muro que pasa por el punto dado (horizontal o vertical). */
  const wallAt = (p) =>
    page.evaluate((p) => {
      const pl = window.__reformas.useEditor.getState().doc.plan;
      const w = Object.values(pl.walls).find((w) => {
        const a = pl.nodes[w.a];
        const b = pl.nodes[w.b];
        const l = Math.hypot(b.x - a.x, b.y - a.y);
        const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (l * l);
        const d = Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / l;
        return t >= 0 && t <= 1 && d < 1 && w.kind !== 'separacion';
      });
      return w ? w.thickness : null;
    }, p);

  // Cama contra la pared de abajo: se pega a ella con el cabecero detrás.
  await page.getByLabel('Buscar muebles').fill('matrimonio');
  await page.getByRole('button', { name: /Cama de matrimonio/ }).click();
  const tB = await wallAt({ x: 540, y: P.d.y });
  const bedY = P.d.y - tB / 2 - 100;
  await clickWorld({ x: 540, y: bedY - 7 });
  let F = await furn();
  check(F.length === 1 && Math.abs(F[0].y - bedY) < 0.2 && F[0].rotation === 180, `coloca la cama pegada a la pared (giro ${F[0]?.rotation}°)`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');

  // Arrastrarla a lo largo de la pared: sigue pegada.
  await clickWorld({ x: 540, y: bedY });
  const b0 = await toPage({ x: 540, y: bedY });
  const b1 = await toPage({ x: 620, y: bedY - 9 });
  await page.mouse.move(b0.x, b0.y);
  await page.mouse.down();
  await page.mouse.move((b0.x + b1.x) / 2, (b0.y + b1.y) / 2, { steps: 4 });
  await page.mouse.move(b1.x, b1.y, { steps: 4 });
  await page.mouse.up();
  F = await furn();
  check(Math.abs(F[0].x - 620) < 1.5 && Math.abs(F[0].y - bedY) < 0.2, 'al arrastrarla se desliza por la pared sin despegarse');
  await page.keyboard.press('g');
  check((await furn())[0].rotation === 270, 'G gira el mueble 90°');
  await page.keyboard.press('Control+z');
  check((await furn())[0].rotation === 180, 'deshacer deshace el giro');

  // Medidas desde el panel, duplicar y borrar.
  await page.getByRole('tab', { name: 'Propiedades' }).click();
  await page.getByLabel('Ancho').fill('160');
  await page.getByLabel('Ancho').press('Enter');
  check((await furn())[0].width === 160, 'cambia el ancho de la cama a 160 cm');
  await page.keyboard.press('Control+d');
  F = await furn();
  const copy = (await selFurn())[0];
  check(F.length === 2 && copy && Math.abs(copy.x - F.find((f) => f.id !== copy.id).x - 20) < 0.01, 'Ctrl+D duplica el mueble');
  await page.keyboard.press('Delete');
  check((await furn()).length === 1, 'Supr borra la copia');
  await clickWorld({ x: 620, y: bedY });
  await page.getByRole('button', { name: 'Guardar en mis muebles' }).click();
  await page.waitForFunction(() => window.__reformas.useEditor.getState().myFurniture.length === 1);
  check(true, 'guarda la cama de 160 en mis muebles');
  await shot('muebles-cama');

  // Cocina en la pared de arriba: un módulo en la esquina con el tabique y otro al lado.
  const tT = await wallAt({ x: 540, y: P.a.y });
  const tV = await wallAt({ x: tabX + 160, y: P.d.y / 2 });
  const kx = tabX + 160 - tV / 2 - 30;
  const ky = P.a.y + tT / 2 + 30;
  await page.keyboard.press('m');
  await page.getByLabel('Buscar muebles').fill('');
  await page.getByRole('button', { name: 'Cocina', exact: true }).click();
  await page.getByRole('button', { name: /^Mueble bajo \d/ }).click();
  await clickWorld({ x: kx - 10, y: ky + 3 });
  await page.getByRole('button', { name: /^Fregadero/ }).click();
  await clickWorld({ x: kx - 30 - 40 - 8, y: ky + 4 });
  await page.keyboard.press('Escape');
  F = (await furn()).filter((f) => f.type !== 'cama-150');
  const mb = F.find((f) => f.type === 'mueble-bajo');
  const fr = F.find((f) => f.type === 'fregadero');
  check(mb && Math.abs(mb.x - kx) < 0.2 && Math.abs(mb.y - ky) < 0.2 && mb.rotation === 0, `el mueble bajo se encaja en la esquina (${mb && [mb.x, mb.y, mb.rotation].join(', ')}; esperado ${kx}, ${ky}, 0)`);
  check(fr && Math.abs(fr.x + fr.width / 2 - (mb.x - 30)) < 0.2 && Math.abs(fr.y + fr.depth / 2 - (ky + 30)) < 0.2, 'el fregadero se pone al lado, alineado');
  await page.keyboard.press('v');
  await shot('muebles-cocina');

  // Mis muebles y muebles del plano siguen ahí al recargar.
  const nF = (await furn()).length;
  await page.waitForFunction(() => window.__reformas.useEditor.getState().saveState === 'saved');
  await page.reload();
  await page.getByRole('heading', { name: 'Reforma Mayor, 1 2ºB' }).waitFor();
  await page.waitForFunction(() => window.__reformas.useEditor.getState().myFurniture.length === 1);
  check((await furn()).length === nF, `al recargar se conservan los muebles (${nF}) y mis muebles`);
  await page.keyboard.press('m');
  await page.getByRole('button', { name: 'Mis muebles', exact: true }).click();
  check((await page.locator('.fu-card').count()) === 1, 'el catálogo muestra mis muebles');

  // En 3D.
  await page.keyboard.press('3');
  await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
  await page.getByRole('button', { name: 'General' }).click();
  await page.waitForTimeout(1000);
  const sample = () =>
    page.evaluate(() => {
      const c = document.querySelector('.v3d-canvas');
      const t = document.createElement('canvas');
      t.width = 96;
      t.height = 96;
      const g = t.getContext('2d');
      g.drawImage(c, 0, 0, 96, 96);
      return Array.from(g.getImageData(0, 0, 96, 96).data);
    });
  const withF = await sample();
  await shot('3d-muebles');
  await page.getByRole('checkbox', { name: 'Muebles' }).uncheck();
  await page.waitForTimeout(300);
  const withoutF = await sample();
  let diff = 0;
  for (let i = 0; i < withF.length; i += 4) if (Math.abs(withF[i] - withoutF[i]) + Math.abs(withF[i + 1] - withoutF[i + 1]) + Math.abs(withF[i + 2] - withoutF[i + 2]) > 30) diff++;
  check(diff > 20, `la vista 3D dibuja los muebles (${diff} píxeles cambian al ocultarlos)`);
  await page.getByRole('checkbox', { name: 'Muebles' }).check();
  await page.getByRole('checkbox', { name: 'Muros bajos' }).check();
  await page.waitForTimeout(300);
  await shot('3d-muebles-muros-bajos');
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
  await page.waitForTimeout(300);
  await shot('3d-muebles-oscuro');
  await page.keyboard.press('2');
  await page.locator('.canvas').waitFor();
  await page.waitForTimeout(150);
  await shot('muebles-oscuro');
  await page.evaluate(() => delete document.documentElement.dataset.theme);

  // ---------------------------------------------------------------------------
  // Fase 5: detección automática en una imagen (plano sintético dibujado en el navegador, 2 px/cm)
  await page.getByRole('button', { name: /Proyectos/ }).click();
  await page.getByRole('button', { name: /Nuevo proyecto/ }).click();
  await page.getByLabel('Nombre').fill('Detección automática');
  await page.getByRole('button', { name: 'Crear y abrir' }).click();
  await page.getByRole('heading', { name: 'Detección automática' }).waitFor();
  const png = await page.evaluate(() => {
    const S = 2;
    const c = document.createElement('canvas');
    c.width = 900 * S;
    c.height = 650 * S;
    const g = c.getContext('2d');
    g.scale(S, S);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 900, 650);
    g.fillStyle = '#151515';
    const R = (x0, y0, x1, y1) => g.fillRect(x0, y0, x1 - x0, y1 - y0);
    R(50, 50, 850, 75);
    R(50, 525, 150, 550);
    R(270, 525, 850, 550);
    R(50, 50, 75, 400);
    R(50, 490, 75, 550);
    R(825, 50, 850, 120);
    R(825, 240, 850, 550);
    R(395, 75, 405, 200);
    R(395, 280, 405, 525);
    R(405, 345, 600, 355);
    R(680, 345, 825, 355);
    g.strokeStyle = '#151515';
    g.lineWidth = 0.9;
    const L = (x1, y1, x2, y2) => {
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
    };
    const A = (cx, cy, r, a0, a1) => {
      g.beginPath();
      g.arc(cx, cy, r, a0, a1);
      g.stroke();
    };
    for (const y of [526, 537.5, 549]) L(150, y, 270, y);
    for (const x of [826, 837.5, 849]) L(x, 120, x, 240);
    L(405, 200, 485, 200);
    A(405, 200, 80, 0, Math.PI / 2);
    L(600, 355, 600, 435);
    A(600, 355, 80, 0, Math.PI / 2);
    L(75, 490, 165, 490);
    A(75, 490, 90, -Math.PI / 2, 0);
    g.lineWidth = 0.6;
    g.strokeRect(110, 110, 200, 90);
    g.strokeRect(470, 120, 150, 190);
    g.strokeRect(500, 420, 160, 60);
    g.font = '600 22px sans-serif';
    g.fillText('SALÓN', 180, 330);
    g.fillText('DORMITORIO', 560, 300);
    g.fillText('BAÑO', 700, 470);
    g.font = '16px sans-serif';
    g.fillText('24,5 m²', 185, 352);
    L(50, 610, 850, 610);
    for (const x of [50, 400, 850]) L(x, 600, x, 620);
    g.fillText('8,00', 440, 605);
    return c.toDataURL('image/png');
  });
  const pngPath = join(out, 'plano-sintetico.png');
  writeFileSync(pngPath, Buffer.from(png.split(',')[1], 'base64'));
  // Proyecto nuevo, sin plano: se importa desde la tarjeta del proyecto vacío.
  {
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('region', { name: 'Empezar el plano' }).getByRole('button', { name: /Importar plano/ }).click()]);
    await fc.setFiles(pngPath);
  }
  await page.waitForFunction(() => !!window.__reformas.useEditor.getState().bgImage);
  // Escala: de x = 50 a 850 cm hay 1600 px.
  await clickWorld(await imgToWorld(100, 1200), { modifiers: ['Shift'] });
  await clickWorld(await imgToWorld(1700, 1200), { modifiers: ['Shift'] });
  await page.getByLabel('Medida real').fill('800');
  await page.getByRole('button', { name: 'Aplicar' }).click();
  await page.getByRole('button', { name: 'Detectar muros, puertas y ventanas' }).click();
  await page.waitForFunction(() => !!window.__reformas.useEditor.getState().detection, null, { timeout: 20000 });
  const det = await state(() => {
    const d = window.__reformas.useEditor.getState().detection;
    return {
      walls: d.result.walls.map((w) => ({ id: w.id, t: w.thickness, a: w.a, b: w.b })),
      kinds: d.result.openings.map((o) => o.kind).sort(),
      source: d.source,
    };
  });
  check(det.walls.length === 6, `detecta los muros de la imagen (${det.walls.length}: ${det.walls.map((w) => w.t).join(', ')} cm)`);
  check(JSON.stringify(det.kinds) === JSON.stringify(['abatible', 'abatible', 'abatible', 'ventana', 'ventana']), `y las puertas y ventanas (${det.kinds.join(', ')})`);
  await page.waitForTimeout(200);
  await shot('deteccion-revision');

  // Revisar: quitar un muro con un clic y volver a ponerlo.
  const tw = det.walls.find((w) => w.t < 18);
  // A un 20 % del muro, lejos de su puerta.
  const twMid = { x: tw.a.x + (tw.b.x - tw.a.x) * 0.2, y: tw.a.y + (tw.b.y - tw.a.y) * 0.2 };
  await clickWorld(twMid);
  check((await state(() => window.__reformas.useEditor.getState().detection.excluded)).join() === tw.id, 'un clic quita un muro detectado');
  await shot('deteccion-quitado');
  await clickWorld(twMid);
  check((await state(() => window.__reformas.useEditor.getState().detection.excluded.length)) === 0, 'otro clic lo vuelve a poner');

  // Pasar al plano: las estancias salen solas; deshacer lo quita todo de una vez.
  await page.getByRole('button', { name: 'Pasar al plano' }).click();
  const after5 = await state(() => {
    const { useEditor, detectRooms } = window.__reformas;
    const p = useEditor.getState().doc.plan;
    return { walls: Object.keys(p.walls).length, openings: Object.keys(p.openings).length, rooms: detectRooms(p).rooms.length };
  });
  check(after5.openings === 5 && after5.rooms === 3, `pasa al plano (${after5.walls} muros, ${after5.openings} huecos, ${after5.rooms} estancias)`);
  await page.waitForTimeout(150);
  await shot('deteccion-plano');
  await page.keyboard.press('Control+z');
  check((await counts()).walls === 0, 'deshacer quita lo detectado de una vez');
  await page.keyboard.press('Control+y');

  // PDF vectorial: el mismo plano en SVG, impreso a PDF por el navegador (muros rellenos, arcos,
  // líneas de ventana, cotas, muebles y textos).
  const walls5 = [
    [50, 50, 850, 75],
    [50, 525, 150, 550],
    [270, 525, 850, 550],
    [50, 50, 75, 400],
    [50, 490, 75, 550],
    [825, 50, 850, 120],
    [825, 240, 850, 550],
    [395, 75, 405, 200],
    [395, 280, 405, 525],
    [405, 345, 600, 355],
    [680, 345, 825, 355],
  ];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="650" viewBox="0 0 900 650">
    ${walls5.map(([x0, y0, x1, y1]) => `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="#202020"/>`).join('')}
    <g stroke="#202020" stroke-width="0.9" fill="none">
      ${[526, 537.5, 549].map((y) => `<line x1="150" y1="${y}" x2="270" y2="${y}"/>`).join('')}
      ${[826, 837.5, 849].map((x) => `<line x1="${x}" y1="120" x2="${x}" y2="240"/>`).join('')}
      <line x1="405" y1="200" x2="485" y2="200"/><path d="M485 200 A80 80 0 0 1 405 280"/>
      <line x1="600" y1="355" x2="600" y2="435"/><path d="M680 355 A80 80 0 0 1 600 435"/>
      <line x1="75" y1="490" x2="165" y2="490"/><path d="M75 400 A90 90 0 0 1 165 490"/>
      <rect x="110" y="110" width="200" height="90" stroke-width="0.6"/><rect x="470" y="120" width="150" height="190" stroke-width="0.6"/>
      <line x1="50" y1="610" x2="850" y2="610"/><line x1="50" y1="600" x2="50" y2="620"/><line x1="850" y1="600" x2="850" y2="620"/>
    </g>
    <text x="180" y="330" font-size="22" font-family="sans-serif">SALÓN</text><text x="440" y="605" font-size="16" font-family="sans-serif">8,00</text>
  </svg>`;
  const maker = await browser.newPage();
  await maker.setContent(`<!doctype html><html><head><style>html,body{margin:0}svg{display:block}</style></head><body>${svg}</body></html>`);
  const pdfPath = join(out, 'plano-sintetico.pdf');
  writeFileSync(pdfPath, await maker.pdf({ width: '900px', height: '650px', margin: { top: 0, right: 0, bottom: 0, left: 0 }, printBackground: true, pageRanges: '1' }));
  await maker.close();
  await page.getByRole('tab', { name: 'Plano de fondo' }).click();
  await page.locator('[data-testid="bg-file"]').setInputFiles(pdfPath);
  await page.waitForFunction(() => window.__reformas.useEditor.getState().bgImage?.source.endsWith('.pdf'), null, { timeout: 20000 });
  check(!!(await state(() => window.__reformas.useEditor.getState().bgImage.vector)), 'del PDF vectorial se guardan también sus líneas');
  const k5 = await state(() => window.__reformas.useEditor.getState().bgImage.widthPx / 900);
  await clickWorld(await imgToWorld(100 * k5, 630 * k5), { modifiers: ['Shift'] });
  await clickWorld(await imgToWorld(800 * k5, 630 * k5), { modifiers: ['Shift'] });
  await page.getByLabel('Medida real').fill('700');
  await page.getByRole('button', { name: 'Aplicar' }).click();
  await page.getByRole('button', { name: 'Detectar muros, puertas y ventanas' }).click();
  await page.waitForFunction(() => !!window.__reformas.useEditor.getState().detection, null, { timeout: 20000 });
  const detP = await state(() => {
    const d = window.__reformas.useEditor.getState().detection;
    return { source: d.source, walls: d.result.walls.map((w) => w.thickness), kinds: d.result.openings.map((o) => o.kind).sort() };
  });
  check(detP.source === 'lineas' && detP.walls.length === 6, `detecta con las líneas del PDF (${detP.walls.length} muros: ${detP.walls.join(', ')} cm)`);
  check(JSON.stringify(detP.kinds) === JSON.stringify(['abatible', 'abatible', 'abatible', 'ventana', 'ventana']), `y sus puertas y ventanas (${detP.kinds.join(', ')})`);
  // Lo detectado cae sobre el dibujo del PDF: el eje del muro de arriba está a 62,5 cm del borde de la hoja.
  const topWant = await imgToWorld(450 * k5, 62.5 * k5);
  const topGot = await state(() => {
    const ws = window.__reformas.useEditor.getState().detection.result.walls.filter((w) => Math.abs(w.a.y - w.b.y) < 0.5);
    return Math.min(...ws.map((w) => w.a.y));
  });
  check(Math.abs(topGot - topWant.y) < 1.5, `lo detectado coincide con el PDF de fondo (eje a ${(topGot - topWant.y).toFixed(2)} cm)`);
  await shot('deteccion-pdf');
  await page.getByRole('radio', { name: /Sustituir/ }).check();
  await page.getByRole('button', { name: 'Pasar al plano' }).click();
  const afterP = await state(() => {
    const { useEditor, detectRooms } = window.__reformas;
    const p = useEditor.getState().doc.plan;
    return { openings: Object.keys(p.openings).length, rooms: detectRooms(p).rooms.length };
  });
  check(afterP.openings === 5 && afterP.rooms === 3, `sustituye lo dibujado por lo del PDF (${afterP.openings} huecos, ${afterP.rooms} estancias)`);

  // DXF: el mismo plano en milímetros (y hacia arriba), por capas: muros en contorno, carpintería con
  // las puertas como bloque (girado, reflejado y escalado), muebles, cotas y textos.
  const dx = (x) => Math.round(x * 10 * 100) / 100;
  const dy = (y) => Math.round((650 - y) * 10 * 100) / 100;
  const ents = [];
  const E = (...p) => ents.push(p.join('\n'));
  const rect = (layer, x0, y0, x1, y1) => E(0, 'LWPOLYLINE', 8, layer, 90, 4, 70, 1, 10, dx(x0), 20, dy(y0), 10, dx(x1), 20, dy(y0), 10, dx(x1), 20, dy(y1), 10, dx(x0), 20, dy(y1));
  const ln = (layer, x1, y1, x2, y2) => E(0, 'LINE', 8, layer, 10, dx(x1), 20, dy(y1), 11, dx(x2), 21, dy(y2));
  for (const [x0, y0, x1, y1] of walls5) rect('MUROS', x0, y0, x1, y1);
  E(0, 'HATCH', 8, 'MUROS', 2, 'SOLID', 70, 1, 91, 1, 92, 1, 93, 4, 10, 500, 20, 6000, 10, 8500, 20, 6000, 10, 8500, 20, 5750, 10, 500, 20, 5750);
  for (const y of [526, 537.5, 549]) ln('CARPINTERIA', 150, y, 270, y);
  for (const x of [826, 837.5, 849]) ln('CARPINTERIA', x, 120, x, 240);
  // Bloque de puerta de 800 mm: hoja hacia +x y arco hasta +y.
  E(0, 'INSERT', 8, 'CARPINTERIA', 2, 'PUERTA', 10, dx(405), 20, dy(200), 41, 1, 42, -1);
  E(0, 'INSERT', 8, 'CARPINTERIA', 2, 'PUERTA', 10, dx(600), 20, dy(355), 50, 270);
  E(0, 'INSERT', 8, 'CARPINTERIA', 2, 'PUERTA', 10, dx(75), 20, dy(490), 41, 1.125, 42, 1.125);
  rect('MOBILIARIO', 110, 110, 310, 200);
  rect('MOBILIARIO', 470, 120, 620, 310);
  ln('COTAS', 50, 610, 850, 610);
  E(0, 'TEXT', 8, 'TEXTOS', 10, dx(180), 20, dy(330), 40, 220, 1, 'SALÓN');
  const dxfText = [
    [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC'].join('\n'),
    [0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', ...['0', 'MUROS', 'CARPINTERIA', 'MOBILIARIO', 'COTAS', 'TEXTOS'].flatMap((n) => [0, 'LAYER', 2, n, 70, 0, 62, 7]), 0, 'ENDTAB', 0, 'ENDSEC'].join('\n'),
    [0, 'SECTION', 2, 'BLOCKS', 0, 'BLOCK', 8, 0, 2, 'PUERTA', 70, 0, 10, 0, 20, 0, 0, 'LINE', 8, 0, 10, 0, 20, 0, 11, 800, 21, 0, 0, 'ARC', 8, 0, 10, 0, 20, 0, 40, 800, 50, 0, 51, 90, 0, 'ENDBLK', 0, 'ENDSEC'].join('\n'),
    [0, 'SECTION', 2, 'ENTITIES', ...ents, 0, 'ENDSEC', 0, 'EOF'].join('\n'),
  ].join('\n');
  const dxfPath = join(out, 'plano-sintetico.dxf');
  writeFileSync(dxfPath, dxfText, 'latin1');
  await page.getByRole('tab', { name: 'Plano de fondo' }).click();
  await page.locator('[data-testid="bg-file"]').setInputFiles(dxfPath);
  await page.getByRole('dialog', { name: 'Importar DXF' }).waitFor();
  const layerState = async (name) => [await page.getByLabel(`Ver la capa ${name}`).isChecked(), await page.getByLabel(`La capa ${name} tiene muros`).isChecked()];
  const ls = { m: await layerState('MUROS'), c: await layerState('CARPINTERIA'), f: await layerState('MOBILIARIO'), q: await layerState('COTAS') };
  check(
    ls.m.join() === 'true,true' && ls.c.join() === 'true,false' && !ls.f[0] && !ls.q[0],
    'el DXF propone las capas: muros, carpintería solo para ver, sin muebles ni cotas',
  );
  const sizeText = await page.getByTestId('dxf-size').textContent();
  check(/^8([,.]0+)? × 5([,.]0+)? m$/.test(sizeText.trim()), `y su tamaño con las unidades del fichero (${sizeText})`);
  await shot('dxf-capas');
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  await page.waitForFunction(() => window.__reformas.useEditor.getState().bgImage?.source.endsWith('.dxf'), null, { timeout: 20000 });
  const bgD = await state(() => {
    const s = window.__reformas.useEditor.getState();
    return { cal: s.doc.bg.calibrated, cmpp: s.doc.bg.cmPerPx, tool: s.tool, kind: s.bgImage.vector ? 'si' : 'no' };
  });
  check(bgD.cal && Math.abs(bgD.cmpp - 0.5) < 1e-9 && bgD.tool === 'select' && bgD.kind === 'si', `el DXF trae la escala (1 px = ${bgD.cmpp} cm), sin calibrar`);
  await page.getByRole('button', { name: 'Detectar muros, puertas y ventanas' }).click();
  await page.waitForFunction(() => !!window.__reformas.useEditor.getState().detection, null, { timeout: 20000 });
  const detD = await state(() => {
    const d = window.__reformas.useEditor.getState().detection;
    const ws = d.result.walls;
    const h = ws.filter((w) => Math.abs(w.a.y - w.b.y) < 0.5 && w.thickness > 20).map((w) => w.a.y);
    const v = ws.filter((w) => Math.abs(w.a.x - w.b.x) < 0.5 && w.thickness > 20).map((w) => w.a.x);
    return {
      source: d.source,
      walls: ws.map((w) => w.thickness),
      kinds: d.result.openings.map((o) => o.kind).sort(),
      dy: Math.max(...h) - Math.min(...h),
      dx: Math.max(...v) - Math.min(...v),
    };
  });
  check(detD.source === 'lineas' && detD.walls.length === 6, `detecta con las líneas del DXF (${detD.walls.length} muros: ${detD.walls.join(', ')} cm)`);
  check(JSON.stringify(detD.kinds) === JSON.stringify(['abatible', 'abatible', 'abatible', 'ventana', 'ventana']), `y sus puertas y ventanas (${detD.kinds.join(', ')})`);
  check(Math.abs(detD.dx - 775) < 1 && Math.abs(detD.dy - 475) < 1, `con las medidas reales sin calibrar (ejes a ${detD.dx} × ${detD.dy} cm)`);
  await page.waitForTimeout(200);
  await shot('deteccion-dxf');
  await page.getByRole('radio', { name: /Sustituir/ }).check();
  await page.getByRole('button', { name: 'Pasar al plano' }).click();
  const afterD = await state(() => {
    const { useEditor, detectRooms } = window.__reformas;
    const p = useEditor.getState().doc.plan;
    return { openings: Object.keys(p.openings).length, rooms: detectRooms(p).rooms.length };
  });
  check(afterD.openings === 5 && afterD.rooms === 3, `pasa al plano lo del DXF (${afterD.openings} huecos, ${afterD.rooms} estancias)`);

  // Superficies en el plano: la útil es la suma de las estancias (sin muros); la construida, con los
  // muros de fuera hasta su cara exterior: 8 × 5 m. Un clic abre Superficies y E las oculta.
  const m2Of = async (id) => Number((await page.getByTestId(id).textContent()).match(/([\d.,]+)/)[1].replace(/\./g, '').replace(',', '.'));
  const utilM2 = await m2Of('area-util');
  const builtM2 = await m2Of('area-built');
  const sumM2 = await state(() => {
    const { useEditor, detectRooms } = window.__reformas;
    return detectRooms(useEditor.getState().doc.plan).rooms.filter((r) => r.use !== 'exterior').reduce((a, r) => a + r.area, 0);
  });
  check(Math.abs(utilM2 - sumM2) < 0.006, `el plano muestra la superficie útil, sin los muros (${utilM2} m²)`);
  check(Math.abs(builtM2 - 40) < 0.006, `y la construida, con los muros (${builtM2} m²; esperado 40)`);
  await page.waitForTimeout(150);
  await shot('superficie-util');
  await page.getByTestId('area-badge').click();
  check((await state(() => window.__reformas.useEditor.getState().panel)) === 'surfaces', 'un clic en ella abre Superficies');
  await page.locator('.canvas').focus();
  await page.keyboard.press('e');
  check((await page.getByTestId('area-badge').count()) === 0, 'se oculta con las estancias (E)');
  await page.keyboard.press('e');

  // Puerta doble en la fachada de abajo: sale exterior (acristalada) sola; desde Selección pasa a interior.
  const facade = await state(() => {
    const p = window.__reformas.useEditor.getState().doc.plan;
    const pos = (id) => p.nodes[id];
    const hs = Object.values(p.walls).filter((w) => w.thickness >= 20 && Math.abs(pos(w.a).y - pos(w.b).y) < 0.5);
    const maxY = Math.max(...hs.map((w) => pos(w.a).y));
    const w = hs.filter((x) => Math.abs(pos(x.a).y - maxY) < 0.5).sort((a, b) => Math.max(pos(b.a).x, pos(b.b).x) - Math.max(pos(a.a).x, pos(a.b).x))[0];
    return { x: (pos(w.a).x + pos(w.b).x) / 2, y: maxY - 3 };
  });
  await page.keyboard.press('p');
  await page.getByLabel('Tipo de puerta').selectOption({ label: 'Abatible doble' });
  const opsBefore = await state(() => Object.keys(window.__reformas.useEditor.getState().doc.plan.openings));
  await clickWorld(facade);
  const dbl = await page.evaluate((before) => {
    const ops = window.__reformas.useEditor.getState().doc.plan.openings;
    const o = Object.values(ops).find((x) => !before.includes(x.id));
    return o && { id: o.id, kind: o.kind, width: o.width, head: o.head, exterior: !!o.exterior };
  }, opsBefore);
  check(dbl && dbl.kind === 'doble' && dbl.width === 125 && dbl.head === 215 && dbl.exterior, `en la fachada, la puerta doble sale exterior (${JSON.stringify(dbl)})`);
  const bar = await page.locator('.options-bar').boundingBox();
  check(bar.height < 70, `la barra de opciones cabe en una línea (${Math.round(bar.height)} px)`);
  await page.waitForTimeout(150);
  await shot('puerta-doble');
  await page.keyboard.press('v');
  await clickWorld({ x: facade.x, y: facade.y + 3 });
  await page.getByRole('group', { name: 'Puerta doble' }).getByRole('button', { name: 'Interior' }).click();
  const dblInt = await page.evaluate((id) => window.__reformas.useEditor.getState().doc.plan.openings[id], dbl.id);
  check(dblInt.kind === 'doble' && !dblInt.exterior && dblInt.head === 210, 'desde Selección se cambia a puerta doble de interior (dintel 210)');
  await page.keyboard.press('Control+z');
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  await shot('puerta-doble-3d');
  await page.getByRole('button', { name: '2D', exact: true }).click();

  // ---------------------------------------------------------------------------
  // Fase 6: acabados de una estancia (suelo, pintura y alicatado), en el panel y en 3D.
  const big = await state(() => {
    const { useEditor, detectRooms } = window.__reformas;
    const r = detectRooms(useEditor.getState().doc.plan).rooms.sort((a, b) => b.area - a.area)[0];
    return r.labelAt;
  });
  await clickWorld({ x: big.x, y: big.y + 40 });
  await page.getByRole('tab', { name: 'Propiedades' }).click();
  await page.getByLabel('Suelo', { exact: true }).selectOption('tarima');
  await page.getByRole('radiogroup', { name: 'Pintura' }).getByRole('radio', { name: 'Verde salvia' }).click();
  await page.getByLabel('Alicatado', { exact: true }).selectOption('120');
  await page.getByRole('radiogroup', { name: 'Color del techo' }).getByRole('radio', { name: 'Azul niebla' }).click();
  const fin = await state(() => {
    const { useEditor, detectRooms } = window.__reformas;
    const r = detectRooms(useEditor.getState().doc.plan).rooms.sort((a, b) => b.area - a.area)[0];
    return r.finish;
  });
  check(fin && fin.floor === 'tarima' && fin.paint && fin.tile === 120 && fin.ceilingColor === '#cbd6df', `se ponen los acabados de la estancia, con el techo pintado (${JSON.stringify(fin)})`);
  const finStats = (await page.locator('.finish-editor .room-stats').innerText()).replace(/\s+/g, ' ');
  check(/Suelo .*m² Pintura .*m² Pintura \(techo\) .*m² Alicatado .*m²/.test(finStats), `y sus medidas (${finStats})`);
  await page.waitForTimeout(150);
  await shot('acabados');
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  await shot('acabados-3d');
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await page.keyboard.press('Delete');
  const keep = await state(() => {
    const { useEditor, detectRooms } = window.__reformas;
    const r = detectRooms(useEditor.getState().doc.plan).rooms.sort((a, b) => b.area - a.area)[0];
    return !!r.finish;
  });
  check(keep, 'Supr quita el nombre pero no los acabados');

  // ---------------------------------------------------------------------------
  // Fase 6: instalaciones. Un interruptor se pega a la cara del muro; una luz va donde se pone.
  const edge = await state(() => {
    const { useEditor, detectRooms } = window.__reformas;
    const r = detectRooms(useEditor.getState().doc.plan).rooms.sort((a, b) => b.area - a.area)[0];
    const q = r.inner;
    let best = null;
    for (let i = 0; i < q.length; i++) {
      const a = q[i];
      const b = q[(i + 1) % q.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (!best || len > best.len) best = { a, b, len };
    }
    const cx = q.reduce((s, p) => s + p.x, 0) / q.length;
    const cy = q.reduce((s, p) => s + p.y, 0) / q.length;
    const u = { x: (best.b.x - best.a.x) / best.len, y: (best.b.y - best.a.y) / best.len };
    let n = { x: -u.y, y: u.x };
    const m = { x: best.a.x + u.x * best.len * 0.3, y: best.a.y + u.y * best.len * 0.3 };
    if ((cx - m.x) * n.x + (cy - m.y) * n.y < 0) n = { x: -n.x, y: -n.y };
    return { m, n, center: r.labelAt };
  });
  await page.keyboard.press('i');
  const catalog = page.locator('.side-body');
  check(
    (await page.getByRole('tab', { name: 'Catálogo' }).getAttribute('aria-selected')) === 'true' &&
      (await page.getByRole('group', { name: 'Qué colocar' }).getByRole('button', { name: 'Instalaciones' }).getAttribute('aria-pressed')) === 'true',
    'la tecla I abre el Catálogo, en Instalaciones',
  );
  await catalog.getByRole('button', { name: 'Interruptor', exact: true }).click();
  check((await page.locator('.options-bar .options-kind').textContent()) === 'Interruptor', 'la barra dice la instalación elegida en el Catálogo');
  await shot('catalogo-instalaciones');
  const near = { x: edge.m.x + edge.n.x * 18, y: edge.m.y + edge.n.y * 18 };
  const nearPage = await toPage(near);
  await page.mouse.move(nearPage.x, nearPage.y);
  check((await page.locator('.fx-ghost').count()) === 1, 'la herramienta de instalaciones enseña el símbolo bajo el cursor');
  await clickWorld(near);
  const fixtures = () => state(() => Object.values(window.__reformas.useEditor.getState().doc.plan.fixtures));
  let FX = await fixtures();
  const sw = FX[0];
  const off = sw ? (sw.x - edge.m.x) * edge.n.x + (sw.y - edge.m.y) * edge.n.y : NaN;
  const facing = sw ? Math.cos((sw.rotation * Math.PI) / 180) * edge.n.x + Math.sin((sw.rotation * Math.PI) / 180) * edge.n.y : NaN;
  check(FX.length === 1 && sw.kind === 'interruptor' && sw.height === 110 && Math.abs(off) < 0.6 && facing > 0.99, `el interruptor se pega a la cara del muro, mirando a la estancia (a ${off.toFixed(2)} cm)`);
  await catalog.getByRole('button', { name: 'Punto de luz en techo', exact: true }).click();
  await clickWorld(edge.center);
  await catalog.getByRole('button', { name: 'Enchufe doble', exact: true }).click();
  await clickWorld({ x: near.x + (edge.n.y || 0) * 80, y: near.y - (edge.n.x || 0) * 80 });
  FX = await fixtures();
  check(FX.length === 3 && FX.some((f) => f.kind === 'luz-techo' && Math.hypot(f.x - edge.center.x, f.y - edge.center.y) < 1), 'la luz de techo va donde se hace clic');
  await page.keyboard.press('v');
  await clickWorld({ x: sw.x + edge.n.x * 8, y: sw.y + edge.n.y * 8 });
  await page.getByRole('tab', { name: 'Propiedades' }).click();
  await page.getByLabel('Altura desde el suelo').fill('120');
  await page.getByLabel('Altura desde el suelo').press('Enter');
  FX = await fixtures();
  check(FX.find((f) => f.id === sw.id)?.height === 120, 'se cambia la altura del interruptor desde el panel');
  await page.waitForTimeout(150);
  await shot('instalaciones');
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  await shot('instalaciones-3d');
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await page.keyboard.press('Delete');
  FX = await fixtures();
  check(FX.length === 2 && !FX.some((f) => f.id === sw.id), 'Supr borra la instalación seleccionada');

  // ---------------------------------------------------------------------------
  // Fase 6: mediciones y presupuesto (en Medidas).
  await page.getByRole('tab', { name: 'Medidas' }).click();
  await page.getByRole('button', { name: 'Mediciones y presupuesto…' }).click();
  let dlg = page.getByRole('dialog', { name: 'Mediciones y presupuesto' });
  await dlg.locator('.budget-table').waitFor();
  const rowsText = (await dlg.locator('.budget-table tbody th[scope="row"]').allTextContents()).join(' | ');
  check(/Solado de tarima o parquet/.test(rowsText) && /Pintura plástica en paredes/.test(rowsText) && /Enchufe doble/.test(rowsText) && /Punto de luz en techo/.test(rowsText), `el presupuesto mide suelos, pintura e instalaciones (${rowsText})`);
  const floorRow = dlg.locator('tr', { has: page.getByRole('rowheader', { name: 'Solado de tarima o parquet' }) });
  const floorQty = Number((await floorRow.getByLabel('Medición de Solado de tarima o parquet').inputValue()).replace(',', '.'));
  await floorRow.getByLabel('Precio de Solado de tarima o parquet').fill('40');
  await floorRow.getByLabel('Precio de Solado de tarima o parquet').press('Enter');
  const floorAmount = (await floorRow.locator('.budget-amount').innerText()).replace(/\s/g, ' ');
  check(floorAmount.replace(/[^\d,]/g, '') === (Math.round(floorQty * 40 * 100) / 100).toFixed(2).replace('.', ','), `precio × medición (${floorQty} m² × 40 € = ${floorAmount})`);
  await dlg.getByRole('button', { name: 'Añadir partida' }).click();
  await dlg.getByLabel('Concepto').fill('Limpieza final');
  await dlg.getByLabel('Concepto').press('Enter');
  await dlg.getByLabel('Precio de Limpieza final').fill('150');
  await dlg.getByLabel('Precio de Limpieza final').press('Enter');
  await dlg.getByLabel('IVA (%)').fill('21');
  await dlg.getByLabel('IVA (%)').press('Enter');
  const expected = Math.round((floorQty * 40 + 150) * 1.21 * 100) / 100;
  const totalText = await dlg.getByTestId('budget-total').innerText();
  check(totalText.replace(/[^\d,]/g, '').replace(',', '.') === expected.toFixed(2), `total con la partida a mano y el IVA (${totalText})`);
  await dlg.locator('.budget-wrap').evaluate((e) => (e.scrollTop = 0));
  await page.waitForTimeout(150);
  await shot('presupuesto');
  await dlg.locator('.budget-wrap').evaluate((e) => (e.scrollTop = e.scrollHeight));
  await page.waitForTimeout(100);
  await shot('presupuesto-total');
  const [download] = await Promise.all([page.waitForEvent('download'), dlg.getByRole('button', { name: 'Exportar CSV' }).click()]);
  const csvPath = join(out, 'presupuesto.csv');
  await download.saveAs(csvPath);
  const csv = (await import('node:fs')).readFileSync(csvPath, 'utf8');
  check(download.suggestedFilename().endsWith('Presupuesto.csv') && csv.includes('Limpieza final;1;ud;150;150') && csv.includes(';Total;;;;' + String(expected).replace('.', ',')), `exporta el presupuesto en CSV (${download.suggestedFilename()})`);
  await dlg.getByRole('button', { name: 'Cerrar' }).click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Mediciones y presupuesto…' }).click();
  dlg = page.getByRole('dialog', { name: 'Mediciones y presupuesto' });
  await dlg.locator('.budget-table').waitFor();
  check((await dlg.getByTestId('budget-total').innerText()) === totalText, 'al volver a abrirlo conserva precios, partidas e IVA');
  await dlg.getByRole('button', { name: 'Cerrar' }).click();
  await page.waitForTimeout(600);
  {
    await page.getByRole('button', { name: 'Exportar' }).click();
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Presupuesto (CSV)' }).click()]);
    const p = join(out, 'presupuesto-menu.csv');
    await d.saveAs(p);
    check((await import('node:fs')).readFileSync(p, 'utf8') === csv, 'Exportar › Presupuesto descarga el mismo CSV sin abrir el presupuesto');
  }

  // ---------------------------------------------------------------------------
  // Fase 6: comprobaciones. Con un mínimo de 100 cm, las puertas abatibles salen estrechas.
  await page.getByRole('checkbox', { name: 'Avisos' }).check();
  const card = page.getByRole('region', { name: 'Avisos' });
  await card.waitFor();
  check(true, 'la casilla Avisos, junto a Cotas y Estancias, enseña los avisos');
  await card.getByRole('button', { name: 'Ajustes' }).click();
  const rulesDlg = page.getByRole('dialog', { name: 'Ajustes de los avisos' });
  await rulesDlg.getByLabel('Puerta, hueco mínimo').fill('100');
  await rulesDlg.getByLabel('Puerta, hueco mínimo').press('Enter');
  await rulesDlg.getByRole('button', { name: 'Cerrar' }).click();
  const narrow = await state(() => Object.values(window.__reformas.useEditor.getState().doc.plan.openings).filter((o) => o.kind === 'abatible' && o.width < 100).length);
  const items = card.getByRole('listitem').filter({ hasText: 'Puerta estrecha' });
  check(narrow > 0 && (await items.count()) === narrow, `avisa de las puertas estrechas (${await card.getByTestId('checks-count').innerText()})`);
  check((await page.locator('.check-mark').count()) >= narrow, 'y las marca en el plano');
  await items.first().getByRole('button').click();
  const selOp = await state(() => window.__reformas.useEditor.getState().selection.openings.length);
  check(selOp === 1, 'un clic en el aviso selecciona la puerta');
  await page.waitForTimeout(150);
  await shot('comprobaciones');
  await card.getByRole('button', { name: 'Ajustes' }).click();
  await rulesDlg.getByRole('button', { name: 'Valores por defecto' }).click();
  await rulesDlg.getByRole('button', { name: 'Cerrar' }).click();
  check((await items.count()) === 0, 'con los valores por defecto ya no salen');
  await page.keyboard.press('a');
  check((await card.count()) === 0 && !(await page.getByRole('checkbox', { name: 'Avisos' }).isChecked()), 'A oculta las comprobaciones y desmarca la casilla');

  // ---------------------------------------------------------------------------
  // Fase 6: exportar el plano a escala (imprimir o PDF, y PNG).
  await page.keyboard.press('Control+p');
  const exp = page.getByRole('dialog', { name: 'Plano a escala' });
  const prev = exp.getByTestId('sheet-preview');
  await prev.waitFor({ timeout: 15000 });
  const alt = await prev.getAttribute('alt');
  check(/A4 horizontal a 1:50$/.test(alt ?? ''), `Ctrl+P abre la exportación con la mayor escala que cabe (${alt})`);
  await exp.getByLabel('Escala').selectOption('25');
  check(await exp.getByRole('alert').isVisible(), `avisa si a esa escala no cabe (${(await exp.getByRole('alert').innerText()).trim()})`);
  await exp.getByLabel('Hoja').selectOption('A3');
  await page.waitForFunction(() => /A3 .* a 1:25$/.test(document.querySelector('[data-testid="sheet-preview"]')?.getAttribute('alt') ?? ''));
  await exp.getByLabel('Escala').selectOption('0');
  await exp.getByLabel('Hoja').selectOption('A4');
  await page.waitForFunction(() => /A4 horizontal a 1:50$/.test(document.querySelector('[data-testid="sheet-preview"]')?.getAttribute('alt') ?? ''));
  await page.waitForTimeout(200);
  // La vista previa lleva los colores de las capas (sin su CSS, el plano sale en negro).
  const dark = await page.evaluate(async () => {
    const img = document.querySelector('[data-testid="sheet-preview"]');
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 300;
    c.height = Math.round((300 * img.naturalHeight) / img.naturalWidth);
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 120) n++;
    return n / (d.length / 4);
  });
  check(dark < 0.12, `la vista previa sale con sus colores (${Math.round(dark * 100)} % de píxeles oscuros)`);
  await shot('exportar');
  const [sheetDl] = await Promise.all([page.waitForEvent('download'), exp.getByRole('button', { name: 'Descargar PNG' }).click()]);
  const sheetPath = join(out, 'plano-exportado.png');
  await sheetDl.saveAs(sheetPath);
  const sheetHead = (await import('node:fs')).readFileSync(sheetPath);
  const sheetW = sheetHead.readUInt32BE(16);
  const sheetH = sheetHead.readUInt32BE(20);
  check(sheetHead.toString('latin1', 1, 4) === 'PNG' && sheetW === 1754 && sheetH === 1240 && sheetDl.suggestedFilename().endsWith('1-50.png'), `descarga la hoja en PNG a 150 ppp (${sheetW} × ${sheetH}, ${sheetDl.suggestedFilename()})`);
  await exp.getByRole('button', { name: 'Imprimir o guardar en PDF' }).click();
  const frameSvg = await page.waitForFunction(() => {
    const f = [...document.querySelectorAll('iframe')].find((x) => x.contentDocument?.querySelector('svg.sheet'));
    const svg = f?.contentDocument?.querySelector('svg.sheet');
    return svg ? `${svg.getAttribute('width')} × ${svg.getAttribute('height')}, @page ${/@page\{size:([^;]+);/.exec(f.contentDocument.documentElement.outerHTML)?.[1]}` : null;
  });
  check(/^297mm × 210mm, @page 297mm 210mm$/.test(await frameSvg.jsonValue()), `imprime la hoja a tamaño real (${await frameSvg.jsonValue()})`);
  await exp.getByRole('button', { name: 'Cerrar' }).click();

  // ---------------------------------------------------------------------------
  // Mueble bajo de esquina: en L, y reflejado solo cuando la esquina queda a la derecha.
  const corners = await state(() => {
    const { useEditor, detectRooms } = window.__reformas;
    const r = detectRooms(useEditor.getState().doc.plan).rooms.sort((a, b) => b.area - a.area)[0];
    const xs = r.inner.map((p) => p.x);
    const ys = r.inner.map((p) => p.y);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
  await page.keyboard.press('f');
  await page.keyboard.press('m');
  await page.getByLabel('Buscar muebles').fill('esquina');
  await page.getByRole('button', { name: /^Mueble bajo de esquina/ }).click();
  await clickWorld({ x: corners.x0 + 48, y: corners.y0 + 47 });
  await clickWorld({ x: corners.x1 - 48, y: corners.y0 + 47 });
  await page.keyboard.press('Escape');
  const cornerUnits = (await state(() => Object.values(window.__reformas.useEditor.getState().doc.plan.furniture)))
    .filter((f) => f.type === 'esquina-baja')
    .sort((a, b) => a.x - b.x);
  check(
    cornerUnits.length === 2 &&
      Math.abs(cornerUnits[0].x - (corners.x0 + 45)) < 0.2 &&
      Math.abs(cornerUnits[0].y - (corners.y0 + 45)) < 0.2 &&
      !cornerUnits[0].mirror &&
      Math.abs(cornerUnits[1].x - (corners.x1 - 45)) < 0.2 &&
      cornerUnits[1].mirror,
    `el mueble de esquina encaja en el rincón y se refleja en la esquina derecha (${cornerUnits.map((f) => `${f.x},${f.y}${f.mirror ? ' reflejado' : ''}`).join(' · ')})`,
  );

  // Despensa: columna y extraíble entre los rinconeros, y estantería en L en el rincón de abajo.
  await page.keyboard.press('m');
  await page.getByLabel('Buscar muebles').fill('despensa');
  check((await page.locator('.fu-card .fu-name').allTextContents()).filter((t) => /despensa/i.test(t)).length === 4, 'el catálogo trae cuatro muebles de despensa');
  await page.getByRole('button', { name: /^Columna despensa/ }).click();
  await clickWorld({ x: corners.x0 + 90 + 33, y: corners.y0 + 32 });
  await page.getByRole('button', { name: /^Despensa extraíble/ }).click();
  await clickWorld({ x: corners.x0 + 150 + 18, y: corners.y0 + 32 });
  await page.getByRole('button', { name: /^Estantería de despensa en esquina/ }).click();
  await clickWorld({ x: corners.x1 - 58, y: corners.y1 - 57 });
  await page.keyboard.press('Escape');
  const pantry = Object.fromEntries(
    (await state(() => Object.values(window.__reformas.useEditor.getState().doc.plan.furniture))).map((f) => [f.type, f]),
  );
  const col = pantry['columna-despensa'];
  const ext = pantry['despensa-extraible'];
  const ell = pantry['esquina-despensa'];
  check(
    col && ext && ell &&
      Math.abs(col.x - (corners.x0 + 120)) < 0.2 &&
      Math.abs(ext.x - (corners.x0 + 165)) < 0.2 &&
      Math.abs(ell.x - (corners.x1 - 60)) < 0.2 &&
      Math.abs(ell.y - (corners.y1 - 60)) < 0.2,
    `coloca la despensa junto a los muebles y la estantería en el rincón (${[col, ext, ell].map((f) => f && `${f.x},${f.y} ${f.rotation}°${f.mirror ? ' reflejado' : ''}`).join(' · ')})`,
  );

  // Estanterías de cocina, con y sin menaje: la de pared se cuelga encima del rinconero de la derecha, a
  // la altura de los muebles altos, y la de pie se pone contra la pared de la izquierda. Al terminar se
  // quitan, para no estorbar en lo que sigue.
  await page.keyboard.press('m');
  await page.getByLabel('Buscar muebles').fill('estantería de cocina');
  const shelfNames = await page.locator('.fu-card .fu-name').allTextContents();
  await page.getByLabel('Buscar muebles').fill('menaje');
  const wareNames = await page.locator('.fu-card .fu-name').allTextContents();
  check(
    shelfNames.length === 4 && wareNames.length === 3 && wareNames.every((n) => n.endsWith(' con menaje')),
    `el catálogo trae estanterías de cocina, vacías y con menaje (${[...shelfNames, ...wareNames.filter((n) => !shelfNames.includes(n))].join(', ')})`,
  );
  await page.getByRole('button', { name: /^Estantería de cocina de pared con menaje/ }).click();
  await clickWorld({ x: corners.x1 - 45, y: corners.y0 + 10 });
  await page.getByRole('button', { name: /^Estantería de cocina de pie con menaje/ }).click();
  await clickWorld({ x: corners.x0 + 22, y: corners.y0 + 160 });
  await page.keyboard.press('Escape');
  const shelvesK = (await furn()).filter((f) => f.type.startsWith('estanteria-cocina'));
  const wallShelf = shelvesK.find((f) => f.type === 'estanteria-cocina-pared-menaje');
  const floorShelf = shelvesK.find((f) => f.type === 'estanteria-cocina-menaje');
  check(
    wallShelf && wallShelf.elevation === 150 && wallShelf.rotation === 0 && Math.abs(wallShelf.y - (corners.y0 + 12.5)) < 0.6 && wallShelf.x > corners.x1 - 90 && wallShelf.x < corners.x1,
    `la estantería de pared con menaje se cuelga encima de la encimera, a 150 cm (${wallShelf && [wallShelf.x, wallShelf.y, wallShelf.elevation].join(', ')})`,
  );
  check(
    floorShelf && floorShelf.elevation === 0 && floorShelf.rotation === 270 && Math.abs(floorShelf.x - (corners.x0 + 20)) < 0.6,
    `la estantería de pie con menaje se pone contra la pared, de cara a la cocina (${floorShelf && [floorShelf.x, floorShelf.y, floorShelf.rotation + '°'].join(', ')})`,
  );
  await page.waitForTimeout(150);
  await shot('esquina-cocina');
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  await shot('esquina-cocina-3d');
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await state(() => {
    const st = window.__reformas.useEditor.getState();
    st.select({ furniture: Object.values(st.doc.plan.furniture).filter((f) => f.type.startsWith('estanteria-cocina')).map((f) => f.id) });
    st.deleteSelection();
  });
  check(!(await furn()).some((f) => f.type.startsWith('estanteria-cocina')), 'quita las estanterías de cocina');

  // Plato de ducha con mampara: en el panel se elige el tipo de mampara y el color de los perfiles.
  {
    await page.keyboard.press('m');
    await page.getByLabel('Buscar muebles').fill('plato de ducha');
    await page.getByRole('button', { name: /^Plato de ducha/ }).click();
    await clickWorld({ x: corners.x0 + 45, y: corners.y0 + 160 });
    await page.keyboard.press('Escape');
    const shower = (await furn()).find((f) => f.type === 'ducha');
    await page.evaluate((id) => window.__reformas.useEditor.getState().select({ furniture: [id] }), shower.id);
    await page.getByRole('tab', { name: 'Propiedades' }).click();
    const screen = page.getByLabel('Mampara', { exact: true });
    const profiles = page.getByLabel('Perfiles', { exact: true });
    const kinds = await screen.locator('option').allTextContents();
    check(
      (await screen.inputValue()) === 'fija' && (await profiles.inputValue()) === 'cromo' && kinds.length === 6,
      `el plato de ducha viene con mampara fija y perfiles cromados, y ofrece varias (${kinds.join(', ')})`,
    );
    await screen.selectOption('corredera');
    await profiles.selectOption('negro');
    let sh = (await furn()).find((f) => f.id === shower.id);
    check(sh.options?.mampara === 'corredera' && sh.options?.perfil === 'negro', `se elige mampara corredera con perfiles negros (${JSON.stringify(sh.options)})`);
    await screen.selectOption('fija');
    sh = (await furn()).find((f) => f.id === shower.id);
    check(sh.options && !('mampara' in sh.options) && sh.options.perfil === 'negro', 'volver a la mampara de serie no la guarda');
    await screen.selectOption('abatible');
    await page.waitForTimeout(150);
    await shot('mampara');
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
    await page.waitForTimeout(400);
    await shot('mampara-3d');
    await page.getByRole('button', { name: '2D', exact: true }).click();
    await page.evaluate((id) => {
      const st = window.__reformas.useEditor.getState();
      st.select({ furniture: [id] });
      st.deleteSelection();
    }, shower.id);
    check(!(await furn()).some((f) => f.type === 'ducha'), 'quita el plato de ducha');
  }

  // Calentador de agua: vertical u horizontal, de 80 a 150 litros, y las medidas van con lo elegido.
  {
    await page.keyboard.press('m');
    await page.getByLabel('Buscar muebles').fill('termo');
    await page.getByRole('button', { name: /^Calentador de agua/ }).click();
    await clickWorld({ x: (corners.x0 + corners.x1) / 2, y: corners.y0 + 30 });
    await page.keyboard.press('Escape');
    const heater = (await furn()).find((f) => f.type === 'calentador');
    check(
      heater && heater.width === 45 && heater.depth === 50 && heater.height === 82 && heater.elevation + heater.height === 200,
      `el calentador sale vertical de 80 litros, colgado con lo de arriba a 2 m (${heater && [heater.width, heater.depth, heater.height, heater.elevation].join(' × ')})`,
    );
    await page.evaluate((id) => window.__reformas.useEditor.getState().select({ furniture: [id] }), heater.id);
    await page.getByRole('tab', { name: 'Propiedades' }).click();
    const pos = page.getByLabel('Colocación', { exact: true });
    const cap = page.getByLabel('Capacidad', { exact: true });
    const caps = (await cap.locator('option').allTextContents()).join(', ');
    const folds = await page.locator('.side .fold > summary').allTextContents();
    check(
      (await pos.inputValue()) === 'vertical' && (await cap.inputValue()) === '80' && caps === '80 litros, 100 litros, 120 litros, 150 litros' && folds.indexOf('Modelo') >= 0 && folds.indexOf('Modelo') < folds.indexOf('Medidas'),
      `en «Modelo», antes que las medidas, se elige vertical u horizontal y la capacidad (${caps})`,
    );
    const back = (f) => {
      const t = (f.rotation * Math.PI) / 180;
      return { x: f.x + (Math.sin(t) * f.depth) / 2, y: f.y - (Math.cos(t) * f.depth) / 2 };
    };
    const b0 = back(heater);
    const same = (f) => Math.hypot(back(f).x - b0.x, back(f).y - b0.y) < 0.2;
    await cap.selectOption('150');
    let h = (await furn()).find((f) => f.id === heater.id);
    check(h.width === 50 && h.depth === 55 && h.height === 124 && h.elevation === 76 && same(h), `con 150 litros es más alto y más grueso, sigue contra la pared y lo de arriba a 2 m (${[h.width, h.depth, h.height, h.elevation].join(' × ')})`);
    await pos.selectOption('horizontal');
    h = (await furn()).find((f) => f.id === heater.id);
    check(h.width === 118 && h.depth === 55 && h.height === 56 && h.elevation === 144 && same(h), `horizontal, el largo va a lo ancho (${[h.width, h.depth, h.height, h.elevation].join(' × ')})`);
    const note = await page.locator('.side').getByText(/litros, horizontal/).textContent();
    check(note === '150 litros, horizontal: depósito de 50 cm de diámetro y 118 cm de largo.', `la nota dice la capacidad y el depósito (${note})`);
    await page.waitForTimeout(150);
    await shot('calentador');
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
    await page.waitForTimeout(400);
    await shot('calentador-3d');
    await page.getByRole('button', { name: '2D', exact: true }).click();
    await page.evaluate((id) => {
      const st = window.__reformas.useEditor.getState();
      st.select({ furniture: [id] });
      st.deleteSelection();
    }, heater.id);
    check(!(await furn()).some((f) => f.type === 'calentador'), 'quita el calentador');
  }

  {
    // Chimeneas: la de doble cara se centra en el tabique entre las dos estancias de la derecha.
    const RF = await state(() => {
      const { useEditor, detectRooms } = window.__reformas;
      const box = (r) => {
        const xs = r.inner.map((p) => p.x);
        const ys = r.inner.map((p) => p.y);
        return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      };
      const rooms = detectRooms(useEditor.getState().doc.plan).rooms.sort((a, b) => b.area - a.area);
      return { top: box(rooms[1]), low: box(rooms[2]) };
    });
    const axisY = (RF.top.y1 + RF.low.y0) / 2;
    await page.keyboard.press('f');
    await page.keyboard.press('m');
    await page.getByLabel('Buscar muebles').fill('chimenea');
    check((await page.locator('.fu-card .fu-name').allTextContents()).length === 5, 'el catálogo trae cinco chimeneas, dos de doble cara');
    await shot('chimeneas-catalogo');
    await page.getByRole('button', { name: /^Chimenea de doble cara/ }).click();
    await clickWorld({ x: RF.top.x0 + 90, y: axisY + 14 });
    await page.getByRole('button', { name: /^Chimenea de obra/ }).click();
    await clickWorld({ x: RF.top.x0 + 250, y: RF.top.y0 + 33 });
    await page.getByRole('button', { name: /^Chimenea suspendida/ }).click();
    await clickWorld({ x: RF.top.x0 + 110, y: RF.top.y0 + 130 });
    await page.getByLabel('Buscar muebles').fill('estufa');
    await page.getByRole('button', { name: /^Estufa de leña/ }).click();
    await clickWorld({ x: RF.top.x1 - 50, y: RF.top.y0 + 28 });
    await page.getByLabel('Buscar muebles').fill('doble seno');
    await page.getByRole('button', { name: /^Lavabo de doble seno/ }).click();
    await clickWorld({ x: RF.low.x1 - 28, y: RF.low.y0 + 85 });
    await page.keyboard.press('Escape');
    const placed = Object.fromEntries(
      (await state(() => Object.values(window.__reformas.useEditor.getState().doc.plan.furniture))).map((f) => [f.type, f]),
    );
    const dbl = placed['chimenea-doble'];
    check(
      dbl && Math.abs(dbl.y - axisY) < 0.2 && Math.abs(dbl.x - (RF.top.x0 + 90)) < 0.6 && dbl.rotation % 180 === 0,
      `la chimenea de doble cara se centra en el tabique (${dbl && `${dbl.x},${dbl.y} ${dbl.rotation}°`}; eje en y = ${axisY})`,
    );
    const obra = placed['chimenea-obra'];
    const sink2 = placed['lavabo-doble'];
    check(
      obra && Math.abs(obra.y - (RF.top.y0 + 30)) < 0.2 && obra.rotation === 0 && placed['estufa-lena'] && placed['chimenea-suspendida'] &&
        sink2 && Math.abs(sink2.x - (RF.low.x1 - 25)) < 0.2,
      `coloca la chimenea de obra, la estufa, la suspendida y el lavabo doble (${['chimenea-obra', 'estufa-lena', 'chimenea-suspendida', 'lavabo-doble'].map((t) => placed[t] && `${placed[t].x},${placed[t].y} ${placed[t].rotation}°`).join(' · ')})`,
    );
    // Va dentro del tabique a propósito: no sale en los avisos.
    await page.keyboard.press('a');
    const notes = await page.getByRole('region', { name: 'Avisos' }).innerText();
    check(!/Chimenea de doble cara/.test(notes), 'la chimenea de doble cara no sale en los avisos de muebles dentro de un muro');
    await page.getByRole('region', { name: 'Avisos' }).getByRole('button', { name: 'Cerrar' }).click();
    await page.waitForTimeout(150);
    await shot('chimeneas');
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
    await page.waitForTimeout(400);
    await shot('chimeneas-3d');
    // De cerca: la de doble cara se ve de lado a lado por el hueco que abre en el tabique.
    const cv = await page.locator('.v3d-canvas').boundingBox();
    await page.mouse.move(680, 395);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2, { steps: 10 });
    await page.mouse.up({ button: 'right' });
    for (let i = 0; i < 5; i++) {
      await page.mouse.wheel(0, -240);
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(600);
    await shot('chimenea-doble-3d');
    await page.getByRole('button', { name: '2D', exact: true }).click();
  }

  // Sillas metidas bajo la mesa: el tablero tapa el asiento (sin imán, con Mayús).
  {
    const tx = corners.x0 + 170;
    const ty = corners.y0 + 230;
    const shiftClick = async (p) => {
      await page.keyboard.down('Shift');
      await clickWorld(p);
      await page.keyboard.up('Shift');
    };
    await page.keyboard.press('m');
    await page.getByLabel('Buscar muebles').fill('mesa de comedor');
    await page.getByRole('button', { name: /^Mesa de comedor/ }).click();
    await shiftClick({ x: tx, y: ty });
    await page.getByLabel('Buscar muebles').fill('silla');
    await page.getByRole('button', { name: /^Silla 45/ }).click();
    // Abajo, de cara a la mesa (girada 180°), y arriba, con el respaldo hacia fuera.
    await page.keyboard.press('g');
    await page.keyboard.press('g');
    await shiftClick({ x: tx - 40, y: ty + 45 + 10 });
    await page.keyboard.press('g');
    await page.keyboard.press('g');
    await shiftClick({ x: tx + 40, y: ty - 45 - 10 });
    await page.keyboard.press('Escape');
    const order = await page.locator('.furniture g[data-furniture]').evaluateAll((gs) => gs.map((g) => g.getAttribute('data-furniture')));
    const all = await state(() => Object.values(window.__reformas.useEditor.getState().doc.plan.furniture));
    const table = all.find((m) => m.type === 'mesa-comedor');
    const chairs = all.filter((m) => m.type === 'silla');
    check(
      table && chairs.length === 2 && chairs.every((c) => order.indexOf(c.id) < order.indexOf(table.id)),
      `la mesa se dibuja encima de las sillas que se meten debajo (giros ${chairs.map((c) => c.rotation).join(' y ')})`,
    );
    await page.waitForTimeout(150);
    await shot('sillas-bajo-mesa');
  }

  // ---------------------------------------------------------------------------
  // Visita virtual: entra por la puerta y se para en cada estancia; se puede grabar en vídeo.
  {
    const expected = await state(() => {
      const { useEditor } = window.__reformas;
      return window.__reformas.planTour(useEditor.getState().doc.plan).stops.map((st) => st.name);
    });
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: 'Visita virtual' }).click();
    const bar = page.getByRole('region', { name: 'Visita virtual' });
    await bar.waitFor();
    check(expected.length === 3 && (await bar.getByTestId('tour-room').innerText()).toUpperCase() === expected[0].toUpperCase(), `empieza la visita por la entrada (${expected.join(' → ')})`);
    await page.waitForTimeout(1200);
    await shot('visita-entrada');
    // Pausa y de parada en parada con la flecha: cada vista, dentro de su estancia.
    await page.keyboard.press('Space');
    for (let i = 0; i < expected.length; i++) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(300);
      const name = await bar.getByTestId('tour-room').innerText();
      check(name.toUpperCase() === expected[i].toUpperCase(), `la visita llega a ${expected[i]}`);
      await shot(`visita-${i + 1}`);
    }
    check(await bar.getByRole('button', { name: 'Estancia siguiente' }).isDisabled(), 'en la última estancia no hay siguiente');
    // Grabar: empieza desde la entrada; al parar, descarga el vídeo.
    const rec = bar.getByRole('button', { name: 'Grabar vídeo' });
    if (await rec.count()) {
      await rec.click();
      await bar.getByText('Grabando', { exact: true }).waitFor({ timeout: 15000 });
      await page.waitForTimeout(2500);
      const [video] = await Promise.all([page.waitForEvent('download'), bar.getByRole('button', { name: 'Parar y guardar' }).click()]);
      const videoPath = join(out, video.suggestedFilename().replace(/[^\w.-]+/g, '_'));
      await video.saveAs(videoPath);
      const size = (await import('node:fs')).statSync(videoPath).size;
      check(/visita virtual\.(mp4|webm)$/.test(video.suggestedFilename()) && size > 10000, `graba la visita en vídeo (${video.suggestedFilename()}, ${Math.round(size / 1024)} KB)`);
    } else {
      console.log('  (este navegador no graba vídeo: sin botón)');
    }
    await page.keyboard.press('Escape');
    check((await bar.count()) === 0, 'Esc sale de la visita');
    await page.waitForTimeout(400);
    await shot('visita-salida');
    await page.getByRole('button', { name: '2D', exact: true }).click();
  }

  // Paseo libre: anda con el teclado y con el mando, mira arrastrando, va a donde se hace doble clic,
  // salta de estancia, no atraviesa las paredes y se puede seguir paseando desde la visita.
  {
    const bar = page.getByRole('region', { name: 'Paseo' });
    const pose = () => bar.evaluate((el) => ({ x: Number(el.dataset.x), y: Number(el.dataset.y), yaw: Number(el.dataset.yaw) }));
    const moved = (a, b) => Math.round(Math.hypot(a.x - b.x, a.y - b.y));
    const turn = (a, b) => ((b.yaw - a.yaw + 540) % 360) - 180;
    const room = () => bar.getByTestId('walk-room').innerText();
    // Se sueltan al revés de como se pulsan: Ctrl la última (si no, un instante la flecha sola anda o gira).
    const hold = async (keys, ms) => {
      for (const k of keys) await page.keyboard.down(k);
      await page.waitForTimeout(ms);
      for (const k of [...keys].reverse()) await page.keyboard.up(k);
      await page.waitForTimeout(400);
    };
    const names = await state(() => window.__reformas.planTour(window.__reformas.useEditor.getState().doc.plan).stops.map((st) => st.name));
    await state(() => window.__reformas.useEditor.getState().select({}));
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: 'Paseo libre' }).click();
    await bar.waitFor();
    await page.waitForTimeout(300);
    check((await room()).toUpperCase() === names[0].toUpperCase() && (await page.locator('.l3d-layer').isHidden()), `el paseo empieza al entrar, en ${names[0]}, sin los nombres encima`);
    await shot('paseo');
    let p0 = await pose();
    await hold(['w'], 800);
    let p1 = await pose();
    check(moved(p0, p1) > 60, `anda hacia delante con W (${moved(p0, p1)} cm)`);
    await hold(['ArrowRight'], 500);
    const p2 = await pose();
    check(turn(p1, p2) > 25 && turn(p1, p2) < 80, `gira con la flecha derecha (${turn(p1, p2)}°)`);
    const box = await page.locator('.v3d-canvas').boundingBox();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(cx - i * 15, cy);
    await page.mouse.up();
    const p3 = await pose();
    check(turn(p2, p3) > 20 && turn(p2, p3) < 40, `arrastrar a la izquierda mira a la derecha (${turn(p2, p3)}°)`);

    await bar.getByLabel('Ir a').selectOption({ label: names[1] });
    await page.waitForTimeout(300);
    check((await room()).toUpperCase() === names[1].toUpperCase(), `«Ir a» lleva a ${names[1]}`);

    // Con Ctrl: → va de lado, sin girar, y ↑ ↓ suben o bajan la mirada sin moverse.
    {
      const pitch = () => bar.evaluate((el) => Number(el.dataset.pitch));
      await bar.getByLabel('Ir a').selectOption({ label: names[0] });
      await page.waitForTimeout(300);
      let q0 = await pose();
      await hold(['Control', 'ArrowRight'], 500);
      let q1 = await pose();
      const yaw = (q0.yaw * Math.PI) / 180;
      const right = ((q1.x - q0.x) * -Math.sin(yaw) + (q1.y - q0.y) * Math.cos(yaw)) / Math.max(1, moved(q0, q1));
      check(moved(q0, q1) > 30 && right > 0.95 && Math.abs(turn(q0, q1)) < 1, `Ctrl + → va de lado a la derecha, sin girar (${moved(q0, q1)} cm)`);
      q0 = await pose();
      const t0 = await pitch();
      await hold(['Control', 'ArrowUp'], 2200);
      q1 = await pose();
      const t1 = await pitch();
      check(t0 === -7 && t1 === 55 && moved(q0, q1) === 0 && turn(q0, q1) === 0, `Ctrl + ↑ mira hacia arriba, hasta el techo, sin moverse (${t0}° → ${t1}°; ${moved(q0, q1)} cm, ${turn(q0, q1)}°)`);
      await shot('paseo-mirar-arriba');
      await hold(['Control', 'ArrowDown'], 500);
      const t2 = await pitch();
      q1 = await pose();
      // Medio segundo a 60 °/s son unos 30° (menos si el navegador va lento: cada fotograma cuenta como mucho 0,05 s),
      // pero nunca hasta abajo del todo.
      check(t2 < t1 - 5 && t2 > 0 && moved(q0, q1) === 0, `Ctrl + ↓ baja la mirada poco a poco, sin moverse (${t1}° → ${t2}°; ${moved(q0, q1)} cm)`);
      await hold(['ArrowRight'], 300);
      q1 = await pose();
      check(turn(q0, q1) > 3 && moved(q0, q1) === 0, `al soltar Ctrl, → vuelve a girar (${turn(q0, q1)}°, ${moved(q0, q1)} cm)`);
    }

    // El mando de las pantallas táctiles (aquí, con el ratón): hacia arriba anda hacia delante.
    await bar.getByLabel('Ir a').selectOption({ label: names[0] });
    await page.waitForTimeout(300);
    const stick = page.locator('.walk-stick');
    await stick.evaluate((el) => (el.style.display = 'block'));
    const sb = await stick.boundingBox();
    p0 = await pose();
    await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
    await page.mouse.down();
    await page.mouse.move(sb.x + sb.width / 2, sb.y + 4, { steps: 4 });
    await page.waitForTimeout(700);
    await page.mouse.up();
    await page.waitForTimeout(400);
    p1 = await pose();
    check(moved(p0, p1) > 40 && Math.abs(turn(p0, p1)) < 1, `el mando en pantalla hace andar hacia delante (${moved(p0, p1)} cm)`);
    await stick.evaluate((el) => (el.style.display = ''));

    // Doble clic en el suelo, mirando un poco hacia abajo: va allí.
    await bar.getByLabel('Ir a').selectOption({ label: names[0] });
    await page.waitForTimeout(300);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(cx, cy - i * 15);
    await page.mouse.up();
    p0 = await pose();
    await page.mouse.dblclick(cx, box.y + box.height * 0.66);
    await page.waitForTimeout(1200);
    p1 = await pose();
    check(moved(p0, p1) > 40, `con doble clic en el suelo va allí (${moved(p0, p1)} cm)`);

    // Un clic en el plano pequeño lleva a ese sitio.
    const mb = await page.locator('.walk-map').boundingBox();
    p0 = await pose();
    await page.mouse.click(mb.x + mb.width * 0.5, mb.y + mb.height * 0.5);
    await page.waitForTimeout(300);
    p1 = await pose();
    check(moved(p0, p1) > 30, `un clic en el plano pequeño lleva allí (${moved(p0, p1)} cm)`);

    // Corriendo un buen rato hacia delante, acaba dentro de una estancia: no atraviesa las paredes.
    await hold(['Shift', 'w'], 4000);
    const p4 = await pose();
    const inRoom = await page.evaluate(({ x, y }) => {
      const { useEditor, detectRooms } = window.__reformas;
      const inside = (poly) => {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const a = poly[i];
          const b = poly[j];
          if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
        }
        return c;
      };
      return detectRooms(useEditor.getState().doc.plan).rooms.some((r) => inside(r.inner));
    }, p4);
    check(inRoom, `corriendo contra las paredes no las atraviesa (${p4.x}, ${p4.y})`);
    await shot('paseo-2');

    await page.keyboard.press('Escape');
    check((await bar.count()) === 0 && (await page.locator('.l3d-layer').isVisible()), 'Esc sale del paseo y vuelven los nombres');

    // Desde la visita: «Pasear desde aquí» sigue en el paseo donde iba la visita.
    await page.getByRole('button', { name: 'Visita virtual' }).click();
    const tourBar = page.getByRole('region', { name: 'Visita virtual' });
    await tourBar.waitFor();
    await page.waitForTimeout(1500);
    await tourBar.getByRole('button', { name: 'Pasear desde aquí' }).click();
    await bar.waitFor();
    check((await tourBar.count()) === 0, 'desde la visita se sigue paseando desde donde iba');
    await page.getByRole('button', { name: 'General', exact: true }).click();
    const left = await bar.waitFor({ state: 'detached', timeout: 3000 }).then(() => true, () => false);
    check(left, 'General sale del paseo');
    await page.getByRole('button', { name: '2D', exact: true }).click();
  }

  // Complementos: una lámpara de mesa se posa encima de la mesa y un cuadro se cuelga en la pared.
  {
    const spot = await state(() => {
      const { useEditor, detectRooms } = window.__reformas;
      const p = useEditor.getState().doc.plan;
      const t = Object.values(p.furniture).find((m) => m.type === 'mesa-comedor');
      if (!t) return null;
      const r = detectRooms(p).rooms.find((q) => {
        const xs = q.inner.map((v) => v.x);
        const ys = q.inner.map((v) => v.y);
        return t.x > Math.min(...xs) && t.x < Math.max(...xs) && t.y > Math.min(...ys) && t.y < Math.max(...ys);
      });
      return { table: t, top: Math.min(...r.inner.map((v) => v.y)) };
    });
    check(!!spot, 'hay una mesa para probar los complementos');
    const { table, top } = spot;
    await page.keyboard.press('f');
    await page.keyboard.press('m');
    await page.getByLabel('Buscar muebles').fill('');
    await page.getByRole('button', { name: 'Iluminación', exact: true }).click();
    await page.getByRole('button', { name: /^Lámpara de mesa/ }).click();
    await clickWorld({ x: table.x + 40, y: table.y });
    await page.keyboard.press('Escape');
    const lamp = (await furn()).find((m) => m.type === 'lampara-mesa');
    check(lamp && lamp.elevation === table.height, `la lámpara de mesa se posa encima de la mesa (a ${lamp?.elevation} cm)`);
    await page.keyboard.press('m');
    await page.getByRole('button', { name: 'Decoración', exact: true }).click();
    await page.getByRole('button', { name: /^Cuadro grande/ }).click();
    await clickWorld({ x: table.x + 50, y: top + 12 });
    await page.keyboard.press('Escape');
    const art = (await furn()).find((m) => m.type === 'cuadro-grande');
    check(art && art.elevation === 110 && Math.abs(art.y - (top + 2)) < 0.6 && art.rotation === 0, `el cuadro se cuelga en la pared, a 110 cm (${art && [art.x, art.y, art.elevation].join(', ')})`);
    await page.keyboard.press('m');
    await page.getByRole('button', { name: 'Plantas', exact: true }).click();
    await page.getByRole('button', { name: /^Planta grande/ }).click();
    await clickWorld({ x: table.x + 120, y: table.y + 130 });
    await page.keyboard.press('Escape');
    check((await furn()).some((m) => m.type === 'planta-grande' && m.elevation === 0), 'pone una planta en el suelo');
    // Espejos: los de baño salen también en Baño; el doble se cuelga encima del lavabo doble, centrado con él.
    const sink = (await furn()).find((m) => m.type === 'lavabo-doble');
    await page.keyboard.press('m');
    await page.getByRole('button', { name: 'Espejos', exact: true }).click();
    const mirrorNames = await page.locator('.fu-card .fu-name').allTextContents();
    check(mirrorNames.length === 17 && mirrorNames.includes('Espejo sol (rayos de latón)'), `el catálogo trae ${mirrorNames.length} espejos, cuadrados, redondos y de otros formatos`);
    await page.getByRole('button', { name: 'Baño', exact: true }).click();
    const bathMirrors = (await page.locator('.fu-card .fu-name').allTextContents()).filter((n) => /^(Espejo|Armario de baño)/.test(n));
    check(bathMirrors.length === 8, `los espejos de baño salen también en Baño (${bathMirrors.length})`);
    await page.getByRole('button', { name: /^Espejos redondos para lavabo doble/ }).click();
    await clickWorld({ x: sink.x + 21, y: sink.y + 8 });
    await page.keyboard.press('Escape');
    const glass = (await furn()).find((m) => m.type === 'espejo-bano-doble');
    check(
      glass && glass.elevation === 115 && glass.rotation === sink.rotation && Math.abs(glass.y - sink.y) < 0.6 && Math.abs(glass.x - (sink.x + 23.5)) < 0.6,
      `el espejo doble se cuelga en la pared del lavabo doble, centrado con él (${glass && [glass.x, glass.y, glass.elevation, glass.rotation + '°'].join(', ')}; lavabo en ${sink.x}, ${sink.y})`,
    );
    // Televisión de pared, sin mueble: se cuelga con el centro a 110 cm y se elige el tamaño en pulgadas.
    await page.keyboard.press('m');
    await page.getByRole('button', { name: 'Salón', exact: true }).click();
    await page.getByLabel('Buscar muebles').fill('tele');
    await page.getByRole('button', { name: /^Televisión de pared/ }).click();
    await clickWorld({ x: table.x - 100, y: top + 12 });
    await page.keyboard.press('Escape');
    let tv = (await furn()).find((m) => m.type === 'television');
    check(tv && tv.elevation === 75 && tv.height === 70 && Math.abs(tv.y - (top + 3)) < 0.6 && tv.rotation === 0, `la televisión se cuelga en la pared, con el centro a 110 cm (${tv && [tv.x, tv.y, tv.elevation].join(', ')})`);
    await state(() => {
      const st = window.__reformas.useEditor.getState();
      st.select({ furniture: [Object.values(st.doc.plan.furniture).find((m) => m.type === 'television').id] });
    });
    await page.getByRole('group', { name: 'Tamaño' }).getByRole('button', { name: '65″' }).click();
    tv = (await furn()).find((m) => m.type === 'television');
    check(tv.width === 145 && tv.height === 83 && Math.abs(tv.elevation + tv.height / 2 - 110) <= 0.5, `al elegir 65″ cambia de medidas y el centro sigue a la misma altura (${tv.width} × ${tv.height}, a ${tv.elevation} cm)`);
    check(await page.getByText('Pantalla de unas 65″', { exact: false }).isVisible(), 'el panel dice las pulgadas de la pantalla');
    await shot('television');
    await state(() => window.__reformas.useEditor.getState().select({}));
    await page.waitForTimeout(200);
    await shot('complementos');
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
    await page.waitForTimeout(400);
    check((await page.getByRole('region', { name: 'Visita virtual' }).count()) === 0, 'al volver a la vista 3D no se repite la visita');
    await shot('complementos-3d');
    await page.getByRole('button', { name: '2D', exact: true }).click();
  }

  // ---------------------------------------------------------------------------
  // Habitantes: una mujer sentada en una silla, con su ropa y sus colores, y un gato en la otra.
  {
    const all = await furn();
    const [chair, other] = all.filter((m) => m.type === 'silla');
    const figs = () => state(() => Object.values(window.__reformas.useEditor.getState().doc.plan.furniture).filter((m) => m.figure));
    await page.keyboard.press('m');
    await page.getByLabel('Buscar muebles').fill('');
    await page.getByRole('button', { name: 'Habitantes', exact: true }).click();
    const names = await page.locator('.fu-card .fu-name').allTextContents();
    check(names.join(', ') === 'Hombre, Mujer, Niño, Niña, Perro, Gato', `el catálogo trae los habitantes (${names.join(', ')})`);
    // Delante de la silla: sale de pie y, al pedir «Sentada», se sienta en ella, de cara a la mesa.
    const fwd = { x: -Math.sin((chair.rotation * Math.PI) / 180), y: Math.cos((chair.rotation * Math.PI) / 180) };
    await page.getByRole('button', { name: /^Mujer/ }).click();
    await clickWorld({ x: chair.x + fwd.x * 45, y: chair.y + fwd.y * 45 });
    await page.keyboard.press('Escape');
    let [woman] = await figs();
    check(woman && woman.type === 'persona-mujer' && woman.figure.pose === 'pie' && woman.elevation === 0, 'pone una mujer de pie');
    await page.getByRole('tab', { name: 'Propiedades' }).click();
    await page.getByRole('group', { name: 'Postura' }).getByRole('button', { name: 'Sentada' }).click();
    [woman] = await figs();
    check(
      woman.figure.pose === 'sentado' && woman.elevation === 45 && woman.rotation === chair.rotation && Math.hypot(woman.x - chair.x, woman.y - chair.y) < 50,
      `se sienta en la silla, de cara a la mesa (a ${woman.elevation} cm, girada ${woman.rotation}°)`,
    );
    await page.getByRole('group', { name: 'Ropa' }).getByRole('button', { name: 'Elegante' }).click();
    await page.getByRole('radiogroup', { name: 'Color: vestido' }).getByRole('radio', { name: 'Burdeos' }).click();
    await page.getByRole('radiogroup', { name: 'Pelo', exact: true }).getByRole('radio', { name: 'Rubio' }).click();
    [woman] = await figs();
    check(woman.figure.outfit === 'elegante' && woman.figure.top === '#6e2633' && woman.figure.hair === '#d6b36e' && woman.elevation === 45, 'le pone un vestido burdeos y el pelo rubio, sin moverla de la silla');
    // El gato se sube a la otra silla, donde se suelta, y se tumba.
    await page.keyboard.press('m');
    await page.getByRole('button', { name: 'Habitantes', exact: true }).click();
    await page.getByRole('button', { name: /^Gato/ }).click();
    await clickWorld({ x: other.x, y: other.y });
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'Propiedades' }).click();
    await page.getByRole('group', { name: 'Postura' }).getByRole('button', { name: 'Tumbado' }).click();
    const cat = (await figs()).find((m) => m.type === 'mascota-gato');
    check(cat && cat.elevation === 45 && cat.figure.pose === 'tumbado', `el gato se sube a la silla y se tumba (a ${cat?.elevation} cm)`);
    await state(() => window.__reformas.useEditor.getState().select({}));
    check((await page.getByText(/2 habitantes/).count()) === 1, 'el resumen cuenta los habitantes aparte de los muebles');
    await page.waitForTimeout(200);
    await shot('habitantes');
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
    await page.waitForTimeout(400);
    await shot('habitantes-3d');
    await page.getByRole('button', { name: '2D', exact: true }).click();
  }

  // ---------------------------------------------------------------------------
  // Estructura: pilar en un cruce de muros, patinillo contra un muro, bajante forrada en un rincón,
  // viga de muro a muro y falso techo; restan superficie útil y se ven en 3D.
  {
    const geo = await state(() => {
      const { useEditor, detectRooms } = window.__reformas;
      const p = useEditor.getState().doc.plan;
      const r = detectRooms(p).rooms.sort((a, b) => b.area - a.area)[0];
      const q = r.inner;
      const xs = q.map((v) => v.x);
      const ys = q.map((v) => v.y);
      const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      // Nudo más cercano a la esquina de arriba a la izquierda (por dentro).
      let node = null;
      for (const n of Object.values(p.nodes)) if (!node || Math.hypot(n.x - box.x0, n.y - box.y0) < Math.hypot(node.x - box.x0, node.y - box.y0)) node = n;
      return { key: r.key, area: r.area, center: r.labelAt, box, node: { x: node.x, y: node.y } };
    });
    const st = () => state(() => Object.values(window.__reformas.useEditor.getState().doc.plan.structure));
    const areaOf = () => page.evaluate((key) => window.__reformas.detectRooms(window.__reformas.useEditor.getState().doc.plan).rooms.find((r) => r.key === key)?.area ?? 0, geo.key);
    await page.keyboard.press('f');
    await page.keyboard.press('s');
    check(
      (await page.getByRole('navigation', { name: 'Herramientas' }).getByRole('button', { name: 'Estructura' }).getAttribute('aria-pressed')) === 'true' &&
        (await page.getByRole('group', { name: 'Qué colocar' }).getByRole('button', { name: 'Estructura' }).getAttribute('aria-pressed')) === 'true',
      'S elige la herramienta de estructura y abre el Catálogo en Estructura',
    );
    await shot('catalogo-estructura');
    // Pilar: cerca del cruce (entre el nudo y la esquina de dentro), se centra en el nudo.
    await clickWorld({ x: (geo.node.x + geo.box.x0) / 2, y: (geo.node.y + geo.box.y0) / 2 });
    let S = await st();
    check(S.length === 1 && S[0].kind === 'pilar' && Math.abs(S[0].x - geo.node.x) < 0.01 && Math.abs(S[0].y - geo.node.y) < 0.01, `el pilar se centra en el cruce de muros (${S[0] && [S[0].x, S[0].y].join(', ')})`);
    const a1 = await areaOf();
    check(a1 < geo.area - 1e-4, `el pilar resta lo que asoma a la superficie útil (${geo.area.toFixed(4)} → ${a1.toFixed(4)} m²)`);
    // Patinillo contra el muro de arriba, a un tercio.
    await page.locator('.side-body').getByRole('button', { name: 'Patinillo o shunt', exact: true }).click();
    const px = geo.box.x0 + (geo.box.x1 - geo.box.x0) * 0.35;
    await page.mouse.move(0, 0);
    const ghostAt = await toPage({ x: px, y: geo.box.y0 + 20 });
    await page.mouse.move(ghostAt.x, ghostAt.y);
    check((await page.locator('.st-ghost').count()) === 1, 'enseña el patinillo bajo el cursor');
    await clickWorld({ x: px, y: geo.box.y0 + 20 });
    S = await st();
    const shaft = S.find((e) => e.kind === 'patinillo');
    check(shaft && Math.abs(shaft.y - (geo.box.y0 + shaft.depth / 2)) < 0.2 && shaft.width === 40, `el patinillo se arrima a la cara del muro (y = ${shaft?.y})`);
    // Bajante forrada en el rincón de abajo a la derecha.
    await page.locator('.side-body').getByRole('button', { name: 'Bajante', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Forrada' }).check();
    await clickWorld({ x: geo.box.x1 - 16, y: geo.box.y1 - 16 });
    S = await st();
    const pipe = S.find((e) => e.kind === 'bajante');
    check(pipe && pipe.box === 25 && Math.abs(pipe.x - (geo.box.x1 - 12.5)) < 0.2 && Math.abs(pipe.y - (geo.box.y1 - 12.5)) < 0.2, `la bajante forrada se mete en el rincón (${pipe && [pipe.x, pipe.y].join(', ')})`);
    // Viga de muro a muro, con 40 cm de canto.
    await page.locator('.side-body').getByRole('button', { name: 'Viga o descuelgue', exact: true }).click();
    await page.getByLabel('Canto').fill('40');
    await page.getByLabel('Canto').press('Enter');
    const by = geo.box.y0 + (geo.box.y1 - geo.box.y0) * 0.6;
    await clickWorld({ x: geo.box.x0 - 3, y: by });
    await clickWorld({ x: geo.box.x1 + 3, y: by });
    S = await st();
    const beam = S.find((e) => e.kind === 'viga');
    // Horizontal: casi 0° o casi 180° (o 359,9°, si un extremo se engancha una décima más arriba).
    const flat = beam && Math.min(((beam.rotation % 180) + 180) % 180, 180 - (((beam.rotation % 180) + 180) % 180));
    check(beam && beam.drop === 40 && beam.width > geo.box.x1 - geo.box.x0 && flat < 1, `dos clics ponen una viga de muro a muro (${beam && Math.round(beam.width)} cm, ${beam && Math.round(beam.rotation * 10) / 10}°, canto ${beam?.drop})`);
    check(Math.abs((await areaOf()) - (a1 - 0.12 - 0.0625)) < 0.01, 'el patinillo y la bajante forrada restan su huella; la viga no');
    // Seleccionar el pilar y ensancharlo desde el panel.
    await page.keyboard.press('v');
    await clickWorld({ x: geo.node.x + 10, y: geo.node.y + 10 });
    await page.getByRole('tab', { name: 'Propiedades' }).click();
    check(await page.getByRole('heading', { name: 'Pilar', exact: true }).isVisible(), 'un clic en el pilar lo selecciona y enseña sus datos');
    await page.getByLabel('Ancho').fill('40');
    await page.getByLabel('Ancho').press('Enter');
    S = await st();
    check(S.find((e) => e.kind === 'pilar')?.width === 40, 'se cambia el ancho del pilar desde el panel');
    // Bloquear: no se mueve al arrastrarlo, G no lo gira y Supr no lo borra; Ctrl+Mayús+L lo desbloquea.
    await act('Bloquear').click();
    const lockedP = (await st()).find((e) => e.kind === 'pilar');
    check(lockedP.locked === true && (await page.getByLabel('Ancho').isDisabled()) && (await act('Bloquear').getAttribute('aria-pressed')) === 'true', '«Bloquear», en la barra de acciones, fija el pilar y desactiva sus medidas');
    const grab = await toPage({ x: geo.node.x + 10, y: geo.node.y + 10 });
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x + 60, grab.y + 40, { steps: 6 });
    await page.mouse.up();
    let nowP = (await st()).find((e) => e.id === lockedP.id);
    check(nowP.x === lockedP.x && nowP.y === lockedP.y, 'el pilar bloqueado no se mueve al arrastrarlo');
    check(await page.locator('.canvas-notice').getByText(/Elemento bloqueado/).isVisible(), 'al arrastrarlo avisa de que está bloqueado');
    await page.keyboard.press('g');
    await page.keyboard.press('Delete');
    nowP = (await st()).find((e) => e.id === lockedP.id);
    check(nowP && nowP.rotation === lockedP.rotation, 'G no gira el pilar bloqueado y Supr no lo borra');
    check((await page.locator('.st-lock').count()) === 1 && (await page.getByText('Bloqueado', { exact: true }).isVisible()), 'el pilar bloqueado lleva un candado en el plano y en el panel');
    await page.mouse.move(grab.x + 4, grab.y + 4);
    await shot('estructura-bloqueada');
    await page.keyboard.press('Control+Shift+L');
    nowP = (await st()).find((e) => e.id === lockedP.id);
    check(!nowP.locked && !(await page.getByLabel('Ancho').isDisabled()) && (await page.locator('.st-lock').count()) === 0, 'Ctrl+Mayús+L lo desbloquea');
    // Falso techo en la estancia.
    await page.evaluate((at) => window.__reformas.useEditor.getState().select({ room: at }), geo.center);
    await page.getByRole('checkbox', { name: 'Falso techo' }).check();
    const ceiling = await page.evaluate((key) => window.__reformas.detectRooms(window.__reformas.useEditor.getState().doc.plan).rooms.find((r) => r.key === key)?.finish?.ceiling, geo.key);
    check(ceiling === 250, `se pone falso techo a la estancia (${ceiling} cm)`);
    check((await page.locator('.room-ceiling').count()) >= 1, 'la etiqueta de la estancia dice la altura del falso techo');
    // Iluminación: dos ojos de buey se empotran en el falso techo (el segundo se alinea con el primero), se
    // elige su tamaño y una lámpara de globo cuelga de él.
    await page.keyboard.press('m');
    await page.getByLabel('Buscar muebles').fill('ojo de buey');
    const spots = await page.locator('.fu-card .fu-name').allTextContents();
    check(['redondo', 'cuadrado', 'orientable', 'cardán'].every((k) => spots.some((n) => n.startsWith('Ojo de buey ' + k))), `el catálogo trae ojos de buey de varios tipos (${spots.join(', ')})`);
    await page.getByRole('button', { name: /^Ojo de buey redondo/ }).click();
    const spot = { x: geo.center.x - 60, y: geo.center.y - 50 };
    await clickWorld(spot);
    await clickWorld({ x: spot.x + 80, y: spot.y + 4 });
    await page.getByLabel('Buscar muebles').fill('globo');
    await page.getByRole('button', { name: /^Lámpara colgante de globo/ }).click();
    await clickWorld({ x: spot.x + 40, y: spot.y + 60 });
    await page.keyboard.press('Escape');
    const lights = async () => (await furn()).filter((f) => f.type === 'ojo-buey' || f.type === 'lampara-techo-globo');
    let L = await lights();
    const downs = L.filter((f) => f.type === 'ojo-buey');
    const globe = L.find((f) => f.type === 'lampara-techo-globo');
    check(
      downs.length === 2 && downs.every((f) => f.elevation === 249) && Math.abs(downs[0].y - downs[1].y) < 0.01,
      `los ojos de buey se empotran en el falso techo, a 249 cm, y el segundo se alinea con el primero (${downs.map((f) => [f.x, f.y, f.elevation].join(', ')).join(' · ')})`,
    );
    check(globe && globe.elevation === 250 - globe.height, `la lámpara de globo cuelga del falso techo (${globe && [globe.height, globe.elevation].join(' cm, desde ')} cm)`);
    await page.evaluate((id) => window.__reformas.useEditor.getState().select({ furniture: [id] }), downs[0].id);
    await page.getByRole('tab', { name: 'Propiedades' }).click();
    check((await page.getByLabel('Cuelga').count()) === 1 && (await page.getByLabel('Desde el suelo').isDisabled()), 'en el panel, lo del techo dice cuánto cuelga y no deja cambiar la altura desde el suelo');
    await page.getByRole('group', { name: 'Tamaño' }).getByRole('button', { name: 'Ø 15' }).click();
    L = await lights();
    const big15 = L.find((f) => f.id === downs[0].id);
    check(big15.width === 15 && big15.depth === 15 && big15.elevation === 249, `se elige el tamaño del ojo de buey (${[big15.width, big15.depth, big15.elevation].join(' × ')})`);
    await state(() => window.__reformas.useEditor.getState().select({}));
    await page.waitForTimeout(200);
    await shot('estructura');
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
    await page.waitForTimeout(400);
    await shot('estructura-3d');
    await page.getByRole('button', { name: '2D', exact: true }).click();
  }

  // ---------------------------------------------------------------------------
  // Acabados: suelo, techo y puertas para todo; cada estancia y cada puerta lo puede cambiar.
  // Una puerta: abierta, entreabierta o cerrada, con su diseño, color y manilla.
  {
    await page.getByRole('tab', { name: 'Acabados' }).click();
    await page.getByLabel('Suelo general').selectOption('laminado');
    await page.getByRole('radiogroup', { name: 'Color del techo general' }).getByRole('radio', { name: 'Gris perla' }).click();
    await page.getByLabel('Diseño de la puerta').selectOption('rayas-v');
    await page.getByRole('radiogroup', { name: 'Color de la puerta' }).getByRole('radio', { name: 'Roble' }).click();
    await page.getByLabel('Manilla', { exact: true }).selectOption('tirador');
    await page.getByLabel('Acabado de la manilla').selectOption('negro');
    const general = await state(() => window.__reformas.useEditor.getState().doc.plan.general);
    check(
      JSON.stringify(general) === JSON.stringify({ floor: 'laminado', ceilingColor: '#d9d8d3', door: { style: 'rayas-v', color: '#c39a6b', handle: 'tirador', handleFinish: 'negro' } }),
      `se eligen en Acabados el suelo, el techo y las puertas (${JSON.stringify(general)})`,
    );
    const floors = await state(() => {
      const { useEditor, detectRooms } = window.__reformas;
      const p = useEditor.getState().doc.plan;
      return detectRooms(p).rooms.map((r) => ({ name: r.name, own: r.tagId ? (p.rooms[r.tagId].finish?.floor ?? null) : null, floor: r.finish?.floor ?? null, ceiling: r.finish?.ceilingColor ?? null, use: r.use }));
    });
    check(
      floors.every((r) => r.use === 'exterior' || (r.floor === (r.own ?? 'laminado') && r.ceiling)) && floors.some((r) => r.own === 'tarima' && r.floor === 'tarima'),
      `las estancias toman el suelo y el techo de Acabados, salvo la que tiene su propio suelo (${floors.map((r) => `${r.name || '—'}: ${r.floor}`).join(', ')})`,
    );
    await page.waitForTimeout(150);
    await shot('general');
    // La estancia grande, que tiene tarima: el suelo dice «Como en Acabados» en la lista y el techo, el de Acabados.
    const doorId = await state(() => {
      const st = window.__reformas.useEditor.getState();
      const o = Object.values(st.doc.plan.openings).find((x) => x.kind === 'abatible' && !x.entry);
      st.select({ openings: [o.id] });
      return o.id;
    });
    await page.getByRole('tab', { name: 'Propiedades' }).click();
    check(
      (await page.getByLabel('Diseño de la puerta').locator('option').first().textContent()) === 'Como en Acabados (Rayas verticales)',
      'en la puerta, lo no elegido dice «Como en Acabados»',
    );
    await page.getByRole('group', { name: 'Posición de la puerta' }).getByRole('button', { name: 'Cerrada' }).click();
    await page.getByLabel('Diseño de la puerta').selectOption('clasica');
    await page.getByLabel('Manilla', { exact: true }).selectOption('pomo');
    const door = await page.evaluate((id) => window.__reformas.useEditor.getState().doc.plan.openings[id], doorId);
    check(door.position === 'cerrada' && JSON.stringify(door.look) === JSON.stringify({ style: 'clasica', handle: 'pomo' }), `la puerta se cierra y lleva su diseño y su manilla (${JSON.stringify(door.look)})`);
    await page.waitForTimeout(150);
    await shot('puerta-cerrada');
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
    await page.waitForTimeout(500);
    await shot('puertas-3d');
    await page.getByRole('button', { name: '2D', exact: true }).click();
    await page.getByRole('group', { name: 'Posición de la puerta' }).getByRole('button', { name: 'Abierta', exact: true }).click();
    const reopened = await page.evaluate((id) => window.__reformas.useEditor.getState().doc.plan.openings[id], doorId);
    check(!reopened.position, 'y se vuelve a abrir');
  }

  // ---------------------------------------------------------------------------
  // Ventanas: apertura, hojas y persiana (montada en la ventana: abierta, entreabierta o cerrada, y su
  // color), en el panel, en el plano y en 3D.
  {
    const winId = await state(() => {
      const st = window.__reformas.useEditor.getState();
      const o = Object.values(st.doc.plan.openings).find((x) => x.kind === 'ventana' && !x.locked);
      st.select({ openings: [o.id] });
      return o.id;
    });
    const win = () => page.evaluate((id) => window.__reformas.useEditor.getState().doc.plan.openings[id], winId);
    await page.getByRole('tab', { name: 'Propiedades' }).click();
    const swingsBefore = await page.locator('.canvas .op-swing').count();
    await page.getByRole('group', { name: 'Apertura de la ventana' }).getByRole('button', { name: 'Oscilobatiente' }).click();
    await page.getByRole('group', { name: 'Hojas de la ventana' }).getByRole('button', { name: '3', exact: true }).click();
    await page.getByRole('group', { name: 'Persiana' }).getByRole('button', { name: 'Con persiana' }).click();
    await page.getByRole('group', { name: 'Posición de la persiana' }).getByRole('button', { name: 'Entreabierta' }).click();
    await page.getByRole('radiogroup', { name: 'Color de la persiana' }).getByRole('radio', { name: 'Gris antracita' }).click();
    const w1 = await win();
    check(
      w1.windowType === 'oscilobatiente' && w1.leaves === 3 && w1.shutter?.position === 'entreabierta' && w1.shutter?.color === '#4a4f54',
      `la ventana pasa a oscilobatiente de 3 hojas, con persiana gris antracita entreabierta (${JSON.stringify({ t: w1.windowType, l: w1.leaves, s: w1.shutter })})`,
    );
    // En el plano: el giro de las tres hojas, la uve de las que basculan y la persiana por fuera.
    const swings = await page.locator('.canvas .op-swing').count();
    check(swings >= swingsBefore + 2 && (await page.locator('.canvas .op-shutter').count()) === 1 && (await page.locator('.canvas .op-guide').count()) === 2, `en el plano se dibujan las hojas y la persiana (${swings} trazos de giro)`);
    await page.getByRole('group', { name: 'Apertura de la ventana' }).getByRole('button', { name: 'Corredera' }).click();
    check(await page.getByRole('group', { name: 'Hojas de la ventana' }).getByRole('button', { name: '1', exact: true }).isDisabled(), 'la corredera no se puede dejar en una hoja');
    await page.keyboard.press('Control+z');
    await act('Girar').click();
    const flipped = (await win()).inside;
    await page.keyboard.press('Control+z');
    check((flipped === 1 || flipped === -1) && (await win()).inside === undefined && (await win()).windowType === 'oscilobatiente', `«Girar» le da la vuelta a la ventana (el interior cambia de lado) y se deshace (${flipped})`);
    await page.waitForTimeout(150);
    await shot('ventana-persiana');
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
    await page.waitForTimeout(500);
    await shot('ventana-persiana-3d');
    await page.getByRole('button', { name: '2D', exact: true }).click();
  }

  // ---------------------------------------------------------------------------
  // Bloquear muros y ventanas: no se mueven, ni cambian de medidas, ni se borran. Un tabique que acaba
  // en un muro bloqueado se sigue moviendo: su punta se desliza por él.
  {
    const plan = () => state(() => window.__reformas.useEditor.getState().doc.plan);
    const original = await plan();
    /** Punto del muro en medio de su tramo macizo más largo (sin huecos), en el plano. */
    const solidPoint = (id) =>
      page.evaluate((id) => {
        const p = window.__reformas.useEditor.getState().doc.plan;
        const w = p.walls[id];
        const a = p.nodes[w.a];
        const b = p.nodes[w.b];
        const l = Math.hypot(b.x - a.x, b.y - a.y);
        const cuts = Object.values(p.openings)
          .filter((o) => o.wallId === id)
          .map((o) => [o.offset - o.width / 2, o.offset + o.width / 2])
          .sort((m, n) => m[0] - n[0]);
        let best = [0, 0];
        let from = 0;
        for (const [s, e] of [...cuts, [l, l]]) {
          if (s - from > best[1] - best[0]) best = [from, s];
          from = Math.max(from, e);
        }
        const t = (best[0] + best[1]) / 2 / l;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, nx: -(b.y - a.y) / l, ny: (b.x - a.x) / l };
      }, id);
    const drag = async (p, dx, dy) => {
      const q = await toPage(p);
      await page.mouse.move(q.x, q.y);
      await page.mouse.down();
      await page.mouse.move(q.x + dx, q.y + dy, { steps: 6 });
      await page.mouse.up();
    };
    const ends = async (id) => {
      const p = await plan();
      return JSON.stringify([p.nodes[p.walls[id].a], p.nodes[p.walls[id].b]]);
    };
    await page.keyboard.press('v');
    await page.getByRole('tab', { name: 'Propiedades' }).click();
    // Un tabique: se bloquea, no se arrastra, no se borra y lleva su candado; Ctrl+Mayús+L lo desbloquea.
    const tabId = Object.values(original.walls).find((w) => w.kind === 'tabique').id;
    await page.evaluate((id) => window.__reformas.useEditor.getState().select({ walls: [id] }), tabId);
    await act('Bloquear').click();
    check((await plan()).walls[tabId].locked === true && (await page.getByLabel('Grosor').isDisabled()) && (await page.getByLabel('Longitud (eje)').isDisabled()), 'Bloquear fija el tabique y desactiva sus medidas');
    const before = await ends(tabId);
    const mid = await solidPoint(tabId);
    await drag(mid, mid.nx * 40, mid.ny * 40);
    check((await ends(tabId)) === before, 'el tabique bloqueado no se mueve al arrastrarlo');
    check(await page.locator('.canvas-notice').getByText(/Elemento bloqueado/).isVisible(), 'al arrastrarlo avisa de que está bloqueado');
    await page.keyboard.press('Delete');
    check(!!(await plan()).walls[tabId], 'Supr no borra el tabique bloqueado');
    check((await page.locator('.wall-lock').count()) === 1 && (await page.getByText('Bloqueado', { exact: true }).isVisible()), 'el tabique bloqueado lleva un candado en el plano y en el panel');
    await shot('tabique-bloqueado');
    await page.keyboard.press('Control+Shift+L');
    check(!(await plan()).walls[tabId].locked && !(await page.getByLabel('Grosor').isDisabled()), 'Ctrl+Mayús+L desbloquea el tabique');
    // Una ventana: se bloquea, no se desliza, no se borra, y su muro tampoco se arrastra.
    const win = Object.values(original.openings).find((o) => o.kind === 'ventana');
    await page.evaluate((id) => window.__reformas.useEditor.getState().select({ openings: [id] }), win.id);
    await act('Bloquear').click();
    check((await plan()).openings[win.id].locked === true && (await page.getByLabel('Ancho').isDisabled()), 'Bloquear fija la ventana y desactiva sus medidas');
    const wq = await page.evaluate((o) => {
      const p = window.__reformas.useEditor.getState().doc.plan;
      const w = p.walls[o.wallId];
      const a = p.nodes[w.a];
      const b = p.nodes[w.b];
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      return { x: a.x + ((b.x - a.x) * o.offset) / l, y: a.y + ((b.y - a.y) * o.offset) / l, ux: (b.x - a.x) / l, uy: (b.y - a.y) / l };
    }, win);
    await drag(wq, wq.ux * 50, wq.uy * 50);
    check((await plan()).openings[win.id].offset === win.offset, 'la ventana bloqueada no se desliza por el muro');
    await page.keyboard.press('Delete');
    check(!!(await plan()).openings[win.id] && (await page.locator('.opening-lock').count()) === 1, 'Supr no la borra, y lleva su candado');
    const wallBefore = await ends(win.wallId);
    const wm = await solidPoint(win.wallId);
    await drag(wm, wm.nx * 40, wm.ny * 40);
    check((await ends(win.wallId)) === wallBefore && (await page.locator('.canvas-notice').getByText(/ventana bloqueada/).isVisible()), 'su muro tampoco se arrastra, y avisa');
    await page.evaluate((id) => window.__reformas.useEditor.getState().select({ openings: [id] }), win.id);
    await page.keyboard.press('Control+Shift+L');
    check(!(await plan()).openings[win.id].locked, 'Ctrl+Mayús+L desbloquea la ventana');
    // Un tabique que acaba en otro muro: con ese muro bloqueado, el tabique se arrastra y su punta se desliza por él.
    const tee = await state(() => {
      const p = window.__reformas.useEditor.getState().doc.plan;
      const at = (nid) => Object.values(p.walls).filter((w) => w.a === nid || w.b === nid);
      for (const t of Object.values(p.walls)) {
        if (t.kind === 'separacion') continue;
        for (const nid of [t.a, t.b]) {
          const host = at(nid).filter((w) => w.id !== t.id);
          if (host.length !== 2 || host[0].kind !== host[1].kind || host[0].thickness !== host[1].thickness) continue;
          const o = p.nodes[nid];
          const dir = (w) => {
            const e = p.nodes[w.a === nid ? w.b : w.a];
            const l = Math.hypot(e.x - o.x, e.y - o.y);
            return { x: (e.x - o.x) / l, y: (e.y - o.y) / l };
          };
          const [d1, d2] = host.map(dir);
          if (Math.abs(d1.x * d2.y - d1.y * d2.x) < 0.01 && d1.x * d2.x + d1.y * d2.y < 0) return { tab: t.id, node: nid, host: host.map((w) => w.id), d: d1 };
        }
      }
      return null;
    });
    check(!!tee, 'hay un muro que acaba en otro (en T)');
    await page.evaluate((ids) => window.__reformas.useEditor.getState().select({ walls: ids }), tee.host);
    check((await act('Bloquear').getAttribute('title')).startsWith('Bloquear'), 'con dos muros, la barra ofrece bloquearlos');
    await act('Bloquear').click();
    const fr = await page.evaluate((id) => window.__reformas.nodeFreedom(window.__reformas.useEditor.getState().doc.plan, id), tee.node);
    check(fr.kind === 'slide', `la punta del muro en T se puede deslizar por el bloqueado (${fr.kind})`);
    const t0 = (await plan()).nodes[tee.node];
    // Hacia el lado con más sitio para deslizarse.
    const room = (q) => Math.hypot(q.x - t0.x, q.y - t0.y);
    const dir = room(fr.from) > room(fr.to) ? { x: fr.from.x - t0.x, y: fr.from.y - t0.y } : { x: fr.to.x - t0.x, y: fr.to.y - t0.y };
    const dl = Math.hypot(dir.x, dir.y);
    const tm = await solidPoint(tee.tab);
    const zoom = await state(() => window.__reformas.useEditor.getState().view.zoom);
    const px = Math.min(30, (dl / 2) * zoom);
    await drag(tm, (dir.x / dl) * px, (dir.y / dl) * px);
    const t1 = (await plan()).nodes[tee.node];
    const along = (t1.x - t0.x) * tee.d.x + (t1.y - t0.y) * tee.d.y;
    const off = Math.abs((t1.x - t0.x) * tee.d.y - (t1.y - t0.y) * tee.d.x);
    check(Math.abs(along) > 3 && off < 0.01, `al arrastrar el muro en T, su punta se desliza por el bloqueado (${Math.round(Math.abs(along))} cm a lo largo, ${off.toFixed(3)} fuera)`);
    await shot('tabique-desliza');
    // Todo como estaba.
    await page.evaluate((p) => window.__reformas.useEditor.getState().commitPlan(() => p), original);
    await state(() => window.__reformas.useEditor.getState().select({}));
  }

  // ---------------------------------------------------------------------------
  // Girar la vista 2D: el plano no cambia, los textos se leen derechos y se sigue trabajando igual (clic,
  // recuadro de selección). Se guarda con el proyecto y la hoja impresa sale girada igual.
  {
    const view = () => state(() => window.__reformas.useEditor.getState().view);
    const planJson = () => state(() => JSON.stringify(window.__reformas.useEditor.getState().doc.plan));
    const plan0 = await planJson();
    const past0 = await state(() => window.__reformas.useEditor.getState().past.length);
    await page.keyboard.press('v');
    await state(() => window.__reformas.useEditor.getState().select({}));
    // Controles de la vista, juntos abajo a la derecha: acercar y alejar sobre el centro, y encajar.
    {
      await page.keyboard.press('f');
      const vf = await view();
      await page.getByRole('button', { name: 'Acercar', exact: true }).click();
      const vIn = await view();
      await page.getByRole('button', { name: 'Alejar', exact: true }).click();
      const vOut = await view();
      check(
        Math.abs(vIn.zoom / vf.zoom - 1.25) < 1e-6 && Math.abs(vOut.zoom / vf.zoom - 1) < 1e-9 && Math.abs(vIn.x - vf.x) < 1e-6 && Math.abs(vIn.y - vf.y) < 1e-6,
        `los botones acercan y alejan sobre el centro (${vf.zoom.toFixed(3)} → ${vIn.zoom.toFixed(3)} → ${vOut.zoom.toFixed(3)})`,
      );
      await page.getByRole('button', { name: 'Acercar', exact: true }).click();
      await page.getByRole('button', { name: 'Encajar el plano en la pantalla' }).click();
      const vFit = await view();
      check(vFit.zoom === vf.zoom && vFit.x === vf.x && vFit.y === vf.y, 'el botón Encajar devuelve todo el plano a la pantalla');
    }
    await page.keyboard.press('f');
    const v0 = await view();
    await page.getByRole('button', { name: 'Girar la vista 90° a la derecha' }).click();
    const v1 = await view();
    check(v1.rot === 90 && v1.x === v0.x && v1.y === v0.y && v1.zoom === v0.zoom, `el botón gira la vista 90° alrededor del centro (${v1.rot}°)`);
    check((await planJson()) === plan0 && (await state(() => window.__reformas.useEditor.getState().past.length)) === past0, 'girar la vista no cambia el plano ni se deshace');
    check(/rotate\(90\)/.test(await page.locator('g.plan-view').getAttribute('transform')), 'el dibujo del plano va girado');
    const labelT = await page.locator('.room-labels > g').first().getAttribute('transform');
    check(/rotate\(-90\)/.test(labelT), `los nombres de las estancias se leen derechos (${labelT})`);
    check((await page.locator('.view-compass').textContent()).includes('90°'), 'la brújula del plano dice cuánto está girada');
    check((await state(() => window.__reformas.useEditor.getState().meta.viewRotation)) === 90, 'el giro se guarda con el proyecto');
    await page.keyboard.press('f');
    await shot('vista-girada');
    // Clic sobre un muro en la vista girada: se selecciona ese muro.
    const target = await state(() => {
      const p = window.__reformas.useEditor.getState().doc.plan;
      const w = Object.values(p.walls)
        .filter((w) => w.kind !== 'separacion' && !Object.values(p.openings).some((o) => o.wallId === w.id))
        .sort((m, n) => Math.hypot(p.nodes[n.b].x - p.nodes[n.a].x, p.nodes[n.b].y - p.nodes[n.a].y) - Math.hypot(p.nodes[m.b].x - p.nodes[m.a].x, p.nodes[m.b].y - p.nodes[m.a].y))[0];
      return { id: w.id, x: (p.nodes[w.a].x + p.nodes[w.b].x) / 2, y: (p.nodes[w.a].y + p.nodes[w.b].y) / 2 };
    });
    const tq = await toPage(target);
    await page.mouse.click(tq.x, tq.y);
    const picked = await state(() => window.__reformas.useEditor.getState().selection.walls);
    check(picked.length === 1 && picked[0] === target.id, `con la vista girada, un clic en un muro lo selecciona (${picked.join(', ')})`);
    await page.keyboard.press('Escape');
    // Recuadro de selección: el de la pantalla, aunque la vista esté girada. Todo el lienzo: todos los muros.
    const cv = await page.locator('.canvas').boundingBox();
    await page.mouse.move(cv.x + 10, cv.y + cv.height - 10);
    await page.mouse.down();
    await page.mouse.move(cv.x + cv.width - 10, cv.y + 10, { steps: 8 });
    check((await page.locator('svg.canvas-svg > rect.marquee').count()) === 1, 'el recuadro de selección se dibuja derecho en pantalla');
    await page.mouse.up();
    const sel = await state(() => {
      const s = window.__reformas.useEditor.getState();
      return [s.selection.walls.length, Object.keys(s.doc.plan.walls).length];
    });
    check(sel[0] === sel[1], `el recuadro selecciona lo que se ve dentro en pantalla (${sel[0]} de ${sel[1]} muros)`);
    await page.keyboard.press('Escape');
    // Mayús + rueda: poco a poco (5° por paso).
    await page.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2);
    await page.keyboard.down('Shift');
    await page.mouse.wheel(0, 100);
    await page.mouse.wheel(0, 100);
    await page.keyboard.up('Shift');
    await page.waitForTimeout(150);
    check((await view()).rot === 100, `Mayús + rueda gira la vista poco a poco (${(await view()).rot}°)`);
    await page.keyboard.press('<');
    check((await view()).rot === 10, `«<» gira la vista 90° a la izquierda (${(await view()).rot}°)`);
    await page.keyboard.press('>');
    check((await view()).rot === 100, `«>» gira la vista 90° a la derecha (${(await view()).rot}°)`);
    // La hoja impresa sale girada como la pantalla (se puede quitar).
    await state(() => window.__reformas.useEditor.getState().setViewRotation(90));
    await page.keyboard.press('Control+p');
    const dlg = page.locator('dialog[open]');
    await dlg.getByTestId('sheet-preview').waitFor();
    const rotCheck = dlg.getByRole('checkbox', { name: /Girado como en pantalla \(90°\)/ });
    const src1 = decodeURIComponent(await dlg.getByTestId('sheet-preview').getAttribute('src'));
    check((await rotCheck.isChecked()) && /class="sheet-plan" transform="[^"]*rotate\(90\)"/.test(src1), 'la hoja sale girada como la vista');
    await rotCheck.uncheck();
    await page.waitForTimeout(200);
    const src2 = decodeURIComponent(await dlg.getByTestId('sheet-preview').getAttribute('src'));
    check(!/class="sheet-plan" transform="[^"]*rotate\(/.test(src2), 'sin marcar, la hoja sale derecha');
    await dlg.getByRole('button', { name: 'Cerrar' }).last().click();
    // La brújula la vuelve a poner derecha.
    await page.locator('.view-compass').click();
    check((await view()).rot === 0 && (await page.locator('.view-compass').count()) === 0, 'la brújula vuelve a poner la vista derecha');
    check(!/rotate/.test(await page.locator('g.plan-view').getAttribute('transform')), 'sin girar, el dibujo va como siempre');
  }

  // ---------------------------------------------------------------------------
  // Versiones: guardar los cambios en la versión abierta sin crear otra, editar su nombre y su nota, y
  // borrarla con confirmación.
  {
    const vs = () => state(() => window.__reformas.useEditor.getState().versions.map((v) => ({ id: v.id, number: v.number, name: v.name, note: v.note })));
    const start = (await vs()).length;
    await page.getByRole('tab', { name: /Versiones/ }).click();
    await page.keyboard.press('Control+s');
    await page.getByRole('dialog').getByLabel('Nombre', { exact: true }).fill('Prueba de edición');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await page.waitForFunction((n) => window.__reformas.useEditor.getState().versions.length === n, start + 1);
    const mine = (await vs()).at(-1);
    const furnBefore = await state(() => Object.keys(window.__reformas.useEditor.getState().doc.plan.furniture).length);
    // Un cambio en el plano: se borra un mueble.
    await state(() => {
      const st = window.__reformas.useEditor.getState();
      st.select({ furniture: [Object.keys(st.doc.plan.furniture)[0]] });
    });
    await page.keyboard.press('Delete');
    await page.waitForFunction((n) => Object.keys(window.__reformas.useEditor.getState().doc.plan.furniture).length === n, furnBefore - 1);
    await page.getByRole('tab', { name: /Versiones/ }).click();
    // Desde Ctrl+S también se ofrece guardar en la versión abierta.
    await page.keyboard.press('Control+s');
    const offer = page.getByRole('button', { name: `Guardar los cambios en la versión ${mine.number} · ${mine.name}` });
    check(await offer.isVisible(), 'al guardar, ofrece guardar los cambios en la versión abierta');
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await page.getByRole('button', { name: `Guardar en la v${mine.number}…` }).click();
    const dlg = page.getByRole('dialog');
    check(await dlg.getByLabel('Guardar en ella el plano del borrador').isChecked(), 'el diálogo viene con «Guardar en ella el plano del borrador» marcado');
    await dlg.getByLabel('Nombre', { exact: true }).fill('Sin un mueble');
    await shot('version-guardar-en');
    await dlg.getByRole('button', { name: 'Guardar cambios' }).click();
    await page.waitForFunction((id) => window.__reformas.useEditor.getState().versions.find((v) => v.id === id)?.name === 'Sin un mueble', mine.id);
    const saved = await page.evaluate(async (id) => {
      const { useEditor } = window.__reformas;
      const st = useEditor.getState();
      const files = await st.repo.listVersions(st.dir);
      const f = files.find((v) => v.id === id);
      return { count: st.versions.length, furn: Object.keys(f.plan.furniture).length, edited: !!f.edited, base: st.baseVersion === id, saveBtn: !!document.querySelector('.btn-primary[title="Ctrl+S"]') };
    }, mine.id);
    check(saved.count === start + 1 && saved.furn === furnBefore - 1 && saved.edited && saved.base, `guarda el borrador en la versión ${mine.number} sin crear otra (${saved.count} versiones, ${saved.furn} muebles)`);
    check(!saved.saveBtn && (await page.getByText('Sin cambios desde esa versión.').isVisible()), 'el borrador queda sin cambios respecto a ella');

    // Editar el nombre y la nota.
    await page.getByRole('button', { name: `Editar la versión ${mine.number}` }).click();
    check((await dlg.getByLabel('Nombre', { exact: true }).inputValue()) === 'Sin un mueble', 'el diálogo de editar trae el nombre de la versión');
    check(await dlg.getByText('Su plano es igual que el del borrador.').isVisible(), 'si el plano es igual, no ofrece sustituirlo');
    await dlg.getByLabel(/Nota/).fill('Nota cambiada');
    await dlg.getByRole('button', { name: 'Guardar cambios' }).click();
    await page.waitForFunction((id) => window.__reformas.useEditor.getState().versions.find((v) => v.id === id)?.note === 'Nota cambiada', mine.id);
    check(await page.locator('.version-list li').filter({ hasText: 'Sin un mueble' }).getByText('Nota cambiada').isVisible(), 'cambia la nota de la versión');
    await shot('versiones-editadas');


    // Eliminar, con confirmación: primero se cancela.
    await page.getByRole('button', { name: `Eliminar la versión ${mine.number}` }).click();
    await dlg.getByText(`Se borra del proyecto la versión ${mine.number} · «Sin un mueble»`).waitFor();
    await shot('version-eliminar');
    await dlg.getByRole('button', { name: 'Cancelar' }).click();
    check((await vs()).length === start + 1, 'al cancelar, la versión sigue');
    await page.getByRole('button', { name: `Eliminar la versión ${mine.number}` }).click();
    await dlg.getByRole('button', { name: 'Eliminar', exact: true }).click();
    await page.waitForFunction((n) => window.__reformas.useEditor.getState().versions.length === n, start);
    const gone = await page.evaluate(async (id) => {
      const st = window.__reformas.useEditor.getState();
      return { onDisk: (await st.repo.listVersions(st.dir)).some((v) => v.id === id), base: st.baseVersion, furn: Object.keys(st.doc.plan.furniture).length };
    }, mine.id);
    check(!gone.onDisk && gone.base === null && gone.furn === furnBefore - 1, 'elimina la versión del disco; el borrador no cambia');
  }

  // La versión de referencia: una para las obras, el presupuesto, la hoja y la comparación.
  {
    const vs = () => state(() => window.__reformas.useEditor.getState().versions.map((v) => ({ id: v.id, number: v.number })));
    await page.getByRole('tab', { name: /Versiones/ }).click();
    const refSel = page.locator('.version-ref').getByLabel('Comparar con');
    if ((await vs()).length === 1) check(await refSel.isDisabled(), 'con una sola versión, «Comparar con» no deja elegir otra');
    while ((await vs()).length < 2) {
      const n = (await vs()).length;
      await page.keyboard.press('Control+s');
      await page.getByRole('dialog').getByLabel('Nombre', { exact: true }).fill(`Referencia ${n + 1}`);
      await page.getByRole('button', { name: 'Guardar', exact: true }).click();
      await page.waitForFunction((k) => window.__reformas.useEditor.getState().versions.length === k, n + 1);
    }
    const all = await vs();
    const last = all.at(-1);
    await refSel.selectOption(last.id);
    await page.waitForFunction((id) => window.__reformas.useEditor.getState().meta.refVersion === id, last.id);
    check(await page.locator('.version-list li').first().getByText('Referencia', { exact: true }).isVisible(), 'la versión elegida en «Comparar con» sale marcada como referencia');
    await shot('version-referencia');
    await page.keyboard.press('o');
    await page.waitForFunction((id) => window.__reformas.useEditor.getState().obrasRef === id, last.id);
    check((await page.locator('.obras-legend').getByLabel('Comparar con').inputValue()) === last.id, 'las obras se ven respecto a ella');
    await page.keyboard.press('o');
    await page.waitForFunction(() => window.__reformas.useEditor.getState().saveState === 'saved');
    const metaRef = await page.evaluate(async () => {
      const st = window.__reformas.useEditor.getState();
      return (await st.repo.load(st.dir)).meta.refVersion;
    });
    check(metaRef === last.id, 'y se guarda con el proyecto');
    await page.getByRole('tab', { name: 'Medidas' }).click();
    await page.getByRole('button', { name: /Comparar versiones/ }).click();
    check((await page.locator('.compare-table thead th.is-ref').innerText()).includes(`v${last.number}`), 'Comparar versiones mide las diferencias respecto a ella');
    await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).last().click();
    await page.getByRole('tab', { name: /Versiones/ }).click();
    await page.getByRole('button', { name: `Eliminar la versión ${last.number}` }).click();
    const conf = page.getByRole('dialog');
    check(await conf.getByText(new RegExp(`Es la versión de referencia: pasará a serlo la versión ${all[0].number}`)).isVisible(), 'al eliminarla, avisa de que era la de referencia');
    await conf.getByRole('button', { name: 'Eliminar', exact: true }).click();
    await page.waitForFunction((k) => window.__reformas.useEditor.getState().versions.length === k, all.length - 1);
    check(
      (await state(() => window.__reformas.useEditor.getState().meta.refVersion)) === undefined && (await refSel.inputValue()) === all[0].id,
      'y al eliminarla, la referencia vuelve a ser la primera',
    );
  }

  // ---------------------------------------------------------------------------
  // Grupos: las sillas con la mujer y el gato forman el «Comedor»; se selecciona entero con un clic, se
  // mueve, gira con G y con su tirador, se le pone nombre, se entra en un elemento, se desagrupa, se
  // deshace, se duplica y se borra la copia.
  {
    const members = (await furn()).filter((m) => m.type === 'silla' || m.figure).map((m) => m.id);
    const gs = () => state(() => Object.values(window.__reformas.useEditor.getState().doc.plan.groups));
    const sel = () => state(() => window.__reformas.useEditor.getState().selection.furniture);
    const frameOf = (gid) => page.evaluate((gid) => window.__reformas.groupFrame(window.__reformas.useEditor.getState().doc.plan, gid), gid);
    const pieces = () => page.evaluate((ids) => ids.map((id) => window.__reformas.useEditor.getState().doc.plan.furniture[id]), members);
    /** Un elemento que no quede bajo una viga (las vigas se cogen antes que los muebles de debajo). */
    const clickable = () =>
      page.evaluate((ids) => {
        const p = window.__reformas.useEditor.getState().doc.plan;
        const beams = Object.values(p.structure).filter((e) => e.kind === 'viga');
        const clear = (m) =>
          beams.every((e) => {
            const r = (e.rotation * Math.PI) / 180;
            const ux = { x: Math.cos(r), y: Math.sin(r) };
            const dx = m.x - e.x;
            const dy = m.y - e.y;
            const along = Math.abs(dx * ux.x + dy * ux.y);
            const across = Math.abs(-dx * ux.y + dy * ux.x);
            return along > e.width / 2 + 20 || across > e.depth / 2 + 20;
          });
        return ids.map((id) => p.furniture[id]).find(clear) ?? null;
      }, members);
    /** Posición de cada elemento respecto al primero. */
    const rel = (list) => list.map((m) => ({ x: m.x - list[0].x, y: m.y - list[0].y }));
    const nFurn = (await furn()).length;
    await page.getByRole('button', { name: '2D', exact: true }).click().catch(() => undefined);
    await page.evaluate((ids) => window.__reformas.useEditor.getState().select({ furniture: ids }), members);
    await page.getByRole('tab', { name: 'Propiedades' }).click();
    await page.getByRole('button', { name: 'Agrupar' }).click();
    let [g] = await gs();
    check(g && (await sel()).length === members.length, `agrupa ${members.length} elementos (sillas y habitantes)`);
    check(await page.getByRole('heading', { name: 'Grupo', exact: true }).isVisible(), 'el panel muestra el grupo');
    // Un clic en un elemento coge el grupo entero.
    await state(() => window.__reformas.useEditor.getState().select({}));
    const first = await clickable();
    check(!!first, 'hay un elemento del grupo fuera de la viga');
    await clickWorld({ x: first.x, y: first.y });
    check((await sel()).length === members.length, 'un clic en una silla selecciona todo el grupo');
    // Se arrastra entero (con Mayús, sin imán): se mueve lo arrastrado y no se deforma.
    const before = await pieces();
    const f0 = await frameOf(g.id);
    const a = await toPage({ x: first.x, y: first.y });
    const b = await toPage({ x: first.x + 40, y: first.y - 60 });
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.keyboard.down('Shift');
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    const moved = await pieces();
    const f1 = await frameOf(g.id);
    const same = (p, q) => p.every((v, i) => Math.abs(v.x - q[i].x) < 0.6 && Math.abs(v.y - q[i].y) < 0.6);
    check(Math.abs(f1.x - f0.x - 40) < 2 && Math.abs(f1.y - f0.y + 60) < 2 && same(rel(moved), rel(before)), `arrastra el grupo entero sin deformarlo (${Math.round(f1.x - f0.x)}, ${Math.round(f1.y - f0.y)} cm)`);
    // G lo gira 90° alrededor de su centro.
    await page.keyboard.press('g');
    const turned = await pieces();
    [g] = await gs();
    const f2 = await frameOf(g.id);
    const rot = (v) => ({ x: -v.y, y: v.x });
    check(
      same(rel(turned), rel(moved).map(rot)) && Math.abs(f2.x - f1.x) < 0.6 && Math.abs(f2.y - f1.y) < 0.6 && turned.every((m, i) => (m.rotation - moved[i].rotation + 360) % 360 === 90),
      `G gira el grupo 90° alrededor de su centro (ahora a ${g.rotation}°)`,
    );
    // Con el tirador, a 45° más.
    const target = (g.rotation + 45) % 360;
    const handle = await page.evaluate((gid) => {
      const s = window.__reformas.useEditor.getState();
      const fr = window.__reformas.groupFrame(s.doc.plan, gid);
      const px = 1 / s.view.zoom;
      const r = (fr.rotation * Math.PI) / 180;
      const uy = { x: -Math.sin(r), y: Math.cos(r) };
      const d = fr.depth / 2 + 8 * px + 22 * px;
      return { x: fr.x + uy.x * d, y: fr.y + uy.y * d, cx: fr.x, cy: fr.y };
    }, g.id);
    const h = await toPage(handle);
    const ang = ((target + 90) * Math.PI) / 180;
    const to = await toPage({ x: handle.cx + Math.cos(ang) * 200, y: handle.cy + Math.sin(ang) * 200 });
    await page.mouse.move(h.x, h.y);
    await page.mouse.down();
    await page.mouse.move((h.x + to.x) / 2, (h.y + to.y) / 2, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
    [g] = await gs();
    check(g.rotation === target && (await sel()).length === members.length, `el tirador gira el grupo (${g.rotation}°)`);
    // Nombre.
    await page.getByLabel('Nombre del grupo').fill('Comedor');
    await page.getByLabel('Nombre del grupo').press('Enter');
    [g] = await gs();
    check(g.name === 'Comedor' && (await page.getByRole('heading', { name: 'Comedor' }).isVisible()), 'le pone nombre al grupo');
    await page.waitForTimeout(200);
    await shot('grupo');
    // Doble clic: solo ese elemento, y el panel dice de qué grupo es.
    const one = await clickable();
    const p1 = await toPage({ x: one.x, y: one.y });
    await page.mouse.dblclick(p1.x, p1.y);
    const only = await sel();
    check(only.length === 1 && members.includes(only[0]) && (await page.getByText('Forma parte del grupo').isVisible()), 'doble clic selecciona un solo elemento del grupo');
    await shot('grupo-elemento');
    await page.getByRole('button', { name: 'Seleccionar el grupo' }).click();
    check((await sel()).length === members.length, '«Seleccionar el grupo» vuelve a cogerlo entero');
    // Desagrupar (Ctrl+Mayús+G) y deshacer.
    await page.keyboard.press('Control+Shift+G');
    check((await gs()).length === 0 && (await sel()).length === members.length && (await page.getByRole('button', { name: 'Agrupar' }).isVisible()), 'Ctrl+Mayús+G desagrupa (siguen seleccionados)');
    await page.keyboard.press('Control+z');
    [g] = await gs();
    check(g?.name === 'Comedor', 'deshacer vuelve a agrupar, con su nombre');
    // Duplicar el grupo da otro grupo; se borra la copia.
    await page.evaluate((ids) => window.__reformas.useEditor.getState().select({ furniture: ids }), members);
    await page.keyboard.press('Control+d');
    const two = await gs();
    check(two.length === 2 && (await furn()).length === nFurn + members.length, 'duplicar el grupo crea otro grupo con sus copias');
    await act('Eliminar').click();
    check((await gs()).length === 1 && (await furn()).length === nFurn, '«Eliminar», en la barra, borra la copia entera');
    await state(() => window.__reformas.useEditor.getState().select({}));
    await page.getByRole('tab', { name: 'Propiedades' }).click();
    check((await page.getByText(/· 1 grupo/).count()) === 1, 'el resumen cuenta los grupos');
  }

  // ---------------------------------------------------------------------------
  // Barra de acciones y menú contextual: los mismos cinco botones para todo; un mueble bloqueado no se
  // mueve, ni gira, ni se borra; las secciones plegadas se recuerdan; el clic derecho ofrece lo mismo
  // junto al objeto (y partir el muro o nombrar la estancia). Se trabaja fuera de la casa, con un sofá
  // y un muro nuevos, y al final se deja el plano como estaba.
  {
    const saved = await state(() => JSON.stringify(window.__reformas.useEditor.getState().doc.plan));
    const nFurn = (await furn()).length;
    const at = await state(() => {
      const s = window.__reformas.useEditor.getState();
      const xs = Object.values(s.doc.plan.nodes).map((n) => n.x);
      const ys = Object.values(s.doc.plan.nodes).map((n) => n.y);
      const x = Math.max(...xs) + 500;
      const y = (Math.min(...ys) + Math.max(...ys)) / 2;
      s.setView({ ...s.view, x: x + 120, y, rot: 0, zoom: Math.max(s.view.zoom, 0.8) });
      const id = 'f-u2b';
      s.commitPlan((p) => ({ ...p, furniture: { ...p.furniture, [id]: { id, type: 'sofa-3', label: '', x, y, rotation: 0, width: 210, depth: 90, height: 85, elevation: 0, mirror: false } } }));
      s.select({ furniture: [id] });
      return { x, y, id };
    });
    const sofa = () => page.evaluate((id) => window.__reformas.useEditor.getState().doc.plan.furniture[id], at.id);
    await page.getByRole('tab', { name: 'Propiedades' }).click();
    const bar = page.getByRole('toolbar', { name: 'Acciones' });
    check((await bar.getByRole('button').count()) === 5 && (await act('Girar').isVisible()) && (await act('Reflejar').isVisible()), 'Propiedades empieza con la barra de acciones: Girar, Reflejar, Duplicar, Bloquear y Eliminar');
    // Girar y reflejar desde la barra; se deshacen.
    await act('Girar').click();
    await act('Reflejar').click();
    check((await sofa()).rotation === 90 && (await sofa()).mirror === true, '«Girar» gira el sofá 90° y «Reflejar» lo refleja');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    check((await sofa()).rotation === 0 && !(await sofa()).mirror, 'y se deshacen');
    // Bloquear: no se arrastra, ni se borra; sus medidas no se cambian; lleva candado.
    await act('Bloquear').click();
    check((await sofa()).locked === true && (await page.getByLabel('Ancho').isDisabled()) && (await page.locator('.furniture-lock').count()) === 1, '«Bloquear» fija el sofá, desactiva sus medidas y le pone un candado');
    const grab = await toPage(at);
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x + 60, grab.y + 40, { steps: 6 });
    await page.mouse.up();
    check((await sofa()).x === at.x && (await page.locator('.canvas-notice').getByText(/Está bloqueado/).isVisible()), 'el sofá bloqueado no se mueve al arrastrarlo, y avisa');
    check((await act('Eliminar').getAttribute('aria-disabled')) === 'true', '«Eliminar» sale apagado con el sofá bloqueado');
    // Apagado (aria-disabled), sigue respondiendo: dice por qué no se puede.
    await act('Eliminar').click({ force: true });
    await page.keyboard.press('Delete');
    check(!!(await sofa()) && (await page.locator('.canvas-notice').getByText(/para borrarlo/).isVisible()), 'ni «Eliminar» ni Supr lo borran; al pulsarlo dice por qué');
    await shot('mueble-bloqueado');
    await act('Bloquear').click();
    check(!(await sofa()).locked && (await act('Bloquear').getAttribute('aria-pressed')) === 'false', 'volver a pulsar «Bloquear» lo desbloquea');
    // Las secciones plegables se recuerdan: «Medidas» plegada en el sofá sigue plegada en un muro.
    await page.locator('.fold-title', { hasText: 'Medidas' }).click();
    check(!(await page.getByLabel('Ancho').isVisible()), 'se pliega «Medidas»');
    await page.keyboard.press('t');
    const wa = await toPage({ x: at.x + 260, y: at.y - 150 });
    const wb = await toPage({ x: at.x + 260, y: at.y + 150 });
    await page.mouse.click(wa.x, wa.y);
    await page.mouse.click(wb.x, wb.y);
    await page.keyboard.press('Escape');
    await page.keyboard.press('v');
    const wallId = await state(() => {
      const p = window.__reformas.useEditor.getState().doc.plan;
      const xs = Object.values(p.nodes).map((n) => n.x);
      const far = Math.max(...xs);
      return Object.values(p.walls).find((w) => p.nodes[w.a].x === far && p.nodes[w.b].x === far)?.id ?? null;
    });
    check(!!wallId, 'se dibuja un muro de prueba junto al sofá');
    await page.evaluate((id) => window.__reformas.useEditor.getState().select({ walls: [id] }), wallId);
    await page.getByRole('tab', { name: 'Propiedades' }).click();
    const folds = await state(() => localStorage.getItem('reformas.folds'));
    check(!(await page.getByLabel('Grosor').isVisible()) && /"medidas":false/.test(folds ?? ''), `en el muro, «Medidas» sigue plegada (${folds})`);
    await page.locator('.fold-title', { hasText: 'Medidas' }).click();
    check(await page.getByLabel('Grosor').isVisible(), 'y se vuelve a abrir');
    // Clic derecho en el sofá: lo selecciona y ofrece sus acciones.
    await page.mouse.click(grab.x, grab.y, { button: 'right' });
    const menu = page.getByRole('menu', { name: 'Acciones' });
    await menu.waitFor();
    const labels = await menu.getByRole('menuitem').allInnerTexts();
    check(
      (await state(() => window.__reformas.useEditor.getState().selection.furniture.join())) === at.id && ['Duplicar', 'Girar', 'Reflejar', 'Bloquear', 'Eliminar'].every((l) => labels.some((t) => t.startsWith(l))),
      `el clic derecho en el sofá lo selecciona y ofrece sus acciones (${labels.map((t) => t.split('\n')[0]).join(', ')})`,
    );
    await shot('menu-contextual');
    await page.keyboard.press('Escape');
    check(!(await menu.isVisible()), 'Esc cierra el menú');
    await page.mouse.click(grab.x, grab.y, { button: 'right' });
    await menu.getByRole('menuitem', { name: /^Duplicar/ }).click();
    const copy = await state(() => window.__reformas.useEditor.getState().selection.furniture[0]);
    check((await furn()).length === nFurn + 2 && copy !== at.id && !(await menu.isVisible()), '«Duplicar» del menú crea una copia y la selecciona');
    await page.mouse.click(grab.x, grab.y, { button: 'right' });
    await menu.getByRole('menuitem', { name: /^Bloquear/ }).click();
    await page.mouse.click(grab.x, grab.y, { button: 'right' });
    check((await sofa()).locked === true && (await menu.getByRole('menuitem', { name: /^Desbloquear/ }).isVisible()) && (await menu.getByRole('menuitem', { name: /^Eliminar/ }).count()) === 0, 'bloqueado, el menú ofrece «Desbloquear» y ya no «Eliminar»');
    await menu.getByRole('menuitem', { name: /^Desbloquear/ }).click();
    check(!(await sofa()).locked, '«Desbloquear» lo desbloquea');
    // Clic derecho en el muro: «Partir aquí» lo parte por ese punto.
    const walls0 = (await counts()).walls;
    const mid = await toPage({ x: at.x + 260, y: at.y + 50 });
    await page.mouse.click(mid.x, mid.y, { button: 'right' });
    await menu.getByRole('menuitem', { name: 'Partir aquí' }).click();
    const nodeSel = await state(() => window.__reformas.useEditor.getState().selection.nodes);
    check((await counts()).walls === walls0 + 1 && nodeSel.length === 1, '«Partir aquí» parte el muro por donde se pulsó y selecciona el nudo');
    // Clic derecho en una estancia: «Nombrar estancia» lleva al campo del nombre.
    await page.evaluate((json) => window.__reformas.useEditor.getState().commitPlan(() => JSON.parse(json)), saved);
    await page.evaluate(() => window.__reformas.useEditor.getState().fitView());
    // Una estancia cuya etiqueta no tenga nada encima.
    const room = await state(() => {
      const { useEditor, detectRooms } = window.__reformas;
      const p = useEditor.getState().doc.plan;
      const things = [...Object.values(p.furniture), ...Object.values(p.structure), ...Object.values(p.fixtures)];
      const clear = (q) => things.every((m) => Math.hypot(m.x - q.x, m.y - q.y) > Math.max(m.width ?? 30, m.depth ?? 30) / 2 + 40);
      return detectRooms(p).rooms.find((r) => clear(r.labelAt)) ?? null;
    });
    check(!!room, 'hay una estancia con la etiqueta despejada');
    const rq = await toPage(room.labelAt);
    await page.mouse.click(rq.x, rq.y, { button: 'right' });
    await menu.getByRole('menuitem', { name: 'Nombrar estancia' }).click();
    await page.waitForTimeout(100);
    const focused = await state(() => document.activeElement?.closest('.panel-section') !== null && document.activeElement?.tagName === 'INPUT');
    check(focused, '«Nombrar estancia» lleva al campo del nombre');
    await page.keyboard.press('Escape');
    check((await furn()).length === nFurn, 'el plano queda como estaba');
  }

  // ---------------------------------------------------------------------------
  // Fase 6: aplicación instalable y sin conexión.
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel="manifest"]').href)).json());
  check(manifest.display === 'standalone' && manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'), `tiene manifiesto de aplicación instalable (${manifest.name})`);
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 20000 });
  const cachedFiles = await page.evaluate(async () => {
    const key = (await caches.keys()).find((k) => k.startsWith('reformas-'));
    return key ? (await (await caches.open(key)).keys()).length : 0;
  });
  check(cachedFiles >= 20, `el service worker guarda la aplicación (${cachedFiles} ficheros)`);
  // pdf.js (1,7 MB) no se descarga al instalar: se guarda la primera vez que se pide.
  const lazyPdf = await page.evaluate(async () => {
    const sw = await (await fetch('./sw.js')).text();
    const files = JSON.parse(sw.match(/const FILES = (.*);/)[1]);
    const lazy = JSON.parse(sw.match(/const LAZY = (.*);/)[1]);
    const url = lazy.find((f) => f.endsWith('.js'));
    if (url) await (await fetch(url)).blob();
    const key = (await caches.keys()).find((k) => k.startsWith('reformas-'));
    const kept = url && key ? !!(await (await caches.open(key)).match(url, { ignoreVary: true })) : false;
    return { installed: files.filter((f) => /pdf/.test(f)).length, lazy: lazy.length, kept };
  });
  check(lazyPdf.installed === 0 && lazyPdf.lazy >= 2 && lazyPdf.kept, `pdf.js no se instala de entrada y se guarda al usarlo (${JSON.stringify(lazyPdf)})`);
  await page.getByText('Borrador guardado').waitFor();
  await page.context().setOffline(true);
  await page.reload();
  await page.getByRole('heading', { name: 'Detección automática' }).waitFor({ timeout: 20000 });
  const offRooms = await rooms();
  check(offRooms.length === 3, `sin conexión, la aplicación abre y carga el proyecto (${offRooms.length} estancias)`);
  const kept = await state(() => {
    const p = window.__reformas.useEditor.getState().doc.plan;
    const g = Object.values(p.groups)[0];
    return g ? { name: g.name, n: Object.values(p.furniture).filter((m) => m.group === g.id).length } : null;
  });
  check(kept?.name === 'Comedor' && kept.n >= 2, `al recargar se conserva el grupo («${kept?.name}», ${kept?.n} elementos)`);
  await page.context().setOffline(false);

  // ---------------------------------------------------------------------------
  // Exportar e importar proyectos (.zip): el proyecto se exporta y, al importarlo, sale una copia igual.
  {
    const canon = () =>
      state(() => {
        const sort = (v) => (Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])])) : v);
        const s = window.__reformas.useEditor.getState();
        return JSON.stringify({ plan: sort(s.doc.plan), versions: s.versions.length, bg: !!s.bgImage });
      });
    const name = await state(() => window.__reformas.useEditor.getState().meta.name);
    const original = await canon();
    // Desde el proyecto abierto: Exportar › Proyecto entero.
    await page.getByRole('button', { name: 'Exportar' }).click();
    const [inside] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Proyecto entero (.zip)' }).click()]);
    check(inside.suggestedFilename() === `${name}.zip`, `desde el proyecto, Exportar › Proyecto entero descarga el .zip (${inside.suggestedFilename()})`);
    await page.getByRole('button', { name: /Proyectos/ }).click();
    await page.getByRole('heading', { name: 'Proyectos' }).waitFor();
    const escape = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);
    const card = (n) => page.locator('.project-card', { has: page.locator('.project-name', { hasText: new RegExp(`^${escape(n)}$`) }) });
    const [one] = await Promise.all([page.waitForEvent('download'), card(name).getByRole('button', { name: 'Exportar' }).click()]);
    const onePath = join(out, one.suggestedFilename());
    await one.saveAs(onePath);
    const head = readFileSync(onePath).subarray(0, 2).toString();
    check(one.suggestedFilename() === `${name}.zip` && head === 'PK', `exporta el proyecto en un .zip (${one.suggestedFilename()}, ${readFileSync(onePath).length} bytes)`);
    const [all] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar todos' }).click()]);
    const allPath = join(out, all.suggestedFilename());
    await all.saveAs(allPath);
    check(/^Reformas - proyectos \d{4}-\d{2}-\d{2}\.zip$/.test(all.suggestedFilename()) && readFileSync(allPath).length > readFileSync(onePath).length, `exporta todos los proyectos en un .zip (${all.suggestedFilename()})`);
    await page.getByTestId('import-file').setInputFiles(onePath);
    await page.locator('.import-report').waitFor();
    const report = await page.locator('.import-report').innerText();
    check(report.includes(`Importado «${name} (2)»`), `importa el .zip como una copia (${report.split('\n')[0]})`);
    await shot('proyecto-importado');
    await card(`${name} (2)`).locator('.project-open').click();
    await page.getByRole('heading', { name: `${name} (2)` }).waitFor();
    const copy = await canon();
    check(copy === original, `la copia importada tiene el mismo plano, versiones y fondo (${copy.length} caracteres)`);
    projectZip = onePath;
  }

  // ---------------------------------------------------------------------------
  // Tableta y móvil: en un teléfono (390 × 844, táctil) se abre el mismo proyecto. Las herramientas van
  // en una fila, el panel es una hoja con tirador, lo que no cabe en la cabecera está en el menú ⋮, se
  // acerca pellizcando, dos dedos mueven la vista (uno en vacío hace el recuadro de selección) y la
  // pulsación larga abre el menú contextual.
  if (projectZip) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const m = await ctx.newPage();
    m.on('pageerror', (e) => errors.push(`móvil: ${e}`));
    m.on('console', (msg) => msg.type() === 'error' && errors.push(`móvil: ${msg.text()}`));
    const mshot = (name) => m.screenshot({ path: join(out, `${String(++step).padStart(2, '0')}-${name}.png`) });
    const ms = (fn, arg) => m.evaluate(fn, arg);
    await m.goto(url);
    await m.getByRole('button', { name: /En este navegador/ }).click();
    await m.getByTestId('import-file').setInputFiles(projectZip);
    await m.locator('.import-report').waitFor();
    await m.locator('.project-open').first().click();
    await m.locator('.canvas').waitFor();
    await m.waitForTimeout(300);
    const tb = await m.locator('.toolbar').boundingBox();
    const hb = await m.locator('.editor-head').boundingBox();
    check(tb.width > tb.height && Math.abs(tb.y - (hb.y + hb.height)) < 2, `en el móvil, las herramientas van en una fila bajo la cabecera (${Math.round(tb.width)} × ${Math.round(tb.height)})`);
    check(!(await m.getByRole('button', { name: 'Guardar versión' }).isVisible()) && (await m.getByRole('button', { name: 'Más opciones' }).isVisible()), 'la cabecera es compacta: Guardar versión pasa al menú ⋮');
    await m.getByRole('button', { name: 'Más opciones' }).click();
    const moreItems = await m.getByRole('menu').getByRole('menuitem').allInnerTexts();
    check(['Guardar versión', 'Exportar: Plano a escala', 'Atajos de teclado', 'Tema'].every((t) => moreItems.some((x) => x.startsWith(t))), `el menú ⋮ lleva guardar, exportar, atajos y tema (${moreItems.length} opciones)`);
    await mshot('movil-menu');
    await m.getByRole('menuitem', { name: /^Atajos de teclado/ }).click();
    const keys = m.getByRole('dialog', { name: 'Atajos de teclado' });
    check(/Pulsación larga/.test(await keys.innerText()), 'en el móvil, los atajos dicen también lo que se hace con el dedo');
    await keys.getByRole('button', { name: 'Cerrar' }).last().click();
    // Pellizcar: dos dedos que se separan del doble acercan el doble.
    const box = await m.locator('.canvas').boundingBox();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const cdp = await ctx.newCDPSession(m);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i + 1 })) });
    const mview = () => ms(() => window.__reformas.useEditor.getState().view);
    const mplan = () => ms(() => JSON.stringify(window.__reformas.useEditor.getState().doc.plan));
    const z0 = (await mview()).zoom;
    const plan0 = await mplan();
    await touch('touchStart', [{ x: cx - 30, y: cy }, { x: cx + 30, y: cy }]);
    for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: cx - 30 - i * 5, y: cy }, { x: cx + 30 + i * 5, y: cy }]);
    await touch('touchEnd', []);
    const z1 = (await mview()).zoom;
    check(Math.abs(z1 / z0 - 2) < 0.05 && (await mplan()) === plan0, `pellizcar acerca la vista sin tocar el plano (×${(z1 / z0).toFixed(2)})`);
    // Dos dedos que se mueven juntos desplazan la vista; uno en vacío hace el recuadro (no la mueve).
    await ms(() => {
      const s = window.__reformas.useEditor.getState();
      s.setView({ ...s.view, x: Math.max(...Object.values(s.doc.plan.nodes).map((n) => n.x)) + 3000 });
    });
    const x0 = (await mview()).x;
    await touch('touchStart', [{ x: cx - 30, y: cy }, { x: cx + 30, y: cy }]);
    for (let i = 1; i <= 5; i++) await touch('touchMove', [{ x: cx - 30 + i * 12, y: cy }, { x: cx + 30 + i * 12, y: cy }]);
    await touch('touchEnd', []);
    const v2 = await mview();
    check(v2.x < x0 - 1 && Math.abs(v2.zoom - z1) < 1e-9 && (await mplan()) === plan0, `dos dedos que se mueven juntos desplazan la vista (${Math.round(v2.x - x0)} cm)`);
    await touch('touchStart', [{ x: cx, y: cy }]);
    for (let i = 1; i <= 5; i++) await touch('touchMove', [{ x: cx + i * 12, y: cy + i * 8 }]);
    const marquee = await m.locator('.marquee').count();
    await touch('touchEnd', []);
    check(marquee === 1 && (await mview()).x === v2.x, 'un dedo en vacío hace el recuadro de selección, como el ratón');
    // Tocar un mueble lo selecciona; dos dedos encima pellizcan y no lo mueven.
    // Un sofá fuera de la casa, sin nada alrededor (los muros, los huecos y las vigas se cogen antes).
    const piece = await ms(() => {
      const s = window.__reformas.useEditor.getState();
      const xs = Object.values(s.doc.plan.nodes).map((n) => n.x);
      const ys = Object.values(s.doc.plan.nodes).map((n) => n.y);
      const f = { id: 'f-movil', type: 'sofa-3', label: '', x: Math.max(...xs) + 600, y: (Math.min(...ys) + Math.max(...ys)) / 2, rotation: 0, width: 210, depth: 90, height: 85, elevation: 0, mirror: false };
      s.commitPlan((p) => ({ ...p, furniture: { ...p.furniture, [f.id]: f } }));
      s.setView({ ...s.view, x: f.x, y: f.y });
      s.select({});
      return f;
    });
    await m.waitForTimeout(100);
    await m.touchscreen.tap(cx, cy);
    const tapped = await ms(() => window.__reformas.useEditor.getState().selection.furniture);
    check(tapped.includes(piece.id), `tocar un mueble lo selecciona (${piece.type})`);
    await touch('touchStart', [{ x: cx, y: cy, id: 1 }]);
    await touch('touchMove', [{ x: cx + 6, y: cy, id: 1 }]);
    await touch('touchStart', [{ x: cx + 6, y: cy, id: 1 }, { x: cx + 70, y: cy + 30, id: 2 }]);
    for (let i = 1; i <= 4; i++) await touch('touchMove', [{ x: cx + 6 - i * 5, y: cy, id: 1 }, { x: cx + 70 + i * 5, y: cy + 30, id: 2 }]);
    await touch('touchEnd', []);
    const moved = await ms((id) => window.__reformas.useEditor.getState().doc.plan.furniture[id], piece.id);
    check(moved.x === piece.x && moved.y === piece.y, 'con dos dedos sobre el mueble se pellizca: el mueble no se mueve');
    // Pulsación larga: el menú contextual; al levantar el dedo no se elige nada.
    await ms((f) => {
      const s = window.__reformas.useEditor.getState();
      s.setView({ ...s.view, x: f.x, y: f.y });
    }, piece);
    await m.waitForTimeout(100);
    const nFurn = await ms(() => Object.keys(window.__reformas.useEditor.getState().doc.plan.furniture).length);
    await touch('touchStart', [{ x: cx, y: cy }]);
    await m.waitForTimeout(700);
    await touch('touchEnd', []);
    await m.waitForTimeout(100);
    const cm = m.getByRole('menu', { name: 'Acciones' });
    check((await cm.isVisible()) && (await ms(() => Object.keys(window.__reformas.useEditor.getState().doc.plan.furniture).length)) === nFurn, 'la pulsación larga abre el menú contextual, y al levantar el dedo no elige nada');
    await mshot('movil-menu-contextual');
    await m.keyboard.press('Escape');
    // La hoja: un toque la agranda, otro la recoge (solo las pestañas) y una pestaña la vuelve a abrir.
    const side = m.locator('.side');
    const h0 = (await side.boundingBox()).height;
    await m.locator('.sheet-handle').click();
    await m.waitForTimeout(300);
    const h1 = (await side.boundingBox()).height;
    await m.locator('.sheet-handle').click();
    await m.waitForTimeout(300);
    const h2 = (await side.boundingBox()).height;
    check(h1 > h0 && h2 < 140, `el tirador agranda y recoge el panel (${Math.round(h0)} → ${Math.round(h1)} → ${Math.round(h2)} px)`);
    await mshot('movil-panel-recogido');
    await m.getByRole('tab', { name: 'Catálogo' }).click();
    await m.waitForTimeout(300);
    check(Math.abs((await side.boundingBox()).height - h0) < 4, 'una pestaña abre el panel recogido');
    await mshot('movil-catalogo');
    await m.getByLabel('Buscar muebles').fill('calentador');
    check(await m.getByRole('button', { name: /^Calentador de agua/ }).isVisible(), 'en el móvil, el catálogo trae el calentador de agua');
    await m.getByLabel('Buscar muebles').fill('');
    // Los diálogos caben a lo ancho: el plano a escala y el presupuesto, a una columna.
    await m.getByRole('button', { name: 'Más opciones' }).click();
    await m.getByRole('menuitem', { name: /Plano a escala/ }).click();
    await m.locator('dialog[open]').waitFor();
    await m.waitForTimeout(500);
    const overExport = await ms(() => document.querySelector('dialog[open]').scrollWidth - document.querySelector('dialog[open]').clientWidth);
    check(overExport <= 1, 'el plano a escala cabe a lo ancho del móvil');
    await mshot('movil-exportar');
    await m.keyboard.press('Escape');
    await ms(() => window.__reformas.useEditor.getState().setDialog('budget'));
    await m.locator('dialog[open] .budget-row').first().waitFor();
    const overBudget = await ms(() => document.querySelector('dialog[open]').scrollWidth - document.querySelector('dialog[open]').clientWidth);
    const rowBox = await m.locator('dialog[open] .budget-row').first().boundingBox();
    check(overBudget <= 1 && rowBox.height > 40, `el presupuesto, a una columna: cada partida en una ficha (${Math.round(rowBox.height)} px de alto)`);
    await mshot('movil-presupuesto');
    await ms(() => window.__reformas.useEditor.getState().setDialog(null));

    // La visita y el paseo ocupan la pantalla entera (sin cabecera, panel ni plano pequeño); la barra se
    // minimiza y se sale con el aspa.
    const mbox = async (sel) => {
      const b = await m.locator(sel).first().boundingBox();
      return b ? [b.x, b.y, b.width, b.height].map(Math.round) : null;
    };
    await m.getByRole('button', { name: '3D' }).click();
    await m.locator('.v3d-canvas').waitFor();
    await m.getByRole('button', { name: 'Visita virtual' }).click();
    const mtour = m.getByRole('region', { name: 'Visita virtual' });
    await mtour.waitFor();
    await m.waitForTimeout(800);
    check(JSON.stringify(await mbox('.v3d')) === '[0,0,390,844]' && (await m.getByRole('button', { name: 'Salir de la visita' }).isVisible()) && !(await mtour.getByRole('button', { name: 'Salir', exact: true }).isVisible()), 'en el móvil, la visita ocupa la pantalla entera y se sale con el aspa');
    await mshot('movil-visita');
    await mtour.getByRole('button', { name: 'Minimizar los controles' }).click();
    const pill = await mbox('.tour');
    check(pill[3] < 60 && (await mtour.getByRole('button', { name: 'Pausa' }).isVisible()) && (await mtour.getByTestId('tour-room').isVisible()), `la barra de la visita se minimiza: queda la pausa y la estancia (${pill[2]} × ${pill[3]} px)`);
    await mshot('movil-visita-minimizada');
    await m.getByRole('button', { name: 'Salir de la visita' }).click();
    await mtour.waitFor({ state: 'detached' });
    check((await mbox('.v3d'))[1] > 0, 'el aspa vuelve a la vista 3D de siempre');
    await m.getByRole('button', { name: 'Paseo libre' }).click();
    const mwalk = m.getByRole('region', { name: 'Paseo' });
    await mwalk.waitFor();
    check(JSON.stringify(await mbox('.v3d')) === '[0,0,390,844]' && !(await m.locator('.walk-map').isVisible()) && (await m.locator('.walk-stick').isVisible()), 'el paseo también, sin el plano pequeño y con el mando para andar');
    check(await mwalk.evaluate((e) => e.classList.contains('is-min')), 'la barra sigue minimizada al pasar al paseo');
    await mshot('movil-paseo');
    await m.getByRole('button', { name: 'Salir del paseo' }).click();
    await mwalk.waitFor({ state: 'detached' });
    await ctx.close();
  }

  // ---------------------------------------------------------------------------
  // Guardar en GitHub (simulado, sin red ni código de acceso): el PC conecta con un repositorio privado
  // vacío y copia los proyectos que tenía en el navegador; el móvil conecta y los ve; lo que cambia uno le
  // llega al otro; sin conexión se espera; y un cambio a la vez en los dos se resuelve sin perder nada.
  {
    const gh = new FakeGitHub({ owner: 'usuaria', repo: 'reformas-datos', token: 'github_pat_prueba' });
    const offline = new Set();
    const routeGitHub = (ctx, who) =>
      ctx.route('https://api.github.com/**', async (route) => {
        if (offline.has(who)) return route.abort('internetdisconnected');
        const req = route.request();
        const r = await gh.handle(req.method(), req.url(), req.headers(), req.postData());
        await route.fulfill({ status: r.status, headers: r.headers, body: r.body });
      });
    const badge = (p) => p.locator('.sync-badge').first();
    /** Espera a que se cumpla algo de GitHub (simulado): lo sube la aplicación cuando le toca. */
    const until = async (fn, ms = 15000) => {
      for (const end = Date.now() + ms; !fn() && Date.now() < end; ) await page.waitForTimeout(100);
      return fn();
    };
    const waitBadge = (p, s) => p.locator(`.sync-badge[data-state="${s}"]`).first().waitFor({ timeout: 15000 });
    const connect = async (p, { token, device }) => {
      await p.getByLabel('Tu usuario de GitHub').fill('usuaria');
      await p.getByLabel('Código de acceso').fill(token);
      if (device) await p.getByLabel('Este dispositivo').fill(device);
      await p.getByRole('button', { name: 'Conectar' }).click();
    };

    await routeGitHub(page.context(), 'pc');
    await page.evaluate(() => localStorage.setItem('reformas.syncDelay', '300'));
    await page.goto(`${url}#/`);
    await page.locator('.project-card').first().waitFor();
    const before = await page.locator('.project-card').count();
    await page.getByRole('button', { name: 'Cambiar' }).click();
    check((await page.locator('.choice').count()) === 3, 'se puede guardar en una carpeta, en el navegador o en GitHub');
    await page.getByRole('button', { name: /En GitHub/ }).click();
    await connect(page, { token: 'github_pat_otro', device: 'PC' });
    await page.locator('.github-form .error').waitFor();
    check(/no es válido o ha caducado/.test(await page.locator('.github-form .error').innerText()), 'con un código de acceso que no vale, lo dice');
    gh.isPrivate = false;
    await connect(page, { token: gh.token, device: 'PC' });
    await page.getByText(/es público/).waitFor();
    check(true, 'no conecta con un repositorio público');
    gh.isPrivate = true;
    check(await page.getByLabel(/Copiar a GitHub/).isChecked(), `ofrece copiar a GitHub los ${before} proyectos del navegador`);
    await shot('github-conectar');
    await page.getByRole('button', { name: 'Conectar' }).click();
    await page.getByRole('heading', { name: 'Proyectos' }).waitFor({ timeout: 20000 });
    await waitBadge(page, 'idle');
    check(/en GitHub \(«usuaria\/reformas-datos»\)/.test(await page.locator('.projects-head').innerText()), 'la lista dice que los proyectos están en GitHub, y que está sincronizado');
    const files = Object.keys(gh.files());
    const copied = files.filter((f) => f.endsWith('/proyecto.json')).length;
    check(copied === before && (await page.locator('.project-card').count()) === before, `los ${before} proyectos están en GitHub (${files.length} ficheros)`);
    check(gh.history().length === 2 && gh.history()[1].startsWith('Reformas (PC): '), `todo en un commit tras preparar el repositorio vacío: «${gh.history()[1].slice(0, 60)}…»`);
    await shot('github-proyectos');

    // El móvil conecta y ve lo mismo.
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await routeGitHub(ctx, 'movil');
    const m = await ctx.newPage();
    m.on('pageerror', (e) => errors.push(`móvil GitHub: ${e}`));
    m.on('console', (msg) => msg.type() === 'error' && !githubNoise(msg) && errors.push(`móvil GitHub: ${msg.text()}`));
    await m.goto(url);
    await m.evaluate(() => localStorage.setItem('reformas.syncDelay', '300'));
    await m.getByRole('button', { name: /En GitHub/ }).click();
    await connect(m, { token: gh.token, device: 'Móvil' });
    await m.getByRole('heading', { name: 'Proyectos' }).waitFor({ timeout: 20000 });
    await m.locator('.project-card').nth(before - 1).waitFor();
    const names = async (p) => (await p.locator('.project-name').allInnerTexts()).sort();
    check(JSON.stringify(await names(m)) === JSON.stringify(await names(page)), `el móvil ve los mismos proyectos (${before})`);
    await m.screenshot({ path: join(out, `${String(++step).padStart(2, '0')}-github-movil.png`) });

    // Un proyecto nuevo en el móvil le llega al PC al volver a la aplicación.
    await m.getByRole('button', { name: /Nuevo proyecto/ }).click();
    await m.getByLabel('Nombre').fill('Desde el móvil');
    await m.getByRole('button', { name: 'Crear y abrir' }).click();
    await m.locator('.canvas').waitFor();
    await m.getByRole('button', { name: 'Proyectos' }).click();
    check(await until(() => gh.history().includes('Reformas (Móvil): Desde el móvil')), 'el móvil sube el proyecto nuevo');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.getByText('Desde el móvil').waitFor({ timeout: 15000 });
    check(true, 'al volver a la aplicación, el PC ve el proyecto creado en el móvil');

    // Abierto en el PC: la cabecera dice si está subido; un cambio sube solo.
    const card = (p, name) => p.locator('.project-card').filter({ has: p.getByText(name, { exact: true }) });
    await card(page, 'Desde el móvil').locator('.project-open').click();
    await page.locator('.canvas').waitFor();
    check(await page.locator('.head-sync').isVisible(), 'en el editor, la cabecera dice el estado de la sincronización');
    await state(() => window.__reformas.useEditor.getState().rotateView(90));
    const meta = () => JSON.parse(gh.files()['Desde el móvil/proyecto.json'] ?? '{}');
    check(await until(() => meta().viewRotation === 90), 'lo cambiado en el editor sube solo a GitHub');

    // Sin conexión, el PC sigue (dibuja un muro) y avisa; el móvil cambia el mismo proyecto y lo sube.
    offline.add('pc');
    await page.getByRole('button', { name: /Dibujar muros/ }).click();
    // Alrededor del centro de la vista: con la vista girada, el (0, 0) del plano queda fuera de la pantalla.
    const mid = await state(() => window.__reformas.useEditor.getState().view);
    await clickWorld({ x: mid.x - 150, y: mid.y });
    await clickWorld({ x: mid.x + 150, y: mid.y });
    await page.keyboard.press('Escape');
    check((await counts()).walls === 1, 'sin conexión, el PC sigue dibujando (1 muro)');
    await page.locator('.head-sync[data-state="offline"]', { hasText: 'pendiente de subir' }).waitFor({ timeout: 15000 });
    check(true, 'sin conexión, la cabecera avisa de que hay cambios por subir');
    await m.evaluate(() => window.__reformas.github.sync());
    await card(m, 'Desde el móvil').locator('.project-open').click();
    await m.locator('.canvas').waitFor();
    await m.evaluate(() => window.__reformas.useEditor.getState().rotateView(90));
    check(await until(() => meta().viewRotation === 180), 'mientras, el móvil cambia el mismo proyecto y lo sube');
    await m.getByRole('button', { name: 'Proyectos' }).click();

    // Vuelve la conexión: con el proyecto abierto, se espera; al cerrarlo, se queda lo de GitHub y lo del PC, como versión.
    offline.delete('pc');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.locator('.head-sync[data-state="conflict"]').waitFor({ timeout: 15000 });
    check(/Cambiado también en otro dispositivo/.test(await page.locator('.head-sync').innerText()) && Object.keys(gh.files()).every((f) => !f.startsWith('Desde el móvil/versiones/')), 'con el proyecto abierto, avisa y no toca nada hasta cerrarlo');
    await shot('github-conflicto-abierto');
    await page.getByRole('button', { name: 'Proyectos' }).click();
    await page.locator('.sync-notices').waitFor({ timeout: 15000 });
    const notice = await page.locator('.sync-notices').innerText();
    check(/«Desde el móvil» había cambiado aquí y en otro dispositivo a la vez\. Se ha quedado lo de GitHub, y lo de este dispositivo está en la versión «Cambios desde PC» \(v1\)/.test(notice), 'al cerrarlo, se arregla solo y lo dice');
    check(await until(() => JSON.parse(gh.files()['Desde el móvil/versiones/v001.json'] ?? '{}').name === 'Cambios desde PC'), 'lo del PC (el muro) queda en una versión, también en GitHub');
    const v1 = JSON.parse(gh.files()['Desde el móvil/versiones/v001.json']);
    const remoteDraft = JSON.parse(gh.files()['Desde el móvil/borrador.json']);
    check(Object.keys(v1.plan.walls).length === 1 && Object.keys(remoteDraft.plan.walls).length === 0 && meta().viewRotation === 180, 'el borrador es el del móvil y el muro del PC está en la versión: no se pierde nada');
    check((await card(page, 'Desde el móvil').innerText()).includes('1 versión') && (await page.locator('.conflict-box').count()) === 0, 'la lista enseña la versión nueva, sin nada que resolver a mano');
    await shot('github-aviso');
    await page.locator('.sync-notices').getByRole('button', { name: 'Entendido' }).click();
    await page.locator('.sync-notices').waitFor({ state: 'detached' });
    await m.evaluate(() => window.__reformas.github.sync());
    await card(m, 'Desde el móvil').getByText('1 versión').waitFor();
    check(true, 'el móvil también tiene la versión nueva');

    // El código de acceso deja de valer: lo dice, y se cambia sin perder nada.
    gh.token = 'github_pat_nuevo';
    await badge(page).click();
    await page.locator('.sync-error-box').waitFor({ timeout: 15000 });
    check(/no es válido o ha caducado/.test(await page.locator('.sync-error-box').innerText()), 'si el código de acceso deja de valer, la lista lo dice (con Reintentar y Revisar la conexión)');
    await shot('github-error');
    await page.locator('.sync-error-box').getByRole('button', { name: 'Revisar la conexión' }).click();
    check((await page.getByLabel('Tu usuario de GitHub').inputValue()) === 'usuaria', 'Revisar la conexión abre la de GitHub, ya rellena');
    await page.getByLabel('Código de acceso').fill('github_pat_nuevo');
    await page.getByRole('button', { name: 'Conectar' }).click();
    await page.getByRole('heading', { name: 'Proyectos' }).waitFor({ timeout: 20000 });
    await waitBadge(page, 'idle');
    check((await page.locator('.project-card').count()) === before + 1, 'con el código nuevo, sigue igual y sincronizado');

    // Una pestaña a la vez: la segunda espera, y «Usar aquí» le deja paso.
    const p2 = await page.context().newPage();
    p2.on('pageerror', (e) => errors.push(`pestaña 2: ${e}`));
    p2.on('console', (msg) => msg.type() === 'error' && !githubNoise(msg) && errors.push(`pestaña 2: ${msg.text()}`));
    await p2.goto(url);
    await p2.getByText('Reformas está abierta en otra pestaña o ventana.').waitFor();
    check(true, 'en una segunda pestaña, dice que está abierta en otra');
    await p2.screenshot({ path: join(out, `${String(++step).padStart(2, '0')}-github-otra-pestana.png`) });
    await p2.getByRole('button', { name: 'Usar aquí' }).click();
    await p2.getByRole('heading', { name: 'Proyectos' }).waitFor({ timeout: 15000 });
    await page.getByText('Reformas está abierta en otra pestaña o ventana.').waitFor();
    check(true, '«Usar aquí» la pasa a esta pestaña, y la otra espera');
    await p2.close();
    await page.getByRole('button', { name: 'Usar aquí' }).click();
    await page.getByRole('heading', { name: 'Proyectos' }).waitFor({ timeout: 15000 });
    await waitBadge(page, 'idle');
    check(true, 'cerrada la otra, se vuelve a usar en la primera');
    check(gh.history().some((h) => h.startsWith('Reformas (PC)')) && gh.history().some((h) => h.startsWith('Reformas (Móvil)')), `el historial de GitHub dice desde dónde se guardó cada cambio (${gh.history().length} commits)`);
    await ctx.close();
  }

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

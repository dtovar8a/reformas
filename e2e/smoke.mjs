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
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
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
  await shot('editor-vacio');

  // Plano de fondo
  const plan = planArg && existsSync(planArg) ? planArg : null;
  if (plan) {
    await page.getByRole('tab', { name: 'Fondo' }).click();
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

  // Superficies.
  await page.getByRole('tab', { name: 'Superficies' }).click();
  const total = await page.locator('.surface-total strong').textContent();
  check(/m²/.test(total), `el panel de superficies muestra el total (${total})`);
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
  await page.getByRole('tab', { name: 'Superficies' }).click();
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
  await page.getByRole('tab', { name: 'Selección' }).click();
  const box = await page.locator('.v3d-canvas').boundingBox();
  const target = await page.evaluate(() => {
    const el = [...document.querySelectorAll('.l3d')].find((e) => e.textContent.includes('Salón'));
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.bottom + 30 };
  });
  await page.mouse.click(Math.min(target.x, box.x + box.width - 5), Math.min(target.y, box.y + box.height - 5));
  await page.waitForTimeout(200);
  check((await page.locator('input[list="room-names"]').inputValue().catch(() => '')) === 'Salón', 'un clic en el suelo selecciona la estancia');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Guardar imagen' }).click();
  const file = await dl;
  check(/3D\.png$/.test(file.suggestedFilename()), `guarda la vista como imagen (${file.suggestedFilename()})`);
  await page.keyboard.press('2');
  await page.locator('.canvas').waitFor();
  check(true, 'vuelve a 2D con la tecla 2');

  // Tema oscuro, con las obras a la vista, en 2D y en 3D.
  await page.keyboard.press('o');
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
  await page.waitForTimeout(150);
  await shot('editor-oscuro');
  await page.keyboard.press('3');
  await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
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
  check((await page.getByRole('tab', { name: 'Muebles' }).getAttribute('aria-selected')) === 'true', 'la tecla M abre el catálogo de muebles');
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
  await page.getByRole('tab', { name: 'Selección' }).click();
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
  await page.getByRole('button', { name: /^Mueble bajo/ }).click();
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

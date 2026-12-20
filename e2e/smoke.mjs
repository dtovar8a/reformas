// Prueba de humo de extremo a extremo con Edge (o Chrome) instalado en el equipo.
// Uso: npm run build && npm run e2e [-- ruta/a/un/plano.png]
// Guarda capturas en e2e/out/.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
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
  await page.getByRole('tab', { name: 'Fondo' }).click();
  await page.locator('[data-testid="bg-file"]').setInputFiles(pngPath);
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
  await page.getByRole('tab', { name: 'Fondo' }).click();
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
  await page.getByRole('tab', { name: 'Fondo' }).click();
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
  await page.getByRole('group', { name: 'Tipo de puerta' }).getByRole('button', { name: 'Doble', exact: true }).click();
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
  await page.getByRole('tab', { name: 'Selección' }).click();
  await page.getByLabel('Suelo', { exact: true }).selectOption('tarima');
  await page.getByRole('radiogroup', { name: 'Pintura' }).getByRole('radio', { name: 'Verde salvia' }).click();
  await page.getByLabel('Alicatado', { exact: true }).selectOption('120');
  const fin = await state(() => {
    const { useEditor, detectRooms } = window.__reformas;
    const r = detectRooms(useEditor.getState().doc.plan).rooms.sort((a, b) => b.area - a.area)[0];
    return r.finish;
  });
  check(fin && fin.floor === 'tarima' && fin.paint && fin.tile === 120, `se ponen los acabados de la estancia (${JSON.stringify(fin)})`);
  const finStats = (await page.locator('.finish-editor .room-stats').innerText()).replace(/\s+/g, ' ');
  check(/Suelo .*m² Pintura .*m² Alicatado .*m²/.test(finStats), `y sus medidas (${finStats})`);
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
  await page.getByLabel('Tipo de instalación').selectOption('interruptor');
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
  await page.getByLabel('Tipo de instalación').selectOption('luz-techo');
  await clickWorld(edge.center);
  await page.getByLabel('Tipo de instalación').selectOption('enchufe-doble');
  await clickWorld({ x: near.x + (edge.n.y || 0) * 80, y: near.y - (edge.n.x || 0) * 80 });
  FX = await fixtures();
  check(FX.length === 3 && FX.some((f) => f.kind === 'luz-techo' && Math.hypot(f.x - edge.center.x, f.y - edge.center.y) < 1), 'la luz de techo va donde se hace clic');
  await page.keyboard.press('v');
  await clickWorld({ x: sw.x + edge.n.x * 8, y: sw.y + edge.n.y * 8 });
  await page.getByRole('tab', { name: 'Selección' }).click();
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
  // Fase 6: mediciones y presupuesto.
  await page.getByRole('tab', { name: 'Superficies' }).click();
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

  // ---------------------------------------------------------------------------
  // Fase 6: comprobaciones. Con un mínimo de 100 cm, las puertas abatibles salen estrechas.
  await page.keyboard.press('a');
  const card = page.getByRole('region', { name: 'Comprobaciones' });
  await card.waitFor();
  await card.getByRole('button', { name: 'Ajustes' }).click();
  const rulesDlg = page.getByRole('dialog', { name: 'Ajustes de las comprobaciones' });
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
  check((await card.count()) === 0, 'A oculta las comprobaciones');

  // ---------------------------------------------------------------------------
  // Fase 6: exportar el plano a escala (imprimir o PDF, y PNG).
  await page.keyboard.press('Control+p');
  const exp = page.getByRole('dialog', { name: 'Exportar el plano' });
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
  await page.waitForTimeout(150);
  await shot('esquina-cocina');
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.locator('.l3d-layer[data-ready="1"]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  await shot('esquina-cocina-3d');
  await page.getByRole('button', { name: '2D', exact: true }).click();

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
    const notes = await page.getByRole('region', { name: 'Comprobaciones' }).innerText();
    check(!/Chimenea de doble cara/.test(notes), 'la chimenea de doble cara no sale en los avisos de muebles dentro de un muro');
    await page.getByRole('region', { name: 'Comprobaciones' }).getByRole('button', { name: 'Cerrar' }).click();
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
    const hold = async (keys, ms) => {
      for (const k of keys) await page.keyboard.down(k);
      await page.waitForTimeout(ms);
      for (const k of keys) await page.keyboard.up(k);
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
  // Fase 6: aplicación instalable y sin conexión.
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel="manifest"]').href)).json());
  check(manifest.display === 'standalone' && manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'), `tiene manifiesto de aplicación instalable (${manifest.name})`);
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 20000 });
  const cachedFiles = await page.evaluate(async () => {
    const key = (await caches.keys()).find((k) => k.startsWith('reformas-'));
    return key ? (await (await caches.open(key)).keys()).length : 0;
  });
  check(cachedFiles >= 20, `el service worker guarda la aplicación (${cachedFiles} ficheros)`);
  await page.getByText('Borrador guardado').waitFor();
  await page.context().setOffline(true);
  await page.reload();
  await page.getByRole('heading', { name: 'Detección automática' }).waitFor({ timeout: 20000 });
  const offRooms = await rooms();
  check(offRooms.length === 3, `sin conexión, la aplicación abre y carga el proyecto (${offRooms.length} estancias)`);
  await page.context().setOffline(false);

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

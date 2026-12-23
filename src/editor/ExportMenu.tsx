// «Exportar ▾», en la cabecera: todo lo que sale de la aplicación en un sitio. El plano a escala
// (PDF o PNG), la imagen de la vista 3D, el presupuesto en CSV y el proyecto entero en un .zip.

import { budgetCsv, computeBudget, emptyBudget, measurements } from '../model/budget';
import { flushSave, refVersion, useEditor, versionPlan } from '../state/editor';
import { exportProjects } from '../storage/transfer';
import { downloadBlob } from '../ui/download';
import { Menu, type MenuItem } from '../ui/Menu';

const projectName = () => useEditor.getState().meta?.name ?? 'Reforma';

/** Lo que se ve en la vista 3D. Desde el plano, la abre y la guarda en cuanto se dibuja. */
function exportImage3d(): void {
  const s = useEditor.getState();
  if (s.mode !== '3d') s.setMode('3d');
  s.request3d('image');
}

/** El presupuesto tal como sale en Medidas › Mediciones y presupuesto, con los precios y las partidas guardadas. */
async function exportBudgetCsv(): Promise<void> {
  const s = useEditor.getState();
  if (!s.repo || !s.dir) return;
  const [prices, budget] = await Promise.all([s.repo.loadPrices().catch(() => ({})), s.repo.loadBudget(s.dir).catch(() => emptyBudget())]);
  const ref = budget.ref === null ? null : refVersion(s);
  const refPlan = ref ? (versionPlan(ref.id) ?? null) : null;
  const res = computeBudget(measurements(s.doc.plan, refPlan), budget, prices);
  if (!res.chapters.length) {
    s.flashNotice('El presupuesto está vacío: dibuja el plano o añade partidas en Medidas › Mediciones y presupuesto.');
    return;
  }
  downloadBlob(new Blob([budgetCsv(res, budget.iva)], { type: 'text/csv;charset=utf-8' }), `${projectName()} - Presupuesto.csv`);
}

/** Todo el proyecto, como «Exportar» en la lista de proyectos. */
async function exportZip(): Promise<void> {
  const s = useEditor.getState();
  if (!s.repo || !s.dir) return;
  // Lo último, ya guardado.
  await flushSave();
  downloadBlob(await exportProjects(s.repo, [s.dir]), `${projectName()}.zip`);
}

const fail = (what: string) => (e: unknown) => useEditor.getState().setNotice(`No se ha podido exportar ${what}: ${e instanceof Error ? e.message : String(e)}`);

/** Lo que se exporta: el menú «Exportar» y el menú ⋮ de las pantallas estrechas. */
export function exportItems(): MenuItem[] {
  return [
    { label: 'Plano a escala (PDF o PNG)…', hint: 'Ctrl+P', title: 'Hoja A4 o A3 a escala, para imprimir o guardar en PDF', onSelect: () => useEditor.getState().setDialog('export') },
    { label: 'Imagen 3D (PNG)', title: 'Lo que se ve en la vista 3D. Desde el plano, abre la vista 3D', onSelect: exportImage3d },
    { label: 'Presupuesto (CSV)', title: 'Mediciones y precios, para abrirlo en una hoja de cálculo', onSelect: () => void exportBudgetCsv().catch(fail('el presupuesto')) },
    {
      label: 'Proyecto entero (.zip)',
      title: 'Borrador, versiones, plano de fondo y presupuesto, con tus muebles y tus precios. Se importa en la lista de proyectos',
      onSelect: () => void exportZip().catch(fail('el proyecto')),
    },
  ];
}

export function ExportMenu() {
  return <Menu label="Exportar" items={exportItems()} title="Plano, imagen 3D, presupuesto o el proyecto entero" className="export-menu" />;
}

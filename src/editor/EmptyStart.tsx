// Proyecto vacío: en lugar de un lienzo en blanco, las dos formas de empezar. Calcar un plano que
// ya tienes (imagen, PDF o DXF) o dibujar los muros desde cero.

import { isBlankPlan } from '../model/plan';
import { useEditor } from '../state/editor';
import { IconWall } from '../ui/icons';
import { openBackgroundPicker } from './BackgroundPanel';

export function EmptyStart() {
  const show = useEditor((s) => !s.bgImage && isBlankPlan(s.doc.plan) && (s.tool === 'select' || s.tool === 'pan'));
  if (!show) return null;
  return (
    // Los clics de la tarjeta no llegan al lienzo, que los tomaría por una selección.
    <div className="empty-start" role="region" aria-label="Empezar el plano" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <h2>Empieza el plano</h2>
      <div className="empty-start-options">
        <button type="button" className="empty-start-option" onClick={openBackgroundPicker}>
          <strong>Importar plano</strong>
          <span>Una imagen, un PDF o un DXF de la vivienda, para calcarlo encima.</span>
        </button>
        <button type="button" className="empty-start-option" onClick={() => useEditor.getState().setTool('wall')}>
          <strong>
            <IconWall /> Dibujar muros
          </strong>
          <span>Desde cero: clic en cada esquina y escribe las medidas.</span>
        </button>
      </div>
    </div>
  );
}

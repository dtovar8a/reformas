// Atajos de teclado, todos en una ventana: se abre con «?» (tecla o botón de la cabecera).

import { Dialog } from '../ui/Dialog';

type Row = [keys: string, what: string];

/** touch: solo con pantalla táctil (con ratón no sirve y alargaría la ventana). */
const GROUPS: { title: string; rows: Row[]; touch?: boolean }[] = [
  {
    title: 'Herramientas',
    rows: [
      ['V', 'Seleccionar'],
      ['T', 'Muro o tabique'],
      ['P', 'Puerta'],
      ['N', 'Ventana'],
      ['M · I · S', 'Catálogo: muebles · instalaciones · estructura'],
      ['R', 'Medir'],
      ['H', 'Mano: desplazar el plano'],
      ['Esc', 'Cancelar; después, volver a Seleccionar'],
    ],
  },
  {
    title: 'Vista',
    rows: [
      ['2 · 3', 'Vista 2D o 3D'],
      ['F', 'Encajar el plano (en 3D, vista general)'],
      ['C · E', 'Cotas · estancias (mostrar u ocultar)'],
      ['O', 'Obras respecto a la versión de referencia'],
      ['A', 'Avisos orientativos'],
      ['< · >', 'Girar la vista 90° (el plano no cambia)'],
      ['Mayús + rueda', 'Girar la vista poco a poco'],
      ['Rueda', 'Acercar o alejar'],
      ['Espacio + arrastrar', 'Desplazar el plano (o con la rueda pulsada)'],
    ],
  },
  {
    title: 'Edición',
    rows: [
      ['Ctrl+Z · Ctrl+Y', 'Deshacer · rehacer'],
      ['Ctrl+S', 'Guardar versión'],
      ['Ctrl+P', 'Plano a escala (imprimir, PDF o PNG)'],
      ['Supr', 'Eliminar la selección'],
      ['Mayús', 'Sin imán, al dibujar o al arrastrar'],
      ['?', 'Esta ventana'],
    ],
  },
  {
    title: 'Selección y grupos',
    rows: [
      ['Mayús + clic', 'Añadir o quitar de la selección'],
      ['Arrastrar en vacío', 'Seleccionar lo que quede dentro del recuadro'],
      ['G · Mayús+G', 'Girar 90° lo seleccionado (a una puerta, darle la vuelta)'],
      ['Ctrl+D', 'Duplicar lo seleccionado'],
      ['Ctrl+G · Ctrl+Mayús+G', 'Agrupar · desagrupar'],
      ['Doble clic · Ctrl+clic', 'Un solo elemento de un grupo'],
      ['Ctrl+Mayús+L', 'Bloquear o desbloquear'],
      ['Doble clic en un muro', 'Partirlo en ese punto'],
      ['Doble clic en una estancia', 'Escribir su nombre'],
      ['Clic derecho · pulsación larga', 'Menú con lo que se puede hacer'],
    ],
  },
  {
    title: 'Al dibujar muros',
    rows: [
      ['Clic', 'Empezar y en cada esquina'],
      ['Cifras + Intro', 'Longitud del tramo, en cm (o en su campo, abajo)'],
      ['Retroceso', 'Borrar la última cifra'],
      ['Esc · doble clic', 'Terminar'],
    ],
  },
  {
    title: 'Con el dedo (tableta y móvil)',
    touch: true,
    rows: [
      ['Pellizcar · dos dedos', 'Acercar o alejar · mover la vista'],
      ['Tocar · arrastrar', 'Seleccionar · mover lo seleccionado (en vacío, el recuadro)'],
      ['Pulsación larga', 'Menú con lo que se puede hacer'],
    ],
  },
  {
    title: 'Visita virtual (3D)',
    rows: [
      ['Espacio', 'Pausa'],
      ['← · →', 'Estancia anterior o siguiente'],
      ['Esc', 'Salir'],
    ],
  },
  {
    title: 'Paseo libre (3D)',
    rows: [
      ['W A S D · flechas', 'Andar y girar'],
      ['Ctrl + ← →', 'Ir de lado'],
      ['Ctrl + ↑ ↓', 'Mirar arriba o abajo'],
      ['Arrastrar', 'Mirar alrededor'],
      ['Esc', 'Salir'],
    ],
  },
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const touch = typeof matchMedia === 'function' && matchMedia('(any-pointer: coarse)').matches;
  return (
    <Dialog
      title="Atajos de teclado"
      xl
      onClose={onClose}
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Cerrar
        </button>
      }
    >
      <div className="shortcut-groups">
        {GROUPS.filter((g) => !g.touch || touch).map((g) => (
          <section key={g.title} className="shortcut-group">
            <h3 className="panel-sub">{g.title}</h3>
            <dl className="shortcuts">
              {g.rows.map(([k, what]) => (
                <div key={k} className="shortcut-row">
                  <dt>
                    <kbd>{k}</kbd>
                  </dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}

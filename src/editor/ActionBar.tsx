// Barra de acciones de Propiedades: los mismos cinco botones para cualquier cosa seleccionada (girar,
// reflejar, duplicar, bloquear y eliminar). Lo que no se puede hacer sale apagado y, al pulsarlo, dice
// por qué. Hacen lo mismo que el teclado y el menú contextual (model/actions.ts).

import type { ReactNode } from 'react';
import { selectionActions, type ActionKey } from '../model/actions';
import { useEditor } from '../state/editor';
import { IconDuplicate, IconLock, IconMirror, IconRotateRight, IconTrash } from '../ui/icons';

export const ACTIONS: { key: ActionKey; label: string; icon: ReactNode }[] = [
  { key: 'rotate', label: 'Girar', icon: <IconRotateRight /> },
  { key: 'mirror', label: 'Reflejar', icon: <IconMirror /> },
  { key: 'duplicate', label: 'Duplicar', icon: <IconDuplicate /> },
  { key: 'lock', label: 'Bloquear', icon: <IconLock size={20} /> },
  { key: 'remove', label: 'Eliminar', icon: <IconTrash /> },
];

/** Hace la acción; si no se puede, avisa de por qué. */
export function runAction(key: ActionKey): void {
  const s = useEditor.getState();
  const info = selectionActions(s.doc.plan, s.selection)?.[key];
  if (!info) return;
  if (!info.enabled) {
    s.flashNotice(/[.!?]$/.test(info.title) ? info.title : `${info.title}.`);
    return;
  }
  if (key === 'rotate') s.rotateSelection(90);
  else if (key === 'mirror') s.mirrorSelection();
  else if (key === 'duplicate') s.duplicateSelection();
  else if (key === 'lock') s.lockSelection();
  else s.deleteSelection();
}

export function ActionBar() {
  const plan = useEditor((s) => s.doc.plan);
  const sel = useEditor((s) => s.selection);
  const a = selectionActions(plan, sel);
  if (!a) return null;
  return (
    <div className="action-bar" role="toolbar" aria-label="Acciones">
      {ACTIONS.map(({ key, label, icon }) => {
        const info = a[key];
        return (
          <button
            key={key}
            type="button"
            className={`action action-${key}`}
            aria-disabled={!info.enabled || undefined}
            aria-pressed={key === 'lock' ? !!info.pressed : undefined}
            title={info.title}
            onClick={() => runAction(key)}
          >
            {icon}
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

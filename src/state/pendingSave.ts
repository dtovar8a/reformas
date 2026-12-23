// Guardado pendiente del editor, al alcance de la lista de proyectos y del aviso de versión nueva
// sin cargar el editor: el editor se registra aquí al cargarse. Si no se ha abierto, no hay nada que guardar.

interface SaveHooks {
  pending(): boolean;
  flush(): Promise<void>;
}

let hooks: SaveHooks | null = null;

export function registerSave(h: SaveHooks): void {
  hooks = h;
}

/** Hay cambios del editor sin guardar. */
export const pendingSave = (): boolean => hooks?.pending() ?? false;

/** Guarda enseguida lo que falte del editor. */
export const flushSave = (): Promise<void> => hooks?.flush() ?? Promise.resolve();

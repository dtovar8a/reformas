// Acceso para las pruebas automáticas (e2e/smoke.mjs) a lo que va en el fragmento del editor.
// Lo de la lista de proyectos (DirFileStore, Repository) lo pone main.tsx.

import { catalogItem } from '../furniture/catalog';
import { diffWalls } from '../model/diff';
import { groupFrame } from '../model/groups';
import { nodeFreedom } from '../model/plan';
import { detectRooms } from '../model/rooms';
import { planTour } from '../model/tour';
import { useEditor } from '../state/editor';

const w = window as unknown as { __reformas?: Record<string, unknown> };
w.__reformas = { ...w.__reformas, useEditor, detectRooms, diffWalls, planTour, catalogItem, groupFrame, nodeFreedom };

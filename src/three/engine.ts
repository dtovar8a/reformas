// Lo caro de la vista 3D se crea una vez por sesión y se reutiliza al volver desde el plano: el
// renderizador (con los sombreadores ya compilados), los materiales, el entorno que reflejan los metales
// y el último modelo montado, si el plano no ha cambiado.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Plan } from '../model/types';
import { buildModel, type Model3D } from './model3d';
import { buildGroup, disposeGroup, Materials, readPalette } from './scene';

export interface Engine {
  renderer: THREE.WebGLRenderer;
  mats: Materials;
}

let engine: Engine | null = null;
/** Paleta con la que están coloreados los materiales (para no recolorearlos si no cambia). */
let palette: string | null = null;

/** El motor 3D; la primera vez lo crea. Lanza un error si el navegador no puede con WebGL. */
export function getEngine(): Engine {
  if (engine) return engine;
  // Conserva el último fotograma para poder guardarlo como imagen en cualquier momento.
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.domElement.className = 'v3d-canvas';
  const mats = new Materials();
  // Un entorno de estudio para que los metales, la cerámica y los espejos tengan qué reflejar.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  mats.setEnv(pmrem.fromScene(room, 0.04).texture);
  room.dispose();
  pmrem.dispose();
  const created: Engine = { renderer, mats };
  // Si la tarjeta gráfica pierde el contexto, la próxima vez se empieza de cero.
  renderer.domElement.addEventListener('webglcontextlost', () => {
    if (engine === created) {
      engine = null;
      palette = null;
      lastGroup = null;
      lastModel = null;
    }
  });
  engine = created;
  return created;
}

/** Colorea los materiales con el tema actual, si ha cambiado. Devuelve la paleta. */
export function applyPalette(mats: Materials): ReturnType<typeof readPalette> {
  const p = readPalette();
  const sig = JSON.stringify(p);
  if (sig !== palette) {
    mats.apply(p);
    palette = sig;
  }
  return p;
}

interface ModelInputs {
  plan: Plan;
  cut: number | null;
  ref: Plan | null;
  furniture: boolean;
  finishes: boolean;
}

let lastModel: { inputs: ModelInputs; model: Model3D } | null = null;

/** Piezas 3D del plano; si son las mismas de la última vez (se vuelve del plano sin cambios), las mismas. */
export function modelFor(inputs: ModelInputs): Model3D {
  const l = lastModel?.inputs;
  if (l && l.plan === inputs.plan && l.cut === inputs.cut && l.ref === inputs.ref && l.furniture === inputs.furniture && l.finishes === inputs.finishes) return lastModel!.model;
  const model = buildModel(inputs.plan, { cut: inputs.cut, ref: inputs.ref, furniture: inputs.furniture, finishes: inputs.finishes });
  lastModel = { inputs, model };
  return model;
}

let lastGroup: { model: Model3D; group: THREE.Group } | null = null;

/** Objetos 3D de unas piezas: los ya montados si son las mismas; si no, se montan y se libera el anterior. */
export function groupFor(model: Model3D, mats: Materials, selectedKey: string | null): THREE.Group {
  if (lastGroup?.model === model) return lastGroup.group;
  if (lastGroup) {
    lastGroup.group.removeFromParent();
    disposeGroup(lastGroup.group);
  }
  const group = buildGroup(model, mats, selectedKey);
  lastGroup = { model, group };
  return group;
}

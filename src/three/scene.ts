// De las piezas 3D (model3d.ts) a objetos de Three.js, con los colores del artefacto leídos de las
// variables CSS del tema. Los materiales se crean una vez y se recolorean al cambiar de tema; las
// geometrías se rehacen y se liberan con cada cambio del plano.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { FIN, type Fin } from '../furniture/parts';
import type { RoomUse } from '../model/types';
import type { Box, FurniturePart, Model3D } from './model3d';
import { compactGroup } from './batch';

export type ZoneKey = RoomUse | 'none';

export interface Palette {
  paper: string;
  ground: string;
  wall: string;
  cap: string;
  door: string;
  entry: string;
  glass: string;
  demo: string;
  added: string;
  accent: string;
  furn: string;
  furnDark: string;
  furnLine: string;
  zones: Record<ZoneKey, string>;
}

const css = (style: CSSStyleDeclaration, name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;

export function readPalette(): Palette {
  const s = getComputedStyle(document.documentElement);
  return {
    paper: css(s, '--paper', '#ffffff'),
    ground: css(s, '--ground3d', '#e2e6e9'),
    wall: css(s, '--wall3d', '#f3f2ef'),
    cap: css(s, '--ink', '#1a2129'),
    door: css(s, '--door3d', '#d8ccba'),
    entry: css(s, '--entry', '#e2702a'),
    glass: css(s, '--win', '#1c97d4'),
    demo: css(s, '--demo', '#e2ac08'),
    added: css(s, '--new', '#cc3226'),
    accent: css(s, '--accent', '#23527c'),
    furn: css(s, '--furn3d', '#ffffff'),
    furnDark: css(s, '--dark3d', '#2a3138'),
    furnLine: css(s, '--furn', '#8995a0'),
    zones: {
      dia: css(s, '--z-dia', '#f4e4c9'),
      noche: css(s, '--z-noche', '#dee5f4'),
      trabajo: css(s, '--z-trab', '#eae1f2'),
      agua: css(s, '--z-agua', '#d3ebee'),
      paso: css(s, '--z-paso', '#e6e9ec'),
      exterior: css(s, '--z-ext', '#dcead4'),
      none: css(s, '--z-none', '#f3f4f5'),
    },
  };
}

const ZONES: ZoneKey[] = ['dia', 'noche', 'trabajo', 'agua', 'paso', 'exterior', 'none'];
/** Tono de las ranuras y molduras de una puerta: más oscuro que la hoja o, en las muy oscuras, más claro. */
export function detailTone(color: string): string {
  const c = new THREE.Color(color);
  const { l } = c.getHSL({ h: 0, s: 0, l: 0 });
  return '#' + (l < 0.22 ? c.lerp(new THREE.Color('#ffffff'), 0.16) : c.multiplyScalar(0.74)).getHexString();
}
const std = (roughness: number) => new THREE.MeshStandardMaterial({ roughness, metalness: 0 });
/** Techo de un color, de las dos caras y con algo de brillo propio (ver Materials.ceiling). */
const ceilingMaterial = (color: string) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 1, metalness: 0, side: THREE.DoubleSide });

/** Materiales compartidos por todas las piezas. */
export class Materials {
  wall = std(0.95);
  /**
   * Techo de las estancias, que solo se ve desde dentro (visita y paseo). Mira hacia abajo y apenas le
   * llega luz: brilla un poco por sí mismo para que se vea de su color, no gris.
   */
  ceiling = ceilingMaterial('#ffffff');
  cap = std(0.9);
  door = std(0.8);
  entry = std(0.8);
  /** Ranuras y molduras de las puertas sin color propio: un tono más oscuro que la hoja. */
  doorDetail = std(0.8);
  entryDetail = std(0.8);
  glass = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.32, roughness: 0.1, metalness: 0, depthWrite: false });
  ground = std(1);
  demo = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.4, roughness: 1, metalness: 0, depthWrite: false });
  added = std(0.9);
  furn = std(0.85);
  furnDark = std(0.5);
  /** Pantallas y bombillas encendidas, y espejos: no cambian con el tema. */
  light = new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffd27a', emissiveIntensity: 0.85, roughness: 0.9, metalness: 0 });
  mirror = new THREE.MeshStandardMaterial({ color: '#dfe8ec', roughness: 0.12, metalness: 0.35 });
  /** Pilares y vigas: hormigón, algo más oscuro que las paredes. */
  beam = std(0.92);
  /** Bajantes vistas: tubo de PVC gris. */
  pipe = new THREE.MeshStandardMaterial({ color: '#9aa2a8', roughness: 0.45, metalness: 0 });
  furnLine = new THREE.LineBasicMaterial();
  zones = Object.fromEntries(ZONES.map((z) => [z, std(1)])) as Record<ZoneKey, THREE.MeshStandardMaterial>;
  selected = Object.fromEntries(ZONES.map((z) => [z, std(1)])) as Record<ZoneKey, THREE.MeshStandardMaterial>;
  /** Materiales de los acabados, por color (y el de la estancia seleccionada). */
  private colored = new Map<string, THREE.MeshStandardMaterial>();
  /** Acabados de los muebles (madera, tela, metal…): no cambian con el tema. */
  private fins = new Map<Fin, THREE.MeshStandardMaterial>();
  /** Entorno que reflejan los metales, la cerámica, el cristal y los espejos. */
  private env: THREE.Texture | null = null;
  fin(key: Fin): THREE.MeshStandardMaterial {
    let m = this.fins.get(key);
    if (!m) {
      const f: { color: string; rough: number; metal?: number; emissive?: string } = FIN[key];
      m = new THREE.MeshStandardMaterial({ color: f.color, roughness: f.rough, metalness: f.metal ?? 0 });
      if (f.emissive) {
        m.emissive.set(f.emissive);
        m.emissiveIntensity = 0.9;
      }
      this.envFor(m, f.metal ?? 0, f.rough);
      this.fins.set(key, m);
    }
    return m;
  }
  /**
   * Lo que refleja cada material: mucho los metales; poco lo demás, que el entorno también aclara lo
   * que no es metal y, con mucho, la cerámica blanca se queda sin sombras (una bañera parece maciza).
   */
  private envFor(m: THREE.MeshStandardMaterial, metal: number, rough: number): void {
    m.envMap = this.env;
    m.envMapIntensity = metal > 0.5 ? 1 : rough < 0.3 ? 0.25 : 0.12;
    m.needsUpdate = true;
  }
  setEnv(tex: THREE.Texture | null): void {
    this.env = tex;
    for (const [key, m] of this.fins) {
      const f: { rough: number; metal?: number } = FIN[key];
      this.envFor(m, f.metal ?? 0, f.rough);
    }
    this.envFor(this.mirror, 1, 0.1);
    this.mirror.envMapIntensity = 1;
  }
  /** Techos pintados, por color: de las dos caras, como el techo sin pintar. */
  private ceilings = new Map<string, THREE.MeshStandardMaterial>();
  ceilingOf(color: string): THREE.MeshStandardMaterial {
    let m = this.ceilings.get(color);
    if (!m) {
      m = ceilingMaterial(color);
      this.ceilings.set(color, m);
    }
    return m;
  }
  private accent = new THREE.Color('#23527c');
  finish(color: string, selected = false, roughness = 0.9): THREE.MeshStandardMaterial {
    const key = `${color}|${selected ? 1 : 0}|${roughness}`;
    let m = this.colored.get(key);
    if (!m) {
      m = std(roughness);
      m.color.set(color);
      if (selected) m.color.lerp(this.accent, 0.22);
      this.colored.set(key, m);
    }
    return m;
  }
  /** Caras de un prisma de BoxGeometry: +x, −x, +y (la tapa), −y, +z, −z. */
  wallFaces: THREE.Material[] = [this.wall, this.wall, this.cap, this.wall, this.wall, this.wall];
  addedFaces: THREE.Material[] = [this.added, this.added, this.cap, this.added, this.added, this.added];
  /** Pilar: cortado arriba como los muros. Las vigas no llevan tapa: no están cortadas. */
  pillarFaces: THREE.Material[] = [this.beam, this.beam, this.cap, this.beam, this.beam, this.beam];
  /** Cilindro: lado, tapa de arriba y de abajo. */
  roundPillarFaces: THREE.Material[] = [this.beam, this.cap, this.beam];

  apply(p: Palette): void {
    this.wall.color.set(p.wall);
    this.ceiling.color.set(p.wall);
    this.ceiling.emissive.set(p.wall);
    this.beam.color.set(p.wall).lerp(new THREE.Color('#8f979e'), 0.3);
    this.cap.color.set(p.cap);
    this.door.color.set(p.door);
    this.entry.color.set(p.entry);
    this.doorDetail.color.set(detailTone(p.door));
    this.entryDetail.color.set(detailTone(p.entry));
    this.glass.color.set(p.glass);
    this.ground.color.set(p.ground);
    this.demo.color.set(p.demo);
    this.added.color.set(p.added);
    this.furn.color.set(p.furn);
    this.furnDark.color.set(p.furnDark);
    this.furnLine.color.set(p.furnLine);
    const accent = new THREE.Color(p.accent);
    this.accent = accent;
    for (const m of this.colored.values()) m.dispose();
    this.colored.clear();
    for (const z of ZONES) {
      this.zones[z].color.set(p.zones[z]);
      this.selected[z].color.set(p.zones[z]).lerp(accent, 0.22);
    }
  }

  dispose(): void {
    const all = [this.wall, this.ceiling, this.cap, this.door, this.entry, this.doorDetail, this.entryDetail, this.glass, this.ground, this.demo, this.added, this.furn, this.furnDark, this.light, this.mirror, this.pipe, this.beam, this.furnLine, ...Object.values(this.zones), ...Object.values(this.selected)];
    for (const m of all) m.dispose();
    for (const m of this.colored.values()) m.dispose();
    this.colored.clear();
    for (const m of this.fins.values()) m.dispose();
    this.fins.clear();
    for (const m of this.ceilings.values()) m.dispose();
    this.ceilings.clear();
  }
}

// Geometrías de tamaño 1 que comparten todas las piezas de los muebles (cada una con su escala): un
// mueble con detalle tiene decenas de piezas (una estantería, sus libros) y así no se crea una
// geometría por pieza. No se liberan con el modelo (ver disposeGroup).
const shared = <T extends THREE.BufferGeometry>(g: T): T => {
  g.userData.shared = true;
  return g;
};
const UNIT_BOX = shared(new THREE.BoxGeometry(1, 1, 1));
const UNIT_EDGES = shared(new THREE.EdgesGeometry(UNIT_BOX));
// 18 × 12: casi la mitad de triángulos que 24 × 16 y, a la escala de una maceta o una lámpara, igual de redonda.
const UNIT_BALL = shared(new THREE.SphereGeometry(1, 18, 12));
const UNIT_DISC = shared(new THREE.CylinderGeometry(1, 1, 1, 48).rotateX(Math.PI / 2));
const UNIT_CYL = new Map<number, THREE.CylinderGeometry>();
const unitCyl = (taper: number) => {
  let g = UNIT_CYL.get(taper);
  if (!g) UNIT_CYL.set(taper, (g = shared(new THREE.CylinderGeometry(taper, 1, 1, 28))));
  return g;
};

/** Caja de un mueble: la geometría compartida con su escala, o redondeada a su medida. */
function partBox(b: Box, mat: THREE.Material, round: number, outline: THREE.LineBasicMaterial | null): THREE.Mesh {
  const w = b.length;
  const h = b.z1 - b.z0;
  const d = b.thickness;
  const r = Math.min(round, w / 2, h / 2, d / 2) * 0.999;
  if (r > 0.05) return boxMesh(b, mat, 0, round);
  const mesh = new THREE.Mesh(UNIT_BOX, mat);
  mesh.scale.set(w, h, d);
  mesh.position.set(b.c.x, (b.z0 + b.z1) / 2, b.c.y);
  mesh.rotation.y = -Math.atan2(b.u.y, b.u.x);
  if (outline) mesh.add(new THREE.LineSegments(UNIT_EDGES, outline));
  return mesh;
}

// Cajas redondeadas ya hechas, por medidas redondeadas al milímetro: muchas piezas se repiten
// (puertas de armario, cajones, patas) y hacer cada una cuesta. Se comparten entre modelos, así que
// van marcadas para que disposeGroup no las libere. Pasado el tope se hacen sin guardar.
const ROUNDED = new Map<string, THREE.BufferGeometry>();
const ROUNDED_MAX = 1500;
const mm = (v: number) => Math.round(v * 10) / 10;

function roundedBox(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const key = `${mm(w)}|${mm(h)}|${mm(d)}|${mm(r)}`;
  const hit = ROUNDED.get(key);
  if (hit) return hit;
  const g = new RoundedBoxGeometry(mm(w), mm(h), mm(d), 3, mm(r));
  if (ROUNDED.size < ROUNDED_MAX) {
    g.userData.shared = true;
    ROUNDED.set(key, g);
  }
  return g;
}

function boxMesh(b: Box, mat: THREE.Material | THREE.Material[], grow = 0, round = 0): THREE.Mesh {
  const w = b.length + grow;
  const h = b.z1 - b.z0 + grow / 2;
  const d = b.thickness + grow;
  // Aristas redondeadas, sin pasar de la mitad del lado más corto.
  const r = Math.min(round, w / 2, h / 2, d / 2) * 0.999;
  const g = r > 0.05 ? roundedBox(w, h, d, r) : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(g, mat);
  mesh.position.set(b.c.x, (b.z0 + b.z1) / 2 + grow / 4, b.c.y);
  mesh.rotation.y = -Math.atan2(b.u.y, b.u.x);
  if (b.roll) mesh.rotation.z = b.roll;
  return mesh;
}

export interface FloorInfo {
  key: string;
  labelAt: { x: number; y: number };
}

/** Material del suelo de una estancia, marcado si es la elegida. */
function floorMaterial(f: Model3D['floors'][number], mats: Materials, sel: boolean): THREE.Material {
  const zone: ZoneKey = f.use ?? 'none';
  return f.color ? mats.finish(f.color, sel, 0.8) : sel ? mats.selected[zone] : mats.zones[zone];
}

/** Marca la estancia elegida cambiando solo el material de los suelos, sin rehacer el modelo. */
export function selectFloor(root: THREE.Object3D, m: Model3D, mats: Materials, selectedKey: string | null): void {
  const floors = root.getObjectByName('suelos');
  if (!floors) return;
  m.floors.forEach((f, i) => {
    const mesh = floors.children[i];
    if (mesh instanceof THREE.Mesh) mesh.material = floorMaterial(f, mats, f.key === selectedKey);
  });
}

/** Grupo con todo el modelo. Los suelos llevan en userData la estancia, para poder pincharlos. */
export function buildGroup(m: Model3D, mats: Materials, selectedKey: string | null): THREE.Group {
  const root = new THREE.Group();
  root.name = 'modelo';

  const floors = new THREE.Group();
  floors.name = 'suelos';
  for (const f of m.floors) {
    const shape = new THREE.Shape(f.polygon.map((p) => new THREE.Vector2(p.x, p.y)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false });
    const mesh = new THREE.Mesh(geo, floorMaterial(f, mats, f.key === selectedKey));
    mesh.rotation.x = Math.PI / 2; // (x, y) del plano → (x, z); el grosor queda de −3 a 0
    mesh.receiveShadow = true;
    mesh.userData = { key: f.key, labelAt: f.labelAt } satisfies FloorInfo;
    floors.add(mesh);
  }
  root.add(floors);

  // Techos a la altura de los muros, escondidos: los enciende la visita virtual.
  const ceilings = new THREE.Group();
  ceilings.name = 'techos';
  ceilings.visible = false;
  for (const f of m.floors) {
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(f.polygon.map((p) => new THREE.Vector2(p.x, p.y)))), f.ceilingColor ? mats.ceilingOf(f.ceilingColor) : mats.ceiling);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.y = (f.ceiling ? Math.min(f.ceiling, m.top) : m.top) - 0.3;
    ceilings.add(mesh);
  }
  root.add(ceilings);

  const walls = new THREE.Group();
  walls.name = 'muros';
  for (const w of m.walls) {
    const mesh = boxMesh(w, mats.wallFaces);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    walls.add(mesh);
  }
  for (const l of m.leaves) {
    // Con color propio (acabados), la hoja y sus molduras de ese color; si no, los del tema.
    const mat = l.glass
      ? mats.glass
      : l.color
        ? mats.finish(l.detail ? detailTone(l.color) : l.color, false, 0.55)
        : l.detail
          ? l.entry
            ? mats.entryDetail
            : mats.doorDetail
          : l.entry
            ? mats.entry
            : mats.door;
    const mesh = boxMesh(l, mat);
    mesh.castShadow = !l.glass && !l.detail;
    mesh.receiveShadow = !l.glass;
    walls.add(mesh);
  }
  for (const part of m.hardware) {
    const mesh = partMesh(part, mats);
    mesh.castShadow = false;
    walls.add(mesh);
  }
  for (const p of m.panes) walls.add(boxMesh(p, mats.glass));
  for (const f of m.fixtures) {
    const mesh = boxMesh(f, mats.furn);
    mesh.castShadow = false;
    walls.add(mesh);
  }
  for (const p of m.finishes) {
    const mesh = boxMesh(p, mats.finish(p.color, false, p.kind === 'tile' ? 0.35 : 0.95));
    mesh.receiveShadow = true;
    walls.add(mesh);
  }
  root.add(compactGroup(walls));

  if (m.structure.length) {
    // Pilares, vigas y patinillos como los muros; la bajante vista, un tubo gris.
    const struct = new THREE.Group();
    struct.name = 'estructura';
    for (const e of m.structure) {
      let mesh: THREE.Mesh;
      if (e.round) {
        mesh = new THREE.Mesh(unitCyl(1), e.kind === 'bajante' ? mats.pipe : mats.roundPillarFaces);
        mesh.scale.set(e.length / 2, e.z1 - e.z0, e.length / 2);
        mesh.position.set(e.c.x, (e.z0 + e.z1) / 2, e.c.y);
      } else {
        // Pilares y vigas de hormigón; patinillos y forrados, como las paredes.
        mesh = boxMesh(e, e.kind === 'viga' ? mats.beam : e.kind === 'pilar' ? mats.pillarFaces : mats.wallFaces);
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { structureId: e.structureId };
      struct.add(mesh);
    }
    root.add(compactGroup(struct));
  }

  if (m.furniture.length) {
    // Muebles como en el artefacto: blancos con un contorno fino gris; el vidrio, sin sombra. Con los
    // acabados, cada pieza con el suyo (madera, tela, metal…) y sin contorno. Los complementos, de su
    // color y sin contorno. Las piezas redondeadas (cojines, colchones), sin contorno.
    const furn = new THREE.Group();
    furn.name = 'muebles';
    for (const part of m.furniture) {
      const mesh = partMesh(part, mats);
      const lit = part.m === 'light' || part.fin === 'lamp' || part.fin === 'ember' || part.fin === 'flame';
      mesh.castShadow = part.m !== 'glass' && !lit;
      mesh.receiveShadow = part.m !== 'glass' && !lit;
      furn.add(mesh);
    }
    root.add(compactGroup(furn));
  }

  if (m.demolished.length || m.added.length) {
    const obras = new THREE.Group();
    obras.name = 'obras';
    // Lo nuevo, en rojo y un pelo más grande para que tape el muro; lo derribado, como un fantasma amarillo.
    for (const b of m.added) obras.add(boxMesh(b, mats.addedFaces, 0.8));
    for (const b of m.demolished) obras.add(boxMesh(b, mats.demo));
    root.add(compactGroup(obras));
  }
  return root;
}

/** Malla de una pieza de mueble (o de una manilla): caja, disco, bola o cilindro, con su material. */
function partMesh(part: FurniturePart, mats: Materials): THREE.Mesh {
  const byMat = { glass: mats.glass, dark: mats.furnDark, light: mats.light, mirror: mats.mirror } as const;
  const mat = part.fin ? mats.fin(part.fin) : part.m === 'furn' ? (part.color ? mats.finish(part.color, false, 0.75) : mats.furn) : byMat[part.m];
  let mesh: THREE.Mesh;
  if (part.shape === 'box') {
    mesh = partBox(part.box, mat, part.r ?? 0, part.m === 'furn' && !part.color && !part.fin && !part.r ? mats.furnLine : null);
  } else if (part.shape === 'disc') {
    // Cilindro tumbado, con el eje hacia el frente del mueble.
    mesh = new THREE.Mesh(UNIT_DISC, mat);
    mesh.scale.set(part.rx, (part.z1 - part.z0) / 2, part.thickness);
    mesh.position.set(part.c.x, (part.z0 + part.z1) / 2, part.c.y);
    mesh.rotation.y = -part.angle;
  } else {
    mesh = new THREE.Mesh(part.shape === 'ball' ? UNIT_BALL : unitCyl(part.taper ?? 1), mat);
    mesh.scale.set(part.rx, part.shape === 'ball' ? (part.z1 - part.z0) / 2 : part.z1 - part.z0, part.ry);
    mesh.position.set(part.c.x, (part.z0 + part.z1) / 2, part.c.y);
    mesh.rotation.y = -part.angle;
  }
  return mesh;
}

export function disposeGroup(g: THREE.Object3D): void {
  g.traverse((o) => {
    // Las instancias llevan sus matrices en la tarjeta gráfica aunque la geometría sea compartida.
    if (o instanceof THREE.InstancedMesh) o.dispose();
    if ((o instanceof THREE.Mesh || o instanceof THREE.LineSegments) && !o.geometry.userData.shared) o.geometry.dispose();
  });
}

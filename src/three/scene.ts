// De las piezas 3D (model3d.ts) a objetos de Three.js, con los colores del artefacto leídos de las
// variables CSS del tema. Los materiales se crean una vez y se recolorean al cambiar de tema; las
// geometrías se rehacen y se liberan con cada cambio del plano.

import * as THREE from 'three';
import type { RoomUse } from '../model/types';
import type { Box, Model3D } from './model3d';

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
const std = (roughness: number) => new THREE.MeshStandardMaterial({ roughness, metalness: 0 });

/** Materiales compartidos por todas las piezas. */
export class Materials {
  wall = std(0.95);
  /** Techo de las estancias, que solo se ve en la visita virtual (desde dentro). */
  ceiling = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide });
  cap = std(0.9);
  door = std(0.8);
  entry = std(0.8);
  glass = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.32, roughness: 0.1, metalness: 0, depthWrite: false });
  ground = std(1);
  demo = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.4, roughness: 1, metalness: 0, depthWrite: false });
  added = std(0.9);
  furn = std(0.85);
  furnDark = std(0.5);
  /** Pantallas y bombillas encendidas, y espejos: no cambian con el tema. */
  light = new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffd27a', emissiveIntensity: 0.85, roughness: 0.9, metalness: 0 });
  mirror = new THREE.MeshStandardMaterial({ color: '#dfe8ec', roughness: 0.12, metalness: 0.35 });
  furnLine = new THREE.LineBasicMaterial();
  zones = Object.fromEntries(ZONES.map((z) => [z, std(1)])) as Record<ZoneKey, THREE.MeshStandardMaterial>;
  selected = Object.fromEntries(ZONES.map((z) => [z, std(1)])) as Record<ZoneKey, THREE.MeshStandardMaterial>;
  /** Materiales de los acabados, por color (y el de la estancia seleccionada). */
  private colored = new Map<string, THREE.MeshStandardMaterial>();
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

  apply(p: Palette): void {
    this.wall.color.set(p.wall);
    this.ceiling.color.set(p.wall);
    this.cap.color.set(p.cap);
    this.door.color.set(p.door);
    this.entry.color.set(p.entry);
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
    const all = [this.wall, this.ceiling, this.cap, this.door, this.entry, this.glass, this.ground, this.demo, this.added, this.furn, this.furnDark, this.light, this.mirror, this.furnLine, ...Object.values(this.zones), ...Object.values(this.selected)];
    for (const m of all) m.dispose();
    for (const m of this.colored.values()) m.dispose();
    this.colored.clear();
  }
}

function boxMesh(b: Box, mat: THREE.Material | THREE.Material[], grow = 0): THREE.Mesh {
  const g = new THREE.BoxGeometry(b.length + grow, b.z1 - b.z0 + grow / 2, b.thickness + grow);
  const mesh = new THREE.Mesh(g, mat);
  mesh.position.set(b.c.x, (b.z0 + b.z1) / 2 + grow / 4, b.c.y);
  mesh.rotation.y = -Math.atan2(b.u.y, b.u.x);
  return mesh;
}

export interface FloorInfo {
  key: string;
  labelAt: { x: number; y: number };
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
    const zone: ZoneKey = f.use ?? 'none';
    const sel = f.key === selectedKey;
    const mesh = new THREE.Mesh(geo, f.color ? mats.finish(f.color, sel, 0.8) : sel ? mats.selected[zone] : mats.zones[zone]);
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
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(f.polygon.map((p) => new THREE.Vector2(p.x, p.y)))), mats.ceiling);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.y = m.top - 0.3;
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
    const mesh = boxMesh(l, l.glass ? mats.glass : l.entry ? mats.entry : mats.door);
    mesh.castShadow = !l.glass;
    mesh.receiveShadow = !l.glass;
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
  root.add(walls);

  if (m.furniture.length) {
    // Muebles como en el artefacto: blancos con un contorno fino gris; el vidrio, sin sombra. Los
    // complementos, de su color y sin contorno.
    const furn = new THREE.Group();
    furn.name = 'muebles';
    const byMat = { glass: mats.glass, dark: mats.furnDark, light: mats.light, mirror: mats.mirror } as const;
    for (const part of m.furniture) {
      const mat = part.m === 'furn' ? (part.color ? mats.finish(part.color, false, 0.75) : mats.furn) : byMat[part.m];
      let mesh: THREE.Mesh;
      if (part.shape === 'box') {
        mesh = boxMesh(part.box, mat);
        if (part.m === 'furn' && !part.color) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), mats.furnLine));
      } else if (part.shape === 'disc') {
        // Cilindro tumbado, con el eje hacia el frente del mueble.
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48).rotateX(Math.PI / 2), mat);
        mesh.scale.set(part.rx, (part.z1 - part.z0) / 2, part.thickness);
        mesh.position.set(part.c.x, (part.z0 + part.z1) / 2, part.c.y);
        mesh.rotation.y = -part.angle;
      } else {
        const geo = part.shape === 'ball' ? new THREE.SphereGeometry(1, 24, 16) : new THREE.CylinderGeometry(part.taper ?? 1, 1, 1, 28);
        mesh = new THREE.Mesh(geo, mat);
        mesh.scale.set(part.rx, part.shape === 'ball' ? (part.z1 - part.z0) / 2 : part.z1 - part.z0, part.ry);
        mesh.position.set(part.c.x, (part.z0 + part.z1) / 2, part.c.y);
        mesh.rotation.y = -part.angle;
      }
      mesh.castShadow = part.m !== 'glass' && part.m !== 'light';
      mesh.receiveShadow = part.m !== 'glass' && part.m !== 'light';
      furn.add(mesh);
    }
    root.add(furn);
  }

  if (m.demolished.length || m.added.length) {
    const obras = new THREE.Group();
    obras.name = 'obras';
    // Lo nuevo, en rojo y un pelo más grande para que tape el muro; lo derribado, como un fantasma amarillo.
    for (const b of m.added) obras.add(boxMesh(b, mats.addedFaces, 0.8));
    for (const b of m.demolished) obras.add(boxMesh(b, mats.demo));
    root.add(obras);
  }
  return root;
}

export function disposeGroup(g: THREE.Object3D): void {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose();
  });
}

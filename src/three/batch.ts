// Menos objetos que dibujar: las piezas se crean una a una (más fácil de leer y de probar) y al final
// se juntan. Las que comparten geometría (las cajas, bolas y cilindros de tamaño 1 de los muebles y las
// cajas redondeadas guardadas) pasan a instancias; las de geometría propia (muros, hojas, acabados) se
// funden en una sola geometría por material. Cada grupo de piezas iguales se dibuja de una vez.

import * as THREE from 'three';

type Mat = THREE.Material | THREE.Material[];

interface Flags {
  cast: boolean;
  receive: boolean;
}

/** Clave de material (o de lista de materiales) y sombras. */
function key(mat: Mat, f: Flags, extra = ''): string {
  const id = Array.isArray(mat) ? mat.map((m) => m.id).join(',') : String(mat.id);
  return `${extra}|${id}|${f.cast ? 1 : 0}${f.receive ? 1 : 0}`;
}

interface Instanced extends Flags {
  geo: THREE.BufferGeometry;
  mat: Mat;
  matrices: THREE.Matrix4[];
}

interface Merged extends Flags {
  mat: Mat;
  parts: { geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }[];
}

/** Atributos que se saben fundir (los de BoxGeometry). */
const MERGEABLE = (g: THREE.BufferGeometry) => !!g.attributes.position && !!g.attributes.normal && !!g.attributes.uv && Object.keys(g.attributes).length === 3;

/**
 * Junta las mallas hijas de un grupo (sin anidar, salvo los contornos de los muebles) y devuelve el
 * grupo con las mallas juntadas. Las geometrías propias que se funden se liberan aquí.
 */
export function compactGroup(group: THREE.Group): THREE.Group {
  const inst = new Map<string, Instanced>();
  const merged = new Map<string, Merged>();
  const lines = new Map<THREE.LineBasicMaterial, { geo: THREE.BufferGeometry; matrices: THREE.Matrix4[] }>();
  const keep: THREE.Object3D[] = [];

  for (const o of group.children) {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) {
      keep.push(o);
      continue;
    }
    o.updateMatrix();
    for (const c of o.children) {
      if (c instanceof THREE.LineSegments && c.material instanceof THREE.LineBasicMaterial) {
        c.updateMatrix();
        let l = lines.get(c.material);
        if (!l) lines.set(c.material, (l = { geo: c.geometry, matrices: [] }));
        l.matrices.push(o.matrix.clone().multiply(c.matrix));
      }
    }
    const flags = { cast: o.castShadow, receive: o.receiveShadow };
    const geo = o.geometry as THREE.BufferGeometry;
    if (geo.userData.shared) {
      const k = key(o.material, flags, geo.uuid);
      let g = inst.get(k);
      if (!g) inst.set(k, (g = { geo, mat: o.material, matrices: [], ...flags }));
      g.matrices.push(o.matrix.clone());
    } else if (MERGEABLE(geo)) {
      const k = key(o.material, flags);
      let g = merged.get(k);
      if (!g) merged.set(k, (g = { mat: o.material, parts: [], ...flags }));
      g.parts.push({ geo, matrix: o.matrix.clone() });
    } else {
      keep.push(o);
    }
  }

  const out = new THREE.Group();
  out.name = group.name;
  out.visible = group.visible;
  for (const o of keep) out.add(o);
  for (const g of inst.values()) {
    if (g.matrices.length === 1) {
      const mesh = new THREE.Mesh(g.geo, g.mat);
      g.matrices[0].decompose(mesh.position, mesh.quaternion, mesh.scale);
      Object.assign(mesh, { castShadow: g.cast, receiveShadow: g.receive });
      out.add(mesh);
      continue;
    }
    const mesh = new THREE.InstancedMesh(g.geo, g.mat, g.matrices.length);
    g.matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = g.cast;
    mesh.receiveShadow = g.receive;
    out.add(mesh);
  }
  for (const g of merged.values()) {
    // Las caras de un muro llevan cinco veces el mismo material y la tapa otro: un grupo por material
    // distinto, no por cara.
    const list = Array.isArray(g.mat) ? g.mat : [g.mat];
    const uniq = [...new Set(list)];
    const remap = list.map((m) => uniq.indexOf(m));
    const mesh = new THREE.Mesh(mergeParts(g.parts, uniq.length, remap), uniq.length === 1 ? uniq[0] : uniq);
    mesh.castShadow = g.cast;
    mesh.receiveShadow = g.receive;
    out.add(mesh);
    for (const p of g.parts) p.geo.dispose();
  }
  for (const [mat, l] of lines) out.add(new THREE.LineSegments(mergeLines(l.geo, l.matrices), mat));
  return out;
}

/**
 * Funde geometrías indexadas (o no) con su matriz. Con varios materiales, respeta los grupos de cada
 * geometría (las caras de una caja) y deja un grupo por material.
 */
export function mergeParts(parts: { geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }[], nMats: number, remap?: number[]): THREE.BufferGeometry {
  let nv = 0;
  for (const p of parts) nv += p.geo.attributes.position.count;
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const uv = new Float32Array(nv * 2);
  const byMat: number[][] = Array.from({ length: nMats }, () => []);
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  let base = 0;
  for (const { geo, matrix } of parts) {
    const P = geo.attributes.position;
    const N = geo.attributes.normal;
    const U = geo.attributes.uv;
    nm.getNormalMatrix(matrix);
    for (let i = 0; i < P.count; i++) {
      const j = (base + i) * 3;
      v.fromBufferAttribute(P, i).applyMatrix4(matrix);
      pos[j] = v.x;
      pos[j + 1] = v.y;
      pos[j + 2] = v.z;
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      nor[j] = v.x;
      nor[j + 1] = v.y;
      nor[j + 2] = v.z;
      uv[(base + i) * 2] = U.getX(i);
      uv[(base + i) * 2 + 1] = U.getY(i);
    }
    const index = geo.index;
    const total = index ? index.count : P.count;
    const groups = nMats > 1 && geo.groups.length ? geo.groups : [{ start: 0, count: total, materialIndex: 0 }];
    for (const g of groups) {
      const m = nMats > 1 ? (remap?.[g.materialIndex ?? 0] ?? g.materialIndex ?? 0) : 0;
      const list = byMat[Math.min(nMats - 1, m)];
      const end = Math.min(total, g.start + g.count);
      for (let k = g.start; k < end; k++) list.push(base + (index ? index.getX(k) : k));
    }
    base += P.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const all: number[] = [];
  byMat.forEach((list, m) => {
    if (!list.length) return;
    if (nMats > 1) out.addGroup(all.length, list.length, m);
    for (const i of list) all.push(i);
  });
  out.setIndex(all);
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/** Contornos: la misma geometría de líneas repetida con cada matriz, en una sola. */
function mergeLines(geo: THREE.BufferGeometry, matrices: THREE.Matrix4[]): THREE.BufferGeometry {
  const P = geo.attributes.position;
  const index = geo.index;
  const n = index ? index.count : P.count;
  const pos = new Float32Array(n * 3 * matrices.length);
  const v = new THREE.Vector3();
  let o = 0;
  for (const m of matrices) {
    for (let k = 0; k < n; k++) {
      v.fromBufferAttribute(P, index ? index.getX(k) : k).applyMatrix4(m);
      pos[o++] = v.x;
      pos[o++] = v.y;
      pos[o++] = v.z;
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.computeBoundingSphere();
  return out;
}

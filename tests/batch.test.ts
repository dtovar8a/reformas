import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { compactGroup } from '../src/three/batch';

const shared = (g: THREE.BufferGeometry) => {
  g.userData.shared = true;
  return g;
};

describe('compactGroup', () => {
  it('las piezas con la misma geometría compartida y el mismo material pasan a una sola malla instanciada', () => {
    const unit = shared(new THREE.BoxGeometry(1, 1, 1));
    const mat = new THREE.MeshStandardMaterial();
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(unit, mat);
      m.position.set(i * 100, 0, 0);
      m.scale.set(10, 20, 30);
      m.castShadow = true;
      g.add(m);
    }
    const out = compactGroup(g);
    expect(out.children).toHaveLength(1);
    const inst = out.children[0] as THREE.InstancedMesh;
    expect(inst).toBeInstanceOf(THREE.InstancedMesh);
    expect(inst.count).toBe(3);
    expect(inst.castShadow).toBe(true);
    const m = new THREE.Matrix4();
    inst.getMatrixAt(2, m);
    expect(new THREE.Vector3().setFromMatrixPosition(m).x).toBe(200);
  });

  it('las de geometría propia se funden por material, con un grupo por material distinto (no por cara)', () => {
    const wall = new THREE.MeshStandardMaterial();
    const cap = new THREE.MeshStandardMaterial();
    const faces = [wall, wall, cap, wall, wall, wall];
    const g = new THREE.Group();
    const a = new THREE.Mesh(new THREE.BoxGeometry(100, 260, 10), faces);
    const b = new THREE.Mesh(new THREE.BoxGeometry(200, 260, 10), faces);
    b.position.set(500, 130, 0);
    b.rotation.y = Math.PI / 2;
    g.add(a, b);
    const out = compactGroup(g);
    expect(out.children).toHaveLength(1);
    const mesh = out.children[0] as THREE.Mesh;
    expect(mesh.material).toEqual([wall, cap]);
    expect(mesh.geometry.groups.map((q) => q.materialIndex)).toEqual([0, 1]);
    // Dos cajas: 12 triángulos cada una, las tapas (2 por caja) en el grupo del segundo material.
    expect(mesh.geometry.index!.count / 3).toBe(24);
    expect(mesh.geometry.groups[1].count / 3).toBe(4);
    // La segunda caja, girada y movida: llega hasta x = 505 (medio grueso) y z = 100.
    const box = mesh.geometry.boundingBox!;
    expect(box.max.x).toBeCloseTo(505, 6);
    expect(box.max.z).toBeCloseTo(100, 6);
  });

  it('los contornos de los muebles se juntan en unas solas líneas', () => {
    const unit = shared(new THREE.BoxGeometry(1, 1, 1));
    const edges = shared(new THREE.EdgesGeometry(unit));
    const line = new THREE.LineBasicMaterial();
    const mat = new THREE.MeshStandardMaterial();
    const g = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(unit, mat);
      m.position.x = i * 50;
      m.add(new THREE.LineSegments(edges, line));
      g.add(m);
    }
    const out = compactGroup(g);
    const lines = out.children.filter((o) => o instanceof THREE.LineSegments) as THREE.LineSegments[];
    expect(lines).toHaveLength(1);
    expect(lines[0].geometry.attributes.position.count).toBe(edges.attributes.position.count * 4);
  });

  it('conserva el nombre y la visibilidad del grupo y deja lo que no sabe juntar', () => {
    const g = new THREE.Group();
    g.name = 'muebles';
    g.visible = false;
    // Sin normales ni coordenadas de textura: no se funde.
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    const odd = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    g.add(odd);
    const out = compactGroup(g);
    expect(out.name).toBe('muebles');
    expect(out.visible).toBe(false);
    expect(out.children).toHaveLength(1);
    expect(out.children[0]).toBe(odd);
  });
});

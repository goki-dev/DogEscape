/** Small helpers for building toy-like Three.js models: shared materials and shapes. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// --- Shared materials and shapes ------------------------------------------------
const materials = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: string, rough = 0.75, metal = 0): THREE.MeshStandardMaterial {
  const key = `${color}/${rough}/${metal}`;
  let m = materials.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
    materials.set(key, m);
  }
  return m;
}
export const gold = () => mat('#ffcf4a', 0.3, 0.6);

const shapes = new Map<string, THREE.BufferGeometry>();
export function shape<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = shapes.get(key);
  if (!g) {
    g = make();
    shapes.set(key, g);
  }
  return g as T;
}
export const box = (w: number, h: number, d: number, r = 0.04) =>
  shape(`box${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)));
export const block = (w: number, h: number, d: number) => shape(`block${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const ball = (r: number) => shape(`ball${r}`, () => new THREE.SphereGeometry(r, 28, 18));
export const pill = (r: number, len: number) => shape(`pill${r},${len}`, () => new THREE.CapsuleGeometry(r, len, 8, 18));
export const cyl = (top: number, bottom: number, h: number) =>
  shape(`cyl${top},${bottom},${h}`, () => new THREE.CylinderGeometry(top, bottom, h, 28));

export function add(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function group(parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

/** Ease `value` towards `target` at `rate` per second, frame-rate independent. */
export function ease(value: number, target: number, rate: number, dt: number): number {
  return target + (value - target) * Math.exp(-rate * dt);
}

/** Wrap radians into -PI..PI. */
export function wrapRad(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

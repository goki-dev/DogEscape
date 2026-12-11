/**
 * The watchers: tall, lanky plush toys with shaggy fur, very long arms, big round eyes,
 * a triangle-shaped head with soft edges, a wide closed smile, yellow gloves and yellow shoes.
 * Most are blue; some are pink and some are rainbow-coloured.
 *
 * Built facing +z, standing on y = 0, about 2.4 units tall (scale it to fit).
 */
import * as THREE from 'three';
import { add, ball, cyl, group, mat, pill, shape } from './kit3d';

export type FurKind = 'blue' | 'pink' | 'rainbow';

const FUR: Record<FurKind, { base: string; head: string; strands: string[] }> = {
  blue: { base: '#2c74b8', head: '#3383cc', strands: ['#3b8fd9', '#2c74b8', '#4fa0e6', '#3383cc', '#5aa9ea'] },
  pink: { base: '#e0589c', head: '#ea6aa8', strands: ['#ff7fc0', '#f2609f', '#ff9ad0', '#e85a9e', '#ffb3da'] },
  rainbow: {
    base: '#9a6ad8',
    head: '#a77be0',
    strands: ['#ff4d4d', '#ff9a3d', '#ffd23f', '#4cc95a', '#3fa0ff', '#7a5cff', '#d45cff'],
  },
};

/** Which fur a watcher gets: 6 in 10 blue, 2 in 10 pink, 2 in 10 rainbow. */
export function furFor(seed: number): FurKind {
  let t = (seed * 0x6d2b79f5 + 0x9e3779b9) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const k = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return k < 0.2 ? 'pink' : k < 0.4 ? 'rainbow' : 'blue';
}

// --- Fur ------------------------------------------------------------------------------

/** One hair: a thin open cone from its root (y = 0) to its tip (y = 1). */
const STRAND = new THREE.ConeGeometry(0.011, 1, 5, 1, true).translate(0, 0.5, 0);
/** All hairs share one material; each hair gets its own colour. */
const STRAND_MAT = new THREE.MeshStandardMaterial({ roughness: 1 });
const UP = new THREE.Vector3(0, 1, 0);

interface Hair {
  p: THREE.Vector3;
  n: THREE.Vector3;
  len: number;
}

function seeded(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Draw a lot of hairs at once (one mesh, many copies), pointing outwards and drooping a little. */
function strands(parent: THREE.Object3D, hairs: Hair[], colours: THREE.Color[], rnd: () => number): void {
  const mesh = new THREE.InstancedMesh(STRAND, STRAND_MAT, hairs.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const mess = new THREE.Vector3();
  hairs.forEach((h, i) => {
    mess.set(rnd() - 0.5, rnd() - 1.1, rnd() - 0.5).multiplyScalar(0.7);
    q.setFromUnitVectors(UP, h.n.clone().add(mess).normalize());
    const w = 0.8 + rnd() * 0.6;
    sc.set(w, h.len * (0.7 + rnd() * 0.6), w);
    m.compose(h.p, q, sc);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, colours[Math.floor(rnd() * colours.length)]);
  });
  mesh.castShadow = true;
  parent.add(mesh);
}

/** A furry capsule (an arm, a leg, the body), standing upright, centred on its middle. */
function furry(parent: THREE.Object3D, fur: (typeof FUR)[FurKind], colours: THREE.Color[], r: number, len: number, y: number, seed: number): void {
  const g = group(parent, 0, y, 0);
  add(g, pill(r, len), mat(fur.base, 1));
  const rnd = seeded(seed);
  const n = Math.round((len + r * 2) * r * 7500);
  const hairs: Hair[] = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const h = (rnd() - 0.5) * (len + r * 1.6);
    const over = Math.abs(h) - len / 2;
    const rr = over > 0 ? r * Math.sqrt(Math.max(0, 1 - (over / r) ** 2)) : r;
    const p = new THREE.Vector3(Math.cos(a) * rr, h, Math.sin(a) * rr);
    const nrm = over > 0 ? new THREE.Vector3(p.x, Math.sign(h) * over, p.z).normalize() : new THREE.Vector3(p.x, 0, p.z).normalize();
    hairs.push({ p, n: nrm, len: 0.04 });
  }
  strands(g, hairs, colours, rnd);
}

/** The head's outline (radius, height), spun round: wide at the top, a rounded point at the chin. */
const OUTLINE = new THREE.SplineCurve([
  new THREE.Vector2(0.001, -0.25),
  new THREE.Vector2(0.06, -0.22),
  new THREE.Vector2(0.15, -0.06),
  new THREE.Vector2(0.24, 0.12),
  new THREE.Vector2(0.265, 0.19),
  new THREE.Vector2(0.21, 0.25),
  new THREE.Vector2(0.001, 0.27),
]);
const HEAD_DEPTH = 0.75; // the head is a bit flatter front to back

// --- The plush ----------------------------------------------------------------------------

export interface Plush {
  root: THREE.Group;
  /** Hips: swing about x to walk. */
  legs: THREE.Group[];
  /** Shoulders: swing about x; negative lifts the arms forwards. */
  arms: THREE.Group[];
  head: THREE.Group;
}

export function buildPlush(parent: THREE.Object3D, kind: FurKind, seed: number): Plush {
  const fur = FUR[kind];
  const colours = fur.strands.map((c) => new THREE.Color(c));
  const root = group(parent);
  const yellow = mat('#ffd23f', 0.45);

  // Legs, with big round yellow shoes.
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const hip = group(root, s * 0.1, 1.08, 0);
    furry(hip, fur, colours, 0.06, 0.95, -0.5, seed * 7 + 10 + s);
    const shoe = group(hip, 0, -1.08, 0.05);
    add(shoe, ball(0.1), yellow, 0, 0.08, 0.02).scale.set(0.85, 0.75, 1.35);
    add(shoe, cyl(0.09, 0.09, 0.03), mat('#ffffff', 0.6), 0, 0.015, 0.02).scale.set(0.95, 1, 1.5);
    add(shoe, cyl(0.004, 0.004, 0.08), mat('#ffffff', 0.6), 0, 0.15, 0.04).rotation.z = Math.PI / 2;
    legs.push(hip);
  }

  // Body: long and thin.
  furry(root, fur, colours, 0.14, 0.6, 1.4, seed * 7 + 3);

  // Arms: very long, hanging down past the hips, with puffy yellow gloves.
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const shoulder = group(root, s * 0.19, 1.72, 0);
    const hang = group(shoulder);
    hang.rotation.z = s * 0.1;
    furry(hang, fur, colours, 0.045, 1.1, -0.6, seed * 7 + 30 + s);
    const hand = group(hang, 0, -1.22, 0);
    add(hand, cyl(0.06, 0.06, 0.04), mat('#ffe27a', 0.45), 0, 0.05, 0);
    add(hand, ball(0.07), yellow).scale.set(1, 1.15, 0.75);
    for (let f = 0; f < 4; f++) add(hand, pill(0.02, 0.08), yellow, (f - 1.5) * 0.032, -0.1, 0);
    add(hand, pill(0.02, 0.05), yellow, s * 0.065, -0.02, 0.01).rotation.z = s * 0.6;
    arms.push(shoulder);
  }

  // Head: an upside-down triangle with soft edges.
  const head = group(root, 0, 2.1, 0);
  add(head, shape('plushHead', () => new THREE.LatheGeometry(OUTLINE.getSpacedPoints(40), 48)), mat(fur.head, 1)).scale.set(1, 1, HEAD_DEPTH);
  // Fur all over it; just short fuzz on the face, so the eyes and smile stay clear.
  const rnd = seeded(seed * 7 + 99);
  const hairs: Hair[] = [];
  for (let i = 0; i < 2200; i++) {
    const t = rnd();
    const p2 = OUTLINE.getPointAt(t);
    const tan = OUTLINE.getTangentAt(t);
    const ang = rnd() * Math.PI * 2;
    const face = Math.sin(ang) > 0.3 && p2.y > -0.2 && p2.y < 0.22;
    if (face && rnd() < 0.85) continue;
    const p = new THREE.Vector3(Math.cos(ang) * p2.x, p2.y, Math.sin(ang) * p2.x * HEAD_DEPTH);
    const n = new THREE.Vector3(Math.cos(ang) * tan.y, -tan.x, (Math.sin(ang) * tan.y) / HEAD_DEPTH).normalize();
    hairs.push({ p, n, len: face ? 0.015 : 0.05 });
  }
  strands(head, hairs, colours, rnd);
  // Big round eyes up in the wide part.
  for (const s of [-1, 1]) {
    add(head, ball(0.095), mat('#ffffff', 0.3), s * 0.1, 0.09, 0.15).scale.set(1, 1, 0.5);
    add(head, ball(0.037), mat('#111111', 0.2), s * 0.1, 0.12, 0.19);
  }
  // A wide, thick smile, lips closed.
  const smile = group(head, 0, -0.095, 0.11);
  smile.rotation.x = -0.45; // lie on the sloping face
  const lip = mat('#14253d', 0.5);
  const arc = add(smile, shape('plushSmile', () => new THREE.TorusGeometry(0.075, 0.016, 12, 32, Math.PI * 0.8)), lip);
  arc.rotation.z = Math.PI * 1.1;
  for (const t of [Math.PI * 1.1, Math.PI * 1.9]) add(smile, ball(0.019), lip, Math.cos(t) * 0.075, Math.sin(t) * 0.075, 0);

  return { root, legs, arms, head };
}

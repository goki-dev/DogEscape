/**
 * The 3D view (Three.js): toy-like models built from simple rounded shapes,
 * soft lighting and shadows, and a camera looking down at an angle.
 *
 * Game coordinates map straight across: game x is 3D x, game y is 3D z, and
 * 3D y is height. One tile is one unit. Models face +x, like angle 0.
 */
import * as THREE from 'three';
import { add, ball, block, box, cyl, ease, gold, group, mat, pill, shape, wrapRad } from './kit3d';
import { isWall, LASER_DIRS, WALL_HALF, type Crate, type Dog, type Game, type Level, type Prop, type Watcher } from './game';
import type { LevelDef } from './levels';
import { buildPlush, furFor } from './plush';
import { grassColour, Scenery, themeFor, type Theme } from './scenery';

const DEG = Math.PI / 180;
const WALL_H = 0.7;
const PITCH = 57 * DEG; // how steeply the camera looks down
const DOG_SCALE = 1.35;
const WATCHER_SCALE = 1;

/** Where the board may go on screen, in CSS pixels. */
export interface Frame {
  width: number;
  height: number;
  dpr: number;
  top: number; // space kept clear for the buttons
  bottom: number; // and for the hint
  side: number;
}

/** A point on screen, plus how many CSS pixels one tile is there. */
export interface ScreenPoint {
  x: number;
  y: number;
  tile: number;
}

// --- Textures --------------------------------------------------------------------
/** A floor texture: 512 pixels across covers 4 tiles. */
type FloorKind = 'planks' | 'darkPlanks' | 'greyPlanks' | 'checker' | 'terracotta' | 'carpet';

function floorTexture(kind: FloorKind): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  if (kind === 'planks' || kind === 'darkPlanks' || kind === 'greyPlanks') {
    // Rows of boards of different lengths, in light honey, darker walnut or whitewashed grey.
    const [dr, dg, db, base, edge] =
      kind === 'planks' ? [0, 38, 95, 228, 'rgba(120, 75, 35, 0.35)'] : kind === 'darkPlanks' ? [0, 52, 92, 190, 'rgba(70, 40, 20, 0.45)'] : [0, 6, 14, 222, 'rgba(90, 90, 100, 0.3)'];
    for (let row = 0; row < 8; row++) {
      let x = -((row * 97) % 200);
      while (x < 512) {
        const len = 160 + ((row * 31 + x) % 90);
        const shade = (base as number) + ((row * 13 + x) % 20);
        g.fillStyle = `rgb(${shade - (dr as number)}, ${shade - (dg as number)}, ${shade - (db as number)})`;
        g.fillRect(x, row * 64, len, 64);
        g.strokeStyle = edge as string;
        g.lineWidth = 3;
        g.strokeRect(x, row * 64, len, 64);
        x += len;
      }
    }
  } else if (kind === 'checker' || kind === 'terracotta') {
    // Square tiles, half a floor tile each: black-and-cream kitchen checks or warm clay tiles.
    for (let r = 0; r < 8; r++) {
      for (let q = 0; q < 8; q++) {
        if (kind === 'checker') g.fillStyle = (r + q) % 2 ? '#e9e2d2' : '#a9b6c2';
        else {
          const s = ((r * 7 + q * 13) % 5) * 6;
          g.fillStyle = `rgb(${214 - s}, ${132 - s}, ${92 - s})`;
        }
        g.fillRect(q * 64, r * 64, 64, 64);
      }
    }
    g.strokeStyle = kind === 'checker' ? 'rgba(255, 255, 255, 0.6)' : 'rgba(250, 230, 205, 0.7)';
    g.lineWidth = 4;
    for (let i = 0; i <= 8; i++) {
      g.beginPath();
      g.moveTo(i * 64, 0);
      g.lineTo(i * 64, 512);
      g.moveTo(0, i * 64);
      g.lineTo(512, i * 64);
      g.stroke();
    }
  } else {
    // Soft carpet: a flat colour with little flecks.
    g.fillStyle = '#c7b3d9';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 3000; i++) {
      const x = (i * 197) % 512;
      const y = (i * 331 + Math.floor(i / 7) * 17) % 512;
      g.fillStyle = i % 2 ? 'rgba(255, 255, 255, 0.12)' : 'rgba(90, 60, 120, 0.1)';
      g.fillRect(x, y, 3, 3);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/**
 * Every house has its own paint and floor, so the levels don't all look alike. The colours stay
 * soft, so the red view cones and the dog always stand out.
 */
interface HouseStyle {
  wall: string;
  wallTop: string;
  floor: FloorKind;
}
const HOUSE_STYLES: HouseStyle[] = [
  { wall: '#fbf3e4', wallTop: '#e2d2b6', floor: 'planks' }, // the classic: cream and honey wood
  { wall: '#e3f4ea', wallTop: '#a9d3b9', floor: 'checker' }, // mint kitchen
  { wall: '#e6eefb', wallTop: '#aebfdc', floor: 'greyPlanks' }, // sky blue
  { wall: '#fbe7e4', wallTop: '#e2b3aa', floor: 'darkPlanks' }, // blush pink
  { wall: '#fdf4cf', wallTop: '#e3cc85', floor: 'terracotta' }, // butter yellow
  { wall: '#efe7f8', wallTop: '#c3b1dc', floor: 'carpet' }, // lavender
  { wall: '#f4ece2', wallTop: '#c9a98a', floor: 'darkPlanks' }, // cocoa
  { wall: '#e8f3f6', wallTop: '#9fc8d2', floor: 'terracotta' }, // seaside
];
const floorMats = new Map<FloorKind, THREE.MeshStandardMaterial>();
function floorMat(kind: FloorKind): THREE.MeshStandardMaterial {
  let m = floorMats.get(kind);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: floorTexture(kind), roughness: kind === 'checker' || kind === 'terracotta' ? 0.45 : kind === 'carpet' ? 1 : 0.6 });
    floorMats.set(kind, m);
  }
  return m;
}
/** The style for level number `index`: the first level is the classic one, and neighbours differ. */
export function houseStyle(index: number): HouseStyle {
  return HOUSE_STYLES[(index * 3) % HOUSE_STYLES.length];
}

// --- Models ------------------------------------------------------------------------
const BEAGLE = {
  tan: '#d08a45',
  white: '#fffaf2',
  saddle: '#2e2622',
  ear: '#a9662c',
};

/** Bounce from small up to full size, with a little overshoot. */
function popScale(age: number): number {
  return 1 - Math.exp(-age * 7) * Math.cos(age * 16) * 0.6;
}

function beagleHead(parent: THREE.Object3D): { head: THREE.Group; ears: THREE.Group[]; hat: THREE.Group; eyes: THREE.Mesh[] } {
  const head = group(parent);
  const tan = mat(BEAGLE.tan, 0.8);
  const white = mat(BEAGLE.white, 0.8);
  const shiny = mat('#141010', 0.15);
  // A domed tan head.
  add(head, ball(0.21), tan).scale.set(1.05, 0.97, 0.92);
  // The white blaze: a thin slice of the head shape, nudged forward, so it lies on the
  // skin as a narrow stripe up the forehead that widens down towards the muzzle.
  add(head, ball(0.21), white, 0.024, -0.008, 0).scale.set(1.05, 0.97, 0.22);
  add(head, ball(0.21), white, 0.03, -0.07, 0).scale.set(1.05, 0.97, 0.42);
  // A long, square, white muzzle with soft jowls and a big black nose.
  const muzzle = add(head, pill(0.105, 0.14), white, 0.22, -0.06, 0);
  muzzle.rotation.z = Math.PI / 2;
  muzzle.scale.set(0.9, 1, 1.05);
  for (const s of [-1, 1]) add(head, ball(0.065), white, 0.26, -0.115, s * 0.055).scale.set(1.2, 0.75, 1);
  add(head, ball(0.058), shiny, 0.39, -0.035, 0).scale.set(0.8, 0.8, 1.15);
  const eyes: THREE.Mesh[] = [];
  const ears: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    // Soft brown eyes with a sparkle.
    const eye = add(head, ball(0.052), mat('#3a2010', 0.15), 0.155, 0.05, s * 0.105);
    add(eye, ball(0.026), shiny, 0.03, 0, s * 0.006);
    add(eye, ball(0.017), mat('#ffffff', 0.2), 0.038, 0.022, s * 0.01);
    eyes.push(eye);
    // Long, wide, floppy ears hanging down past the jaw: the beagle look.
    const ear = group(head, -0.04, 0.06, s * 0.19);
    const earMat = mat(BEAGLE.ear, 0.9);
    add(ear, ball(0.11), earMat, 0, -0.1, 0).scale.set(0.85, 1.4, 0.26);
    add(ear, ball(0.15), earMat, 0.01, -0.26, 0).scale.set(0.95, 1.1, 0.24);
    ear.rotation.x = -s * 0.16; // bottoms swing out a little from the cheeks
    ears.push(ear);
  }
  // A flower crown: big leaves and bright flowers, so it's plain the dog is carrying the plant disguise.
  const hat = group(head, -0.02, 0.17, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leaf = add(hat, ball(0.12), mat(i % 2 ? '#5cc26a' : '#3fa34d', 0.6), Math.cos(a) * 0.07, 0.08, Math.sin(a) * 0.07);
    leaf.scale.set(0.45, 1.25, 0.22);
    leaf.rotation.set(Math.sin(a) * 0.6, -a, -Math.cos(a) * 0.6);
  }
  for (const [x, y, z, col] of [
    [0.05, 0.2, 0.08, '#ff5fa2'],
    [-0.06, 0.22, -0.06, '#ffd23f'],
    [0.02, 0.27, -0.02, '#b77bff'],
  ] as [number, number, number, string][]) {
    flower(hat, col, x, y, z, 1.1);
  }
  hat.visible = false;
  return { head, ears, hat, eyes };
}

/** A little flower: petals round a yellow middle, facing up. */
function flower(parent: THREE.Object3D, color: string, x: number, y: number, z: number, size = 1): THREE.Group {
  const f = group(parent, x, y, z);
  f.scale.setScalar(size);
  const petal = mat(color, 0.45);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    add(f, ball(0.05), petal, Math.cos(a) * 0.055, 0, Math.sin(a) * 0.055).scale.set(1, 0.45, 1);
  }
  add(f, ball(0.035), mat('#ffe14a', 0.4), 0, 0.015, 0);
  return f;
}

/** Flowers dotted over a potted plant's leaves: the magic plant disguise has them, plain plants don't. */
function blooms(plant: THREE.Object3D, size: number): void {
  for (const [x, y, z, col] of [
    [0, 1.02, 0, '#ff5fa2'],
    [-0.2, 0.78, 0.12, '#ffd23f'],
    [0.2, 0.82, -0.06, '#b77bff'],
    [0.1, 0.72, 0.22, '#ff5fa2'],
    [-0.08, 0.75, -0.22, '#ff8a3d'],
  ] as [number, number, number, string][]) {
    flower(plant, col, x, y, z, size);
  }
}

/** A potted plant. Returns the leaves so they can sway. */
function pottedPlant(parent: THREE.Object3D): THREE.Group {
  const pot = mat('#d0703c', 0.7);
  add(parent, cyl(0.24, 0.17, 0.34), pot, 0, 0.17, 0);
  add(parent, cyl(0.27, 0.26, 0.08), mat('#e0834d', 0.7), 0, 0.34, 0);
  add(parent, cyl(0.235, 0.235, 0.02), mat('#5a3a22', 1), 0, 0.37, 0);
  const leaves = group(parent, 0, 0.36, 0);
  const dark = mat('#3fa34d', 0.6);
  const light = mat('#5cc26a', 0.6);
  for (const [x, y, z, r, light1] of [
    [0, 0.36, 0, 0.27, 0],
    [-0.18, 0.2, 0.06, 0.2, 1],
    [0.18, 0.22, -0.04, 0.21, 1],
    [0.06, 0.55, 0.08, 0.17, 1],
    [-0.08, 0.2, -0.16, 0.18, 0],
    [0.06, 0.18, 0.17, 0.17, 0],
  ]) {
    add(leaves, ball(r), light1 ? light : dark, x, y, z);
  }
  return leaves;
}

/** A puff of smoke: soft white clouds that burst out, swell and fade. */
class Poof {
  private readonly root: THREE.Group;
  private readonly puffs: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; vel: THREE.Vector3; size: number }[] = [];
  private age = 99;
  private static readonly TIME = 0.75;

  constructor(parent: THREE.Object3D, color = '#f7f4ee') {
    this.root = group(parent);
    this.root.visible = false;
    for (let i = 0; i < 18; i++) {
      const m = new THREE.MeshStandardMaterial({
        color,
        emissive: '#ffffff',
        emissiveIntensity: 0.3,
        roughness: 1,
        transparent: true,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ball(0.16), m);
      this.root.add(mesh);
      this.puffs.push({ mesh, mat: m, vel: new THREE.Vector3(), size: 1 });
    }
  }

  fire(x: number, z: number): void {
    this.age = 0;
    this.root.visible = true;
    this.root.position.set(x, 0, z);
    this.puffs.forEach((p, i) => {
      const a = (i / this.puffs.length) * Math.PI * 2 + Math.random() * 0.6;
      // The first few stay in the middle and hide the swap; the rest burst outwards.
      const centre = i < 6;
      const out = centre ? 0.15 + Math.random() * 0.2 : 0.9 + Math.random() * 0.9;
      p.mesh.position.set(Math.cos(a) * 0.12, 0.2 + Math.random() * 0.6, Math.sin(a) * 0.12);
      p.vel.set(Math.cos(a) * out, 0.3 + Math.random() * 0.9, Math.sin(a) * out);
      p.size = centre ? 2.4 + Math.random() * 0.8 : 1.1 + Math.random() * 0.9;
    });
    this.update(0);
  }

  update(dt: number): void {
    if (!this.root.visible) return;
    this.age += dt;
    const k = this.age / Poof.TIME;
    if (k >= 1) {
      this.root.visible = false;
      return;
    }
    // A cartoon cloud: the puffs burst out big, then shrink away as they drift.
    const grow = k < 0.18 ? 0.35 + 0.65 * Math.sin((k / 0.18) * (Math.PI / 2)) : 1 - Math.pow((k - 0.18) / 0.82, 1.6);
    for (const p of this.puffs) {
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(Math.exp(-4 * dt));
      p.mesh.scale.setScalar(Math.max(0.001, p.size * grow));
      p.mat.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
    }
  }
}

class DogModel {
  readonly root: THREE.Group;
  private readonly body: THREE.Group;
  private readonly legs: THREE.Group[] = [];
  private readonly tail: THREE.Group;
  readonly head: THREE.Group;
  private readonly ears: THREE.Group[];
  private readonly hat: THREE.Group;
  private readonly eyes: THREE.Mesh[];
  private readonly plant: THREE.Group;
  private readonly plantLeaves: THREE.Group;
  private readonly plantTail: THREE.Group;
  /** Which way the dog faces (radians, 0 = +x). */
  heading = 0.5;
  private readonly poof: Poof;
  private wasPlant = false;
  private popAge = 99; // seconds since the last poof

  constructor(parent: THREE.Object3D) {
    this.root = group(parent);
    this.body = group(this.root);
    this.body.scale.setScalar(DOG_SCALE);
    const tan = mat(BEAGLE.tan, 0.8);
    const white = mat(BEAGLE.white, 0.8);
    const b = this.body;

    add(b, pill(0.2, 0.36), tan, 0, 0.42, 0).rotation.z = Math.PI / 2;
    add(b, ball(0.2), mat(BEAGLE.saddle, 0.8), -0.06, 0.52, 0).scale.set(1.35, 0.55, 1.05);
    add(b, ball(0.19), white, 0.02, 0.34, 0).scale.set(1.5, 0.7, 0.95);
    add(b, ball(0.17), white, 0.24, 0.44, 0).scale.set(0.8, 1, 0.95);

    for (const [x, z] of [
      [0.2, 0.11],
      [0.2, -0.11],
      [-0.2, 0.11],
      [-0.2, -0.11],
    ]) {
      const leg = group(b, x, 0.3, z);
      add(leg, pill(0.065, 0.2), white, 0, -0.14, 0);
      this.legs.push(leg);
    }

    this.tail = group(b, -0.32, 0.52, 0);
    const tailInner = group(this.tail);
    tailInner.rotation.z = 0.45;
    add(tailInner, pill(0.045, 0.26), tan, 0, 0.15, 0);
    add(tailInner, ball(0.06), white, 0, 0.32, 0);

    const collar = add(b, shape('collar', () => new THREE.TorusGeometry(0.13, 0.03, 10, 30)), mat('#e63b3b', 0.5), 0.27, 0.58, 0);
    collar.rotation.set(0.4, Math.PI / 2, 0);
    add(b, ball(0.045), gold(), 0.35, 0.47, 0);

    const h = beagleHead(b);
    h.head.position.set(0.36, 0.76, 0);
    h.head.scale.setScalar(1.12); // a big puppy head
    this.head = h.head;
    this.ears = h.ears;
    this.hat = h.hat;
    this.eyes = h.eyes;

    // The plant disguise, with the tail poking out.
    this.plant = group(this.root);
    this.plantLeaves = pottedPlant(this.plant);
    blooms(this.plant, 1.5);
    this.plantTail = group(this.plant, -0.18, 0.5, 0.12);
    const pt = group(this.plantTail);
    pt.rotation.z = 0.9;
    add(pt, pill(0.05, 0.2), tan, 0, 0.12, 0);
    add(pt, ball(0.065), white, 0, 0.26, 0);
    this.plant.visible = false;
    this.poof = new Poof(parent);
  }

  reset(): void {
    this.heading = 0.6; // facing down and right, towards the camera
    this.wasPlant = false;
    this.popAge = 99;
  }

  update(dog: Dog, game: Game, dt: number): void {
    const t = game.time;
    this.root.visible = !dog.hidden;
    this.root.position.set(dog.x, 0, dog.y);

    // Turn smoothly towards where the dog is going.
    if (dog.moving) this.heading += wrapRad(dog.face * DEG - this.heading) * Math.min(1, dt * 12);
    let hop = 0;
    if (game.state === 'won') {
      hop = Math.abs(Math.sin(t * 9)) * 0.18;
    }
    this.body.rotation.y = -this.heading;
    this.body.position.y = hop + (dog.moving ? Math.abs(Math.sin(dog.step)) * 0.05 : 0);

    // Legs trot while moving.
    const swing = dog.moving ? Math.sin(dog.step) * 0.6 : 0;
    this.legs.forEach((leg, i) => (leg.rotation.z = (i === 0 || i === 3 ? 1 : -1) * swing));
    this.tail.rotation.x = Math.sin(dog.wag) * (game.state === 'won' ? 0.8 : 0.5);
    this.head.rotation.z = dog.moving ? Math.sin(dog.step * 2) * 0.04 : Math.sin(t * 1.5) * 0.05;
    for (const [i, ear] of this.ears.entries()) ear.rotation.z = dog.moving ? Math.sin(dog.step + i) * 0.25 : 0;
    const blink = t % 3.7 < 0.12 ? 0.15 : 1;
    for (const e of this.eyes) e.scale.y = blink;
    this.hat.visible = dog.hasPlant;

    // Turning into a plant: the dog wiggles, then poof! a cloud of smoke and it's a plant.
    // Poof back again when it moves.
    const isPlant = !dog.hidden && dog.disguise >= 1;
    if (isPlant !== this.wasPlant) {
      this.wasPlant = isPlant;
      this.popAge = 0;
      this.poof.fire(dog.x, dog.y);
    }
    this.popAge += dt;
    this.poof.update(dt);
    const pop = popScale(this.popAge);
    this.plant.visible = isPlant;
    this.body.visible = !isPlant;
    if (isPlant) {
      this.plant.scale.setScalar(pop);
      this.plantLeaves.rotation.z = Math.sin(t * 1.6) * 0.05;
      this.plantTail.rotation.x = Math.sin(t * 5) * 0.35;
      this.body.rotation.x = 0;
    } else {
      this.body.scale.setScalar(DOG_SCALE * pop);
      // Getting ready to poof: a wiggle that gets stronger.
      const d = dog.hidden ? 0 : dog.disguise;
      this.body.rotation.x = d > 0 ? Math.sin(t * 45) * 0.1 * d : 0;
    }
  }
}

/** A watcher: a tall plush toy (see plush.ts). It faces +x here, like everything else. */
class WatcherModel {
  readonly root: THREE.Group;
  private readonly legs: THREE.Group[];
  private readonly arms: THREE.Group[];
  readonly head: THREE.Group;
  private grab = 0;

  /** `seed`: picks the fur colour, so each watcher in each level keeps its own. */
  constructor(parent: THREE.Object3D, seed: number) {
    this.root = group(parent);
    const turn = group(this.root);
    turn.rotation.y = Math.PI / 2; // built facing +z; turn it to face +x
    // About as tall as the people were, and chunkier sideways so it reads well from the camera up above.
    turn.scale.set(WATCHER_SCALE * 1.5, WATCHER_SCALE * 0.8, WATCHER_SCALE * 1.5);
    const p = buildPlush(turn, furFor(seed), seed);
    this.legs = p.legs;
    this.arms = p.arms;
    this.head = p.head;
  }

  update(w: Watcher, catching: boolean, t: number, dt: number): void {
    this.root.position.set(w.x, 0, w.y);
    this.root.rotation.y = -w.face * DEG;
    const swing = w.walking ? Math.sin(w.step) * 0.5 : 0;
    this.legs[0].rotation.x = swing;
    this.legs[1].rotation.x = -swing;
    // Long floppy arms: swing while walking, dangle and sway while standing, reach out to grab the dog.
    this.grab = ease(this.grab, catching ? 1 : 0, 12, dt);
    const sway = w.walking ? 0 : Math.sin(t * 1.1 + w.id) * 0.06;
    this.arms[0].rotation.x = -swing * 0.7 + sway - this.grab * 1.4;
    this.arms[1].rotation.x = swing * 0.7 - sway - this.grab * 1.4;
    // Lean in a little while suspicious.
    this.head.rotation.x = w.suspicion * 0.25;
    this.head.rotation.z = w.walking ? 0 : Math.sin(t * 1.3 + w.id) * 0.04;
  }
}

/** The red view cone on the floor. */
class Cone {
  readonly mesh: THREE.Mesh;
  readonly edge: THREE.Line;
  private readonly fill: THREE.MeshBasicMaterial;
  private readonly fan: Float32Array;
  private readonly outline: Float32Array;

  constructor(parent: THREE.Object3D, w: Watcher, level: Level) {
    const n = w.cone(level).length; // centre + arc points
    this.fan = new Float32Array((n - 2) * 9);
    this.outline = new Float32Array((n + 1) * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.fan, 3));
    this.fill = new THREE.MeshBasicMaterial({ color: '#ff3b3b', transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false });
    this.mesh = new THREE.Mesh(geo, this.fill);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(this.outline, 3));
    this.edge = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#c41818', toneMapped: false }));
    this.edge.frustumCulled = false;
    parent.add(this.mesh, this.edge);
  }

  update(w: Watcher, level: Level, caught: boolean): void {
    const pts = w.cone(level);
    const y = 0.035;
    const [cx, cz] = pts[0];
    for (let i = 1; i < pts.length - 1; i++) {
      const o = (i - 1) * 9;
      this.fan.set([cx, y, cz, pts[i + 1][0], y, pts[i + 1][1], pts[i][0], y, pts[i][1]], o);
    }
    pts.forEach(([x, z], i) => this.outline.set([x, y + 0.005, z], i * 3));
    this.outline.set([cx, y + 0.005, cz], pts.length * 3);
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.edge.geometry.attributes.position.needsUpdate = true;

    // Redder and stronger while they're noticing the dog.
    const s = caught ? 1 : w.suspicion;
    this.fill.color.setRGB(1, 0.27 - 0.17 * s, 0.27 - 0.17 * s, THREE.SRGBColorSpace);
    this.fill.opacity = 0.4 + 0.25 * s;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.edge.geometry.dispose();
    this.fill.dispose();
    (this.edge.material as THREE.Material).dispose();
  }
}

/** A green exit door in the outer wall, which swings open as the dog gets close. */
class ExitDoor {
  readonly root: THREE.Group;
  private readonly leaves: THREE.Group[] = [];
  private readonly arrow: THREE.Mesh;
  private open = 0;
  readonly x: number;
  readonly z: number;

  private readonly lamp: THREE.MeshBasicMaterial | null = null;
  private unlockAge = 99;
  private wasLocked = false;

  /** `lock`: for a metal door, the tile that turns from F to E when its red switch is pressed. */
  constructor(parent: THREE.Object3D, x: number, z: number, width: number, turn: number, readonly lock: [number, number] | null = null) {
    this.x = x;
    this.z = z;
    this.root = group(parent, x, 0, z);
    this.root.rotation.y = turn;
    // Tall enough that the dog (even wearing the plant) walks through without its head poking the frame.
    const doorH = 1.75;
    const k = doorH / 1.15;
    const frame = mat('#8a5a34', 0.6);
    // A metal exit door is grey steel with a red lamp over it, until its red switch is pressed.
    const metal = !!lock;
    const green = metal ? mat('#b4c0cc', 0.4, 0.25) : mat('#2fbf5b', 0.5);
    const panel = metal ? mat('#8592a0', 0.4, 0.25) : mat('#5fd981', 0.5);
    if (metal) {
      this.lamp = new THREE.MeshBasicMaterial({ color: '#ff2a2a', toneMapped: false });
      const lampMesh = add(this.root, ball(0.12), this.lamp, 0, doorH + 0.3, 0.1);
      lampMesh.castShadow = false;
      add(this.root, box(0.36, 0.12, 0.3, 0.03), mat('#4a5566', 0.4, 0.5), 0, doorH + 0.2, 0.05);
      // Yellow-and-black hazard stripes along the top.
      for (let i = 0; i < 8; i++) add(this.root, block(width / 8, 0.06, 0.48), mat(i % 2 ? '#2a2a2a' : '#ffcf4a', 0.5), -width / 2 + (i + 0.5) * (width / 8), doorH + 0.02, 0);
    }
    for (const s of [-1, 1]) add(this.root, box(0.16, doorH + 0.12, 0.46, 0.04), frame, s * (width / 2 + 0.02), (doorH + 0.12) / 2, 0);
    add(this.root, box(width + 0.2, 0.16, 0.46, 0.04), frame, 0, doorH + 0.1, 0);
    // A green mat outside, so the way out looks inviting.
    add(this.root, box(width, 0.04, 0.9, 0.02), mat('#4fbf65', 0.9), 0, 0.02, -0.7);

    const leafW = width / 2 - 0.03;
    for (const s of [-1, 1]) {
      const hinge = group(this.root, s * (width / 2 - 0.02), 0, 0);
      const leaf = group(hinge, -s * (leafW / 2), 0, 0);
      add(leaf, box(leafW, doorH - 0.04, 0.1, 0.03), green, 0, doorH / 2, 0);
      for (const side of [-1, 1]) {
        add(leaf, box(leafW * 0.7, 0.36 * k, 0.04, 0.02), panel, 0, 0.74 * k, side * 0.06);
        add(leaf, box(leafW * 0.7, 0.34 * k, 0.04, 0.02), panel, 0, 0.32 * k, side * 0.06);
        add(leaf, ball(0.055), gold(), -s * (leafW / 2 - 0.12), 0.55 * k, side * 0.08);
      }
      this.leaves.push(hinge);
    }

    // A white arrow on the floor pointing at the door.
    const s = new THREE.Shape();
    s.moveTo(0, 0.42);
    s.lineTo(0.38, 0);
    s.lineTo(0.15, 0);
    s.lineTo(0.15, -0.36);
    s.lineTo(-0.15, -0.36);
    s.lineTo(-0.15, 0);
    s.lineTo(-0.38, 0);
    s.closePath();
    const arrowGeo = shape('arrow', () => new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }));
    this.arrow = add(this.root, arrowGeo, mat('#ffffff', 0.4), 0, 0.03, 1.2);
    this.arrow.rotation.x = -Math.PI / 2;
  }

  update(dog: Dog, won: boolean, t: number, dt: number, level: Level): void {
    const locked = !!this.lock && level.at(this.lock[0], this.lock[1]) === 'F';
    if (this.wasLocked && !locked) this.unlockAge = 0;
    this.wasLocked = locked;
    this.unlockAge += dt;
    if (this.lamp) {
      // Red while locked (blinking), green once unlocked.
      this.lamp.color.set(locked ? (Math.sin(t * 6) > 0 ? '#ff2a2a' : '#8a1010') : '#3dff6a');
    }
    const near = Math.hypot(dog.x - this.x, dog.y - this.z) < 2.4;
    // Unlocking: it swings open on its own for a moment, to show it's open now.
    const show = this.unlockAge < 1.5;
    this.open = ease(this.open, !locked && (near || won || show) ? 1 : 0, 6, dt);
    // Both leaves swing outwards.
    this.leaves[0].rotation.y = this.open * 1.7;
    this.leaves[1].rotation.y = -this.open * 1.7;
    this.arrow.position.z = 1.25 - Math.abs(Math.sin(t * 4)) * 0.25;
    this.arrow.visible = this.open < 0.5;
  }
}

class Cabinet {
  readonly root: THREE.Group;
  private readonly doors: THREE.Group[] = [];
  private open = 0;
  readonly front: number; // z of the cabinet's front

  constructor(parent: THREE.Object3D, readonly c: number, readonly r: number, back: number) {
    this.root = group(parent, c + 0.5, 0, r + 0.5 + back);
    this.front = r + 0.5 + back + 0.29;
    const wood = mat('#c98b52', 0.6);
    const light = mat('#dda46c', 0.6);
    add(this.root, box(0.9, 1.08, 0.56, 0.05), wood, 0, 0.6, 0);
    add(this.root, box(0.96, 0.08, 0.62, 0.03), light, 0, 1.16, 0);
    add(this.root, block(0.78, 0.94, 0.02), mat('#3a2618', 1), 0, 0.6, 0.27); // dark inside
    for (const sx of [-0.36, 0.36]) {
      for (const sz of [-0.2, 0.2]) add(this.root, cyl(0.04, 0.03, 0.08), mat('#9c6534'), sx, 0.04, sz);
    }
    for (const s of [-1, 1]) {
      const hinge = group(this.root, s * 0.42, 0, 0.29);
      const door = group(hinge, -s * 0.21, 0, 0);
      add(door, box(0.4, 0.96, 0.05, 0.03), light, 0, 0.6, 0);
      add(door, box(0.26, 0.3, 0.03, 0.02), wood, 0, 0.8, 0.025);
      add(door, box(0.26, 0.3, 0.03, 0.02), wood, 0, 0.4, 0.025);
      add(door, ball(0.04), gold(), -s * 0.15, 0.6, 0.04);
      this.doors.push(hinge);
    }
  }

  update(dog: Dog, dt: number): { open: number } {
    const inside = dog.hidden && Math.floor(dog.x) === this.c && Math.floor(dog.y) === this.r;
    const near = Math.hypot(dog.x - (this.c + 0.5), dog.y - (this.r + 0.5)) < 1.3;
    this.open = ease(this.open, inside ? 1 : near ? 0.35 : 0, 8, dt);
    // Doors swing out towards the front.
    this.doors[0].rotation.y = -this.open * 1.9;
    this.doors[1].rotation.y = this.open * 1.9;
    return { open: this.open };
  }
}

// --- Clutter, crates and lasers ----------------------------------------------------

/** A cardboard box with a strip of tape over the top. */
function cardboard(parent: THREE.Object3D, w: number, h: number, d: number, n: number): void {
  const shades = ['#c99a5e', '#d4a66a', '#bb8b52'];
  add(parent, box(w, h, d, 0.025), mat(shades[n % 3], 0.95));
  add(parent, block(w + 0.01, 0.012, 0.12), mat('#e8d6a8', 0.5), 0, h / 2, 0);
  add(parent, block(0.012, h * 0.5, 0.12), mat('#e8d6a8', 0.5), w / 2, h / 4, 0);
}

const TOY_COLOURS = ['#e8557a', '#4f86ec', '#ffd166', '#2fae86', '#8d63d6', '#ff8a3d'];

/** One loose toy or travel box. */
class PropModel {
  readonly root: THREE.Group;
  private readonly inner: THREE.Group;
  private readonly roll = new THREE.Quaternion();

  constructor(parent: THREE.Object3D, readonly prop: Prop) {
    this.root = group(parent);
    this.inner = group(this.root);
    const g = this.inner;
    const n = prop.variant;
    const col = (k: number) => mat(TOY_COLOURS[(n + k) % TOY_COLOURS.length], 0.5);
    switch (prop.kind) {
      case 'ball': {
        // A beach ball: coloured bands round a white ball.
        add(g, ball(0.15), mat('#ffffff', 0.4));
        for (let i = 0; i < 3; i++) {
          const band = add(g, shape('ballBand', () => new THREE.SphereGeometry(0.152, 20, 12, 0, Math.PI / 3)), col(i * 2));
          band.rotation.y = (i * Math.PI * 2) / 3;
        }
        break;
      }
      case 'blocks': {
        add(g, box(0.24, 0.24, 0.24, 0.03), col(0), 0, 0.12, 0);
        const top = add(g, box(0.18, 0.18, 0.18, 0.03), col(1), 0.02, 0.33, 0);
        top.rotation.y = 0.5;
        break;
      }
      case 'duck': {
        const yellow = mat('#ffd23f', 0.4);
        add(g, ball(0.13), yellow, 0, 0.11, 0).scale.set(1.3, 0.85, 1);
        add(g, ball(0.085), yellow, 0.09, 0.25, 0);
        add(g, ball(0.045), mat('#ff8a3d', 0.4), 0.17, 0.24, 0).scale.set(1.4, 0.6, 1.1);
        for (const s of [-1, 1]) add(g, ball(0.016), mat('#1b1412', 0.3), 0.15, 0.28, s * 0.045);
        add(g, ball(0.05), yellow, -0.15, 0.17, 0).scale.set(1, 1.3, 0.8); // tail
        break;
      }
      case 'car': {
        add(g, box(0.34, 0.1, 0.2, 0.04), col(0), 0, 0.1, 0);
        add(g, box(0.18, 0.09, 0.17, 0.04), mat('#bfe6ff', 0.2), -0.02, 0.19, 0);
        for (const [x, z] of [[0.11, 0.1], [0.11, -0.1], [-0.11, 0.1], [-0.11, -0.1]]) {
          const wheel = add(g, cyl(0.05, 0.05, 0.04), mat('#2a2a2a', 0.7), x, 0.05, z);
          wheel.rotation.x = Math.PI / 2;
        }
        break;
      }
      case 'box': {
        const b = group(g, 0, 0.18, 0);
        cardboard(b, 0.38, 0.36, 0.36, n);
        break;
      }
      case 'case': {
        // A little suitcase on its side, with a handle and stickers.
        add(g, box(0.48, 0.3, 0.26, 0.06), col(0), 0, 0.15, 0);
        add(g, block(0.49, 0.03, 0.27), mat('#3b2414', 0.6), 0, 0.15, 0);
        const handle = add(g, shape('handle', () => new THREE.TorusGeometry(0.06, 0.015, 8, 16, Math.PI)), mat('#3b2414', 0.6), 0, 0.3, 0);
        handle.rotation.y = 0;
        add(g, cyl(0.04, 0.04, 0.01), col(3), 0.1, 0.2, 0.13).rotation.x = Math.PI / 2;
        break;
      }
    }
    // Toys are modelled small; show them a bit bigger so little players can spot them.
    if (prop.kind !== 'box' && prop.kind !== 'case') g.scale.setScalar(1.33);
  }

  update(p: Prop, dt: number): void {
    this.root.position.set(p.x, p.z, p.y);
    if (p.kind === 'ball') {
      // Roll along the floor the way it's going.
      const v = Math.hypot(p.vx, p.vy);
      if (v > 0.01) {
        const axis = new THREE.Vector3(p.vy, 0, -p.vx).normalize();
        this.roll.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, -(v * dt) / p.r));
      }
      this.inner.position.y = p.r;
      this.inner.quaternion.copy(this.roll);
    } else {
      this.root.rotation.y = -p.angle;
      // Tumble a little while flying through the air.
      this.inner.rotation.z = p.z > 0 ? Math.sin(p.z * 6) * 0.4 : 0;
    }
  }
}

/** A heavy steel crate: push it to block a laser. */
class CrateModel {
  readonly root: THREE.Group;

  constructor(parent: THREE.Object3D) {
    this.root = group(parent);
    const steel = mat('#8fa3b8', 0.35, 0.6);
    const dark = mat('#5d6f82', 0.4, 0.6);
    add(this.root, box(0.86, 0.66, 0.86, 0.06), steel, 0, 0.33, 0);
    // Bands round it and a yellow-and-black stripe, so it looks heavy and special.
    add(this.root, box(0.9, 0.1, 0.9, 0.03), dark, 0, 0.1, 0);
    add(this.root, box(0.9, 0.1, 0.9, 0.03), dark, 0, 0.56, 0);
    for (let i = 0; i < 4; i++) {
      const stripe = add(this.root, block(0.12, 0.02, 0.6), mat(i % 2 ? '#2a2a2a' : '#ffcf4a', 0.6), -0.21 + i * 0.14, 0.665, 0);
      stripe.rotation.y = 0.6;
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) add(this.root, ball(0.035), mat('#d5dde6', 0.3, 0.8), sx * 0.36, 0.33, sz * 0.44);
    }
  }

  update(k: Crate): void {
    this.root.position.set(k.x, 0, k.y);
    // A little wobble while sliding.
    this.root.rotation.z = k.sliding ? Math.sin(performance.now() / 30) * 0.02 : 0;
  }
}

const BEAM_H = 0.34; // height of the laser beams: right where a dog's nose is

/** Laser materials, shared so one update makes every beam and lens breathe together. */
const LASER = {
  core: new THREE.MeshBasicMaterial({ color: '#ff2020', toneMapped: false }),
  halo: new THREE.MeshBasicMaterial({ color: '#ff3a3a', transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }),
  outer: new THREE.MeshBasicMaterial({ color: '#ff1010', transparent: true, opacity: 0.12, depthWrite: false, toneMapped: false }),
  floor: new THREE.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }),
  lens: new THREE.MeshBasicMaterial({ color: '#ff2a2a', toneMapped: false }),
  pulse: new THREE.MeshBasicMaterial({ color: '#fff0e0', toneMapped: false }),
};
const RED = new THREE.Color('#ff1a1a');
const HOT = new THREE.Color('#ffb09a');
const WHITE = new THREE.Color('#ffffff');

/** A laser emitter in a wall, pointing along dir, with a glowing lens. */
function emitter(parent: THREE.Object3D, c: number, r: number, dir: [number, number]): THREE.Mesh {
  const g = group(parent, c + 0.5 + dir[0] * WALL_HALF, 0, r + 0.5 + dir[1] * WALL_HALF);
  g.rotation.y = -Math.atan2(dir[1], dir[0]);
  add(g, box(0.16, 0.42, 0.44, 0.04), mat('#4a5566', 0.4, 0.5), 0.02, BEAM_H, 0);
  // Yellow-and-black warning stripes on top.
  for (let i = 0; i < 4; i++) add(g, block(0.06, 0.1, 0.1), mat(i % 2 ? '#2a2a2a' : '#ffcf4a', 0.5), 0.08, BEAM_H + 0.16, -0.15 + i * 0.1);
  const lens = add(g, ball(0.08), LASER.lens, 0.1, BEAM_H, 0);
  lens.castShadow = false;
  const glow = new THREE.Mesh(ball(0.16), LASER.halo);
  glow.renderOrder = 2;
  lens.add(glow);
  return lens;
}

type BeamParts = { beam: THREE.Mesh; glow: THREE.Mesh; outer: THREE.Mesh; spark: THREE.Mesh; floor: THREE.Mesh; pulses: THREE.Mesh[] };

/**
 * The laser beams, rebuilt from the level every frame (crates move them). They breathe:
 * swelling brighter and thicker, then dimming, with bright pulses of energy running
 * along them, so it's plain they're dangerous.
 */
class Beams {
  readonly root: THREE.Group;
  private readonly pool: BeamParts[] = [];
  private readonly lenses: THREE.Mesh[] = [];

  constructor(parent: THREE.Object3D) {
    this.root = group(parent);
  }

  /** The emitters' lenses for this level, to pulse with the beams. */
  setLenses(lenses: THREE.Mesh[]): void {
    this.lenses.length = 0;
    this.lenses.push(...lenses);
  }

  update(level: Level, zapped: boolean, t: number): void {
    const beams = level.beams();
    while (this.pool.length < beams.length) {
      const beam = new THREE.Mesh(cyl(0.025, 0.025, 1), LASER.core);
      const glow = new THREE.Mesh(cyl(0.065, 0.065, 1), LASER.halo);
      const outer = new THREE.Mesh(cyl(0.14, 0.14, 1), LASER.outer);
      const spark = new THREE.Mesh(ball(0.09), LASER.halo);
      const floor = new THREE.Mesh(block(1, 0.005, 0.12), LASER.floor);
      const pulses = Array.from({ length: 3 }, () => new THREE.Mesh(ball(0.045), LASER.pulse));
      for (const m of [glow, outer, spark, floor]) m.renderOrder = 2;
      this.root.add(beam, glow, outer, spark, floor, ...pulses);
      this.pool.push({ beam, glow, outer, spark, floor, pulses });
    }

    // Breathing: about one slow breath a second, with a quick flicker on top.
    const breath = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 1.1);
    const flicker = 1 + Math.sin(t * 53) * 0.06;
    const flash = zapped && Math.sin(t * 40) > 0;

    this.pool.forEach((p, i) => {
      const b = beams[i];
      p.beam.visible = p.glow.visible = p.outer.visible = p.spark.visible = p.floor.visible = !!b;
      for (const m of p.pulses) m.visible = !!b;
      if (!b) return;
      const len = Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
      const ux = (b.x1 - b.x0) / (len || 1);
      const uz = (b.y1 - b.y0) / (len || 1);
      const mx = (b.x0 + b.x1) / 2;
      const mz = (b.y0 + b.y1) / 2;
      const yaw = -Math.atan2(uz, ux);
      const widths: [THREE.Mesh, number][] = [
        [p.beam, (0.8 + 0.9 * breath) * flicker],
        [p.glow, 1 + 1.6 * breath],
        [p.outer, 0.8 + 1.4 * breath],
      ];
      for (const [m, w] of widths) {
        m.position.set(mx, BEAM_H, mz);
        m.rotation.set(0, yaw, Math.PI / 2);
        m.scale.set(w, len, w);
      }
      // A glowing strip on the floor under each beam, so it's easy to see from above.
      p.floor.position.set(mx, 0.03, mz);
      p.floor.rotation.set(0, yaw, 0);
      p.floor.scale.set(len, 1, 1 + 2.5 * breath);
      p.spark.position.set(b.x1, BEAM_H, b.y1);
      p.spark.scale.setScalar((1 + breath * 0.9) * (1 + Math.sin(t * 31 + i) * 0.25));
      // Bright pulses of energy racing from the emitter to the end.
      p.pulses.forEach((m, k) => {
        const d = ((t * 3.2 + (k * len) / 3 + i * 0.7) % len + len) % len;
        m.position.set(b.x0 + ux * d, BEAM_H, b.y0 + uz * d);
        m.scale.setScalar(0.8 + breath * 0.7);
      });
    });

    LASER.core.color.copy(flash ? WHITE : RED).lerp(HOT, flash ? 0 : breath * 0.55);
    LASER.halo.opacity = (0.15 + 0.35 * breath) * (zapped ? 1.8 : 1);
    LASER.outer.opacity = 0.05 + 0.13 * breath;
    LASER.floor.opacity = 0.18 + 0.32 * breath;
    LASER.lens.color.copy(RED).lerp(HOT, breath);
    for (const l of this.lenses) l.scale.setScalar(0.9 + breath * 0.5);
  }
}

// --- Locked doors and their switches -------------------------------------------------

const DOOR_YELLOW = '#ffc92e'; // wooden doors and their switch share this colour

/** A locked wooden double door in an inside wall. It slides open into the walls when its yellow switch is pressed. */
class InnerDoor {
  private readonly leaves: THREE.Group[] = [];
  private open = 0;
  private readonly n: number;

  constructor(parent: THREE.Object3D, readonly c: number, readonly r: number, n: number, across: boolean) {
    this.n = n;
    const root = group(parent, across ? c + n / 2 : c + 0.5, 0, across ? r + 0.5 : r + n / 2);
    if (!across) root.rotation.y = Math.PI / 2;
    const h = WALL_H + 0.1;
    const wood = mat('#b0703a', 0.65);
    const light = mat('#cf8c52', 0.65);
    const yellow = mat(DOOR_YELLOW, 0.4);
    for (const s of [-1, 1]) {
      const leaf = group(root);
      const w = n / 2;
      const inner = group(leaf, (s * w) / 2, 0, 0);
      add(inner, box(w - 0.02, h, 0.12, 0.03), wood, 0, h / 2, 0);
      for (const side of [-1, 1]) {
        add(inner, box(w * 0.75, h * 0.3, 0.03, 0.02), light, 0, h * 0.7, side * 0.065);
        add(inner, box(w * 0.75, h * 0.3, 0.03, 0.02), light, 0, h * 0.3, side * 0.065);
        // A yellow band, the colour of the switch that opens it.
        add(inner, block(w - 0.04, 0.08, 0.02), yellow, 0, h * 0.5, side * 0.07);
      }
      this.leaves.push(leaf);
    }
  }

  update(level: Level, dt: number): void {
    const target = level.at(this.c, this.r) === 'D' ? 0 : 1;
    this.open = ease(this.open, target, 4, dt);
    // Slide apart into the walls.
    this.leaves[0].position.x = -this.open * (this.n / 2 + 0.05);
    this.leaves[1].position.x = this.open * (this.n / 2 + 0.05);
    for (const l of this.leaves) l.visible = this.open < 0.98;
  }
}

/**
 * A switch on the floor. Yellow floor button (K): opens the wooden doors.
 * Red button on a striped steel post (L): opens the metal exit door.
 * Until it's pressed it calls out: a glowing button that breathes, and ripples rolling
 * out across the floor. Pressed: a green burst.
 */
class Switch {
  private readonly button: THREE.Mesh;
  private readonly buttonMat: THREE.MeshStandardMaterial;
  private readonly glow: THREE.Mesh;
  private readonly glowMat: THREE.MeshBasicMaterial;
  private readonly ripples: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private readonly burst: THREE.Mesh;
  private readonly burstMat: THREE.MeshBasicMaterial;
  private down = 0;
  private burstAge = 99;
  private wasPressed = false;
  private readonly colour: string;
  private readonly top: number; // the button's resting height

  constructor(parent: THREE.Object3D, c: number, r: number, readonly metal: boolean) {
    const g = group(parent, c + 0.5, 0, r + 0.5);
    this.colour = metal ? '#ff2a2a' : DOOR_YELLOW;
    const flat = (m: THREE.Mesh) => {
      m.rotation.x = -Math.PI / 2;
      m.castShadow = m.receiveShadow = false;
      m.renderOrder = 2;
      return m;
    };
    // A soft glowing disc on the floor under it.
    this.glowMat = new THREE.MeshBasicMaterial({ color: this.colour, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false });
    this.glow = flat(add(g, shape('switchGlow', () => new THREE.CircleGeometry(0.62, 40)), this.glowMat, 0, 0.02, 0));
    // Ripples rolling outwards.
    for (let i = 0; i < 3; i++) {
      const m = new THREE.MeshBasicMaterial({ color: this.colour, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false });
      this.ripples.push({ mesh: flat(add(g, shape('switchRipple', () => new THREE.RingGeometry(0.42, 0.52, 48)), m, 0, 0.03 + i * 0.002, 0)), mat: m });
    }
    this.burstMat = new THREE.MeshBasicMaterial({ color: '#5dff7a', transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    this.burst = flat(add(g, shape('switchRipple', () => new THREE.RingGeometry(0.42, 0.52, 48)), this.burstMat, 0, 0.04, 0));

    if (metal) {
      // A steel post with hazard stripes and a big red mushroom button on top.
      add(g, box(0.52, 0.08, 0.52, 0.03), mat('#4a5566', 0.4, 0.5), 0, 0.04, 0);
      add(g, box(0.36, 0.5, 0.36, 0.04), mat('#9aa7b5', 0.4, 0.3), 0, 0.33, 0);
      for (let i = 0; i < 4; i++) add(g, block(0.37, 0.05, 0.37), mat(i % 2 ? '#2a2a2a' : '#ffcf4a', 0.5), 0, 0.14 + i * 0.09, 0);
      this.top = 0.58;
      this.buttonMat = new THREE.MeshStandardMaterial({ color: '#e82020', roughness: 0.3, emissive: '#ff0000', emissiveIntensity: 0.5 });
      this.button = add(g, shape('redDome', () => new THREE.SphereGeometry(0.22, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)), this.buttonMat, 0, this.top, 0);
    } else {
      // A wooden plate with a big round yellow button: step on it.
      add(g, cyl(0.42, 0.46, 0.07), mat('#8a5a34', 0.7), 0, 0.035, 0);
      this.top = 0.12;
      this.buttonMat = new THREE.MeshStandardMaterial({ color: DOOR_YELLOW, roughness: 0.35, emissive: '#ffb000', emissiveIntensity: 0.5 });
      this.button = add(g, cyl(0.31, 0.33, 0.12), this.buttonMat, 0, this.top, 0);
    }
  }

  update(level: Level, t: number, dt: number): void {
    const pressed = this.metal ? level.exitOpen : level.innerOpen;
    if (pressed && !this.wasPressed) this.burstAge = 0;
    this.wasPressed = pressed;
    this.down = ease(this.down, pressed ? 1 : 0, 14, dt);
    this.button.position.y = this.top - this.down * 0.07;

    // Breathing: the button glows brighter and dimmer.
    const breath = 0.5 + 0.5 * Math.sin(t * 5);
    this.buttonMat.color.set(pressed ? '#3dcc5a' : this.colour);
    this.buttonMat.emissive.set(pressed ? '#1a8030' : this.colour);
    this.buttonMat.emissiveIntensity = pressed ? 0.3 : 0.25 + breath * 0.75;

    this.glow.visible = !pressed;
    this.glowMat.opacity = 0.2 + breath * 0.35;
    this.glow.scale.setScalar(0.9 + breath * 0.2);
    this.ripples.forEach((rp, i) => {
      const k = (t * 0.7 + i / this.ripples.length) % 1;
      rp.mesh.visible = !pressed;
      rp.mesh.scale.setScalar(0.8 + k * 1.58);
      rp.mat.opacity = (1 - k) * 0.85;
    });

    // Pressed: one big green ring bursting out.
    this.burstAge += dt;
    const k = Math.min(1, this.burstAge / 0.7);
    this.burst.visible = k < 1;
    this.burst.scale.setScalar(1 + k * 5);
    this.burstMat.opacity = (1 - k) * 0.9;
  }
}

// --- Outer space, all round the island ------------------------------------------------
const SPACE = '#0b0e26';

class Space {
  readonly root: THREE.Group;
  private readonly twinkle: THREE.PointsMaterial;
  private readonly planets: THREE.Object3D[] = [];

  constructor(parent: THREE.Object3D) {
    this.root = group(parent);
    // Stars on a big ball round the island: lots of dim ones and some bright twinkling ones.
    let seed = 12345;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const stars = (n: number, size: number, color: string) => {
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const u = rand() * 2 - 1;
        const a = rand() * Math.PI * 2;
        const k = Math.sqrt(1 - u * u);
        pos.set([Math.cos(a) * k * 150, u * 150, Math.sin(a) * k * 150], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const m = new THREE.PointsMaterial({ color, size, sizeAttenuation: false, transparent: true, depthWrite: false, toneMapped: false });
      const p = new THREE.Points(g, m);
      p.frustumCulled = false;
      this.root.add(p);
      return m;
    };
    stars(2500, 1.6, '#c9d2ff');
    stars(400, 2.6, '#fff6d8');
    this.twinkle = stars(150, 3.4, '#ffffff');
    // A soft purple and blue haze in two places, like faraway nebulas.
    for (const [x, y, z, col, r] of [
      [-70, -60, 40, '#7a4ad8', 40],
      [80, -70, -30, '#2f7ad8', 46],
    ] as [number, number, number, string, number][]) {
      const glow = add(this.root, ball(1), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.12, depthWrite: false, toneMapped: false }), x, y, z);
      glow.scale.setScalar(r);
      glow.castShadow = glow.receiveShadow = false;
    }
    // Planets below the island: a big one with a ring, a little red one and a cratered moon.
    const ringed = group(this.root, -45, -30, 15);
    add(ringed, ball(9), mat('#e8a65c', 0.8));
    add(ringed, ball(9.05), new THREE.MeshStandardMaterial({ color: '#c97a3a', roughness: 0.8, transparent: true, opacity: 0.35 })).scale.set(1, 0.3, 1);
    const ring = add(ringed, shape('planetRing', () => new THREE.RingGeometry(12, 17, 64)), new THREE.MeshStandardMaterial({ color: '#f2d6a2', roughness: 0.7, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }));
    ring.rotation.x = -Math.PI / 2 + 0.35;
    ringed.rotation.z = 0.3;
    const red = group(this.root, 50, -24, -18);
    add(red, ball(4), mat('#d8574a', 0.85));
    add(red, ball(1.2), mat('#ffffff', 0.9), 2.2, 2.4, 2).scale.set(1, 0.4, 1); // an ice cap
    const moon = group(this.root, 32, -40, 40);
    add(moon, ball(5), mat('#c8cbd6', 0.95));
    for (const [cx, cy, cz, cr] of [
      [3, 2.5, 2.6, 1],
      [-1.5, 3.8, 2.9, 0.7],
      [1, -1, 4.8, 0.9],
    ]) {
      add(moon, ball(cr), mat('#a3a7b5', 0.95), cx, cy, cz).scale.set(1, 1, 0.4);
    }
    this.planets.push(ringed, red, moon);
    this.root.traverse((o) => {
      o.castShadow = false;
      o.receiveShadow = false;
    });
  }

  /** Keep the island in the middle of it all. */
  centre(x: number, z: number): void {
    this.root.position.set(x, 0, z);
  }

  update(t: number): void {
    this.twinkle.opacity = 0.55 + Math.sin(t * 2.3) * 0.3;
    this.planets.forEach((p, i) => (p.rotation.y = t * (0.03 + i * 0.02)));
  }
}

// --- The scene --------------------------------------------------------------------
export class Scene3D {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
  private readonly sun: THREE.DirectionalLight;
  private readonly grassMat: THREE.MeshStandardMaterial;
  /** The garden is a floating island, out in space. */
  private island = new THREE.Group();
  private readonly space: Space;
  private readonly scenery: Scenery;
  private world = new THREE.Group();
  private def: LevelDef | null = null;
  private level: Level | null = null;
  private dog: DogModel;
  private peek: ReturnType<typeof beagleHead>;
  private watchers: WatcherModel[] = [];
  /** Close-ups: whoever caught the dog (for "Busted!") and the dog itself (for "Good dog!"). */
  private portraits: { caught: HTMLCanvasElement | null; won: HTMLCanvasElement | null } = { caught: null, won: null };
  private readonly portraitCam = new THREE.PerspectiveCamera(34, 1, 0.05, 20);

  /** Where to draw the catcher's face when the dog is caught, and the dog's face when it wins. */
  setPortraits(caught: HTMLCanvasElement, won: HTMLCanvasElement): void {
    this.portraits = { caught, won };
  }
  private cones: Cone[] = [];
  private doors: ExitDoor[] = [];
  private cabinets: Cabinet[] = [];
  private pickups: { c: number; r: number; obj: THREE.Group; glow: THREE.Mesh; beacon: THREE.Mesh; sparkles: THREE.Mesh[] }[] = [];
  private sways: THREE.Group[] = [];
  private innerDoors: InnerDoor[] = [];
  private switches: Switch[] = [];
  private stacks: { c: number; r: number; obj: THREE.Group; up: boolean; poof: Poof }[] = [];
  private crates: CrateModel[] = [];
  private props: PropModel[] = [];
  private readonly beams = new Beams(this.scene);
  private fitKey = '';
  private size = { w: 0, h: 0, dpr: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    const r = this.renderer;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;

    this.scene.background = new THREE.Color(SPACE);
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#b98d5a', 1.5));
    this.sun = new THREE.DirectionalLight('#fff1dc', 2.3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 4;
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun, this.sun.target);

    this.grassMat = new THREE.MeshStandardMaterial({ color: '#8fcf6b', roughness: 1 });
    this.space = new Space(this.scene);

    this.scenery = new Scenery(this.scene);
    this.scene.add(this.world);
    this.dog = new DogModel(this.scene);
    this.peek = beagleHead(this.scene);
    this.peek.head.scale.setScalar(DOG_SCALE * 1.15);
    this.peek.head.rotation.y = -Math.PI / 2; // looking out at the camera
  }

  /** Draw a frame. */
  render(game: Game, frame: Frame, dt: number): void {
    this.resize(frame);
    const playing = game.state !== 'menu';
    this.world.visible = playing;
    this.dog.root.visible = playing;
    this.beams.root.visible = playing;
    this.scenery.root.visible = playing;
    this.peek.head.visible = false;
    if (playing) {
      if (game.level.def !== this.def) {
        this.build(game.level, houseStyle(game.levelIndex));
        const theme = themeFor(game.levelIndex);
        this.applyTheme(theme);
        this.buildIsland(game.level.cols, game.level.rows);
        this.scenery.build(game.level, game.levelIndex, theme);
      }
      if (game.level !== this.level) this.reset(game);
      this.fit(game.level, frame);
      this.animate(game, dt);
      if (game.state === 'caught' && game.catcher) {
        const model = this.watchers[game.watchers.indexOf(game.catcher)];
        if (model) this.drawPortrait(this.portraits.caught, model.head, game.catcher.face * DEG, 2.1, 0.2, 0.02);
      } else if (game.state === 'won') {
        this.drawPortrait(this.portraits.won, this.dog.head, this.dog.heading, 1.85, 0.15, 0.02);
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Film a face from just in front of it (`dist` away, facing `angle`), into a corner of the
   * canvas, and copy that into the portrait frame `out`. The full scene is drawn over the corner
   * straight after.
   */
  private drawPortrait(out: HTMLCanvasElement | null, target: THREE.Object3D, angle: number, dist: number, lift: number, aim: number): void {
    if (!out || out.clientWidth === 0) return;
    const size = Math.round(out.clientWidth);
    const dpr = this.renderer.getPixelRatio();
    if (out.width !== Math.round(size * dpr)) {
      out.width = Math.round(size * dpr);
      out.height = Math.round(size * dpr);
    }
    const head = target.getWorldPosition(new THREE.Vector3());
    const fx = Math.cos(angle);
    const fz = Math.sin(angle);
    this.portraitCam.position.set(head.x + fx * dist, head.y + lift, head.z + fz * dist);
    this.portraitCam.lookAt(head.x, head.y + aim, head.z);
    this.portraitCam.updateProjectionMatrix();
    const r = this.renderer;
    r.setScissorTest(true);
    r.setViewport(0, 0, size, size);
    r.setScissor(0, 0, size, size);
    r.render(this.scene, this.portraitCam);
    r.setScissorTest(false);
    const full = r.getSize(new THREE.Vector2());
    r.setViewport(0, 0, full.x, full.y);
    const ctx = out.getContext('2d');
    if (ctx) {
      const px = Math.round(size * dpr);
      ctx.drawImage(r.domElement, 0, r.domElement.height - px, px, px, 0, 0, out.width, out.height);
    }
  }

  /** The lawn's colour for the time of day. (The lights never change: the house has a roof.) */
  private applyTheme(theme: Theme): void {
    const grass = grassColour(theme);
    this.grassMat.color.copy(grass);
  }

  /**
   * The island the house and garden stand on: a grassy top with a rounded outline, soil round
   * the edge, and rock underneath that tapers away into space.
   */
  private buildIsland(cols: number, rows: number): void {
    this.island.removeFromParent();
    this.island.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.island = group(this.scene);
    // Big enough for the garden, the street and the trees round it.
    const x0 = -20;
    const x1 = cols + 20;
    const z0 = -10.5;
    const z1 = rows + 9.5;
    const layers: [number, number, THREE.Material | THREE.Material[]][] = [
      // [how far in from the edge, thickness, material]
      [0, 0.7, [this.grassMat, mat('#8a5a34', 1)]],
      [0.4, 1.4, mat('#6e4a2e', 1)],
      [2.2, 1.6, mat('#5d5650', 0.95)],
      [5, 2, mat('#4a4550', 0.95)],
      [9, 2.6, mat('#3b3742', 0.95)],
    ];
    let top = -0.02;
    for (const [inset, h, m] of layers) {
      const ax = x0 + inset;
      const bx = x1 - inset;
      const az = z0 + inset;
      const bz = z1 - inset;
      if (bx - ax < 2 || bz - az < 2) break;
      const r = Math.min(4, (bx - ax) / 3, (bz - az) / 3);
      // The outline in x and -z, so it faces up once turned flat.
      const s = new THREE.Shape();
      s.moveTo(ax + r, -bz);
      s.lineTo(bx - r, -bz);
      s.quadraticCurveTo(bx, -bz, bx, -bz + r);
      s.lineTo(bx, -az - r);
      s.quadraticCurveTo(bx, -az, bx - r, -az);
      s.lineTo(ax + r, -az);
      s.quadraticCurveTo(ax, -az, ax, -az - r);
      s.lineTo(ax, -bz + r);
      s.quadraticCurveTo(ax, -bz, ax + r, -bz);
      const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 6 });
      g.rotateX(-Math.PI / 2);
      g.translate(0, top - h, 0);
      const mesh = add(this.island, g, m);
      mesh.castShadow = false;
      top -= h;
    }
    this.space.centre(cols / 2, rows / 2);
  }

  /** Screen position of a point `h` tiles above the floor at game position (x, y). */
  project(x: number, h: number, y: number): ScreenPoint {
    const p = new THREE.Vector3(x, h, y).project(this.camera);
    const q = new THREE.Vector3(x + 1, h, y).project(this.camera);
    const w = this.size.w;
    const hgt = this.size.h;
    return { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * hgt, tile: (Math.abs(q.x - p.x) / 2) * w };
  }

  private resize(f: Frame): void {
    if (f.width === this.size.w && f.height === this.size.h && f.dpr === this.size.dpr) return;
    this.size = { w: f.width, h: f.height, dpr: f.dpr };
    this.renderer.setPixelRatio(f.dpr);
    this.renderer.setSize(f.width, f.height, false);
    this.fitKey = '';
  }

  /** Point the camera so the whole level fits the free part of the screen. */
  private fit(level: Level, f: Frame): void {
    const key = `${level.def.name}/${level.cols}x${level.rows}/${f.width}/${f.height}/${f.top}/${f.bottom}/${f.side}`;
    if (key === this.fitKey) return;
    this.fitKey = key;

    const cam = this.camera;
    cam.aspect = f.width / f.height;
    cam.clearViewOffset();
    cam.updateProjectionMatrix();
    const target = new THREE.Vector3(level.cols / 2, 0, level.rows / 2);
    const dir = new THREE.Vector3(0, Math.sin(PITCH), Math.cos(PITCH));
    // The outer walls may run a little off the edges: more room for the rooms.
    const m = 0.35;
    const corners: THREE.Vector3[] = [];
    for (const x of [m, level.cols - m]) {
      for (const z of [m, level.rows - m]) {
        for (const y of [0, WALL_H]) corners.push(new THREE.Vector3(x, y, z));
      }
    }
    const availW = Math.max(100, f.width - f.side * 2);
    const availH = Math.max(100, f.height - f.top - f.bottom);
    let dist = 20;
    let bounds = { x0: 0, y0: 0, x1: 0, y1: 0 };
    for (let i = 0; i < 8; i++) {
      cam.position.copy(target).addScaledVector(dir, dist);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      bounds = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      for (const c of corners) {
        const p = c.clone().project(cam);
        const sx = ((p.x + 1) / 2) * f.width;
        const sy = ((1 - p.y) / 2) * f.height;
        bounds.x0 = Math.min(bounds.x0, sx);
        bounds.x1 = Math.max(bounds.x1, sx);
        bounds.y0 = Math.min(bounds.y0, sy);
        bounds.y1 = Math.max(bounds.y1, sy);
      }
      dist *= Math.max((bounds.x1 - bounds.x0) / availW, (bounds.y1 - bounds.y0) / availH);
    }
    // Shift the picture so the board sits in the middle of the free area.
    const bx = (bounds.x0 + bounds.x1) / 2;
    const by = (bounds.y0 + bounds.y1) / 2;
    const ax = f.width / 2;
    const ay = f.top + availH / 2;
    cam.setViewOffset(f.width, f.height, bx - ax, by - ay, f.width, f.height);
    cam.updateProjectionMatrix();

    // Sun shadows cover the level.
    const span = Math.max(level.cols, level.rows) * 0.8;
    this.sun.position.set(target.x - 5, 12, target.z + 4);
    this.sun.target.position.copy(target);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -span;
    sc.right = sc.top = span;
    sc.near = 1;
    sc.far = 40;
    sc.updateProjectionMatrix();
  }

  /** Build the level's walls, floor, doors and furniture. */
  private build(level: Level, style: HouseStyle): void {
    this.clear();
    this.def = level.def;
    const w = this.world;
    const { cols, rows } = level;

    // Wooden floor inside the outer walls.
    const floorGeo = shape(`floor${cols}x${rows}`, () => {
      const g = new THREE.PlaneGeometry(cols - 1, rows - 1);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * (cols - 1)) / 4, (uv.getY(i) * (rows - 1)) / 4);
      return g;
    });
    const floor = add(w, floorGeo, floorMat(style.floor), cols / 2, 0, rows / 2);
    floor.rotation.x = -Math.PI / 2;
    floor.castShadow = false;

    // Walls: thin strips, the same shape the game uses for bumping and sight.
    const wallSide = mat(style.wall, 0.9);
    const wallTop = mat(style.wallTop, 0.9);
    const wallMats = [wallSide, wallSide, wallTop, wallSide, wallSide, wallSide];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!isWall(level.at(c, r))) continue;
        for (const [x0, y0, x1, y1] of level.wallRects(c, r)) {
          const bw = +(x1 - x0).toFixed(3);
          const bd = +(y1 - y0).toFixed(3);
          add(w, block(bw, WALL_H, bd), wallMats, x0 + bw / 2, WALL_H / 2, y0 + bd / 2);
        }
      }
    }

    // Exit doors: each run of E tiles in the outer wall is one double door.
    const done = new Set<string>();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const exit = (t: string) => t === 'E' || t === 'F';
        if (!exit(level.at(c, r)) || done.has(`${c},${r}`)) continue;
        const lock: [number, number] | null = level.at(c, r) === 'F' ? [c, r] : null;
        const across = exit(level.at(c + 1, r)) || r === 0 || r === rows - 1;
        let n = 0;
        while (exit(level.at(c + (across ? n : 0), r + (across ? 0 : n)))) {
          done.add(`${c + (across ? n : 0)},${r + (across ? 0 : n)}`);
          n++;
        }
        const width = n + 1 - 0.4; // reaches the neighbouring thin walls
        if (across) {
          const x = c + n / 2;
          const outsideUp = r === 0 || level.at(c, r - 1) === ' ';
          this.doors.push(new ExitDoor(w, x, r + 0.5, width, outsideUp ? 0 : Math.PI, lock));
        } else {
          const z = r + n / 2;
          const outsideLeft = c === 0 || level.at(c - 1, r) === ' ';
          this.doors.push(new ExitDoor(w, c + 0.5, z, width, outsideLeft ? Math.PI / 2 : -Math.PI / 2, lock));
        }
      }
    }

    // Locked wooden doors: each run of D tiles is one sliding double door.
    const doneD = new Set<string>();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (level.at(c, r) !== 'D' || doneD.has(`${c},${r}`)) continue;
        const across = level.at(c + 1, r) === 'D' || isWall(level.at(c - 1, r)) || isWall(level.at(c + 1, r));
        let n = 0;
        while (level.at(c + (across ? n : 0), r + (across ? 0 : n)) === 'D') {
          doneD.add(`${c + (across ? n : 0)},${r + (across ? 0 : n)}`);
          n++;
        }
        this.innerDoors.push(new InnerDoor(w, c, r, n, across));
      }
    }

    // Furniture.
    const lenses: THREE.Mesh[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const t = level.at(c, r);
        if (t === 'B') this.bookshelf(level, c, r);
        else if (t === 'C') this.sofa(level, c, r);
        else if (t === 'T') this.table(c, r);
        else if (t === 'P') this.sways.push(pottedPlant(group(w, c + 0.5, 0, r + 0.5)));
        else if (t === 'H') this.cabinets.push(new Cabinet(w, c, r, isWall(level.at(c, r - 1)) ? -0.12 : 0));
        else if (t === 'r') this.rug(c, r);
        else if (t === 'p') this.pickup(c, r);
        else if (t === 'X') this.stack(c, r);
        else if (t === 'K' || t === 'L') this.switches.push(new Switch(w, c, r, t === 'L'));
        else if (LASER_DIRS[t]) lenses.push(emitter(w, c, r, LASER_DIRS[t]));
      }
    }
    this.beams.setLenses(lenses);
  }

  /** Back to the start of the level (also after being caught). */
  private reset(game: Game): void {
    this.level = game.level;
    for (const c of this.cones) c.dispose();
    for (const m of [...this.watchers.map((x) => x.root), ...this.cones.flatMap((x) => [x.mesh, x.edge])]) m.removeFromParent();
    this.watchers = game.watchers.map((w) => new WatcherModel(this.world, game.levelIndex * 31 + w.id));
    this.cones = game.watchers.map((w) => new Cone(this.world, w, game.level));
    for (const m of [...this.crates, ...this.props]) m.root.removeFromParent();
    this.crates = game.crates.map(() => new CrateModel(this.world));
    this.props = [];
    for (const s of this.stacks) s.up = true;
    this.dog.reset();
  }

  private clear(): void {
    for (const c of this.cones) c.dispose();
    this.world.removeFromParent();
    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.watchers = [];
    this.cones = [];
    this.doors = [];
    this.cabinets = [];
    this.pickups = [];
    this.sways = [];
    this.innerDoors = [];
    this.switches = [];
    this.stacks = [];
    this.crates = [];
    this.props = [];
    this.level = null;
  }

  private animate(game: Game, dt: number): void {
    const t = game.time;
    const level = game.level;
    const dog = game.dog;
    this.dog.update(dog, game, dt);

    game.watchers.forEach((w, i) => {
      const catching = game.state === 'caught' && game.catcher === w;
      this.watchers[i]?.update(w, catching, t, dt);
      this.cones[i]?.update(w, level, catching);
    });

    for (const d of this.doors) d.update(dog, game.state === 'won', t, dt, level);
    for (const d of this.innerDoors) d.update(level, dt);
    for (const s of this.switches) s.update(level, t, dt);

    for (const cab of this.cabinets) {
      const { open } = cab.update(dog, dt);
      // The dog's face peeking out of the cabinet it's hiding in.
      if (dog.hidden && Math.floor(dog.x) === cab.c && Math.floor(dog.y) === cab.r && open > 0.3) {
        const h = this.peek.head;
        h.visible = true;
        h.position.set(cab.c + 0.5 - 0.12, 0.6, cab.front - 0.12);
        h.rotation.x = Math.sin(t * 2) * 0.08;
        const blink = t % 3.1 < 0.12 ? 0.15 : 1;
        for (const e of this.peek.eyes) e.scale.y = blink;
        this.peek.hat.visible = dog.hasPlant;
      }
    }

    for (const p of this.pickups) {
      const here = level.at(p.c, p.r) === 'p';
      p.obj.visible = p.glow.visible = p.beacon.visible = here;
      p.obj.position.y = 0.08 + Math.abs(Math.sin(t * 3)) * 0.15;
      p.obj.rotation.y = t * 1.5;
      const pulse = 0.5 + 0.5 * Math.sin(t * 4);
      p.glow.scale.setScalar(1 + pulse * 0.35);
      (p.beacon.material as THREE.MeshBasicMaterial).opacity = 0.12 + pulse * 0.2;
      // Sparkles twirling up round it.
      p.sparkles.forEach((s, i) => {
        s.visible = here;
        const k = (t * 0.6 + i / p.sparkles.length) % 1;
        const a = t * 3 + (i * Math.PI * 2) / p.sparkles.length;
        s.position.set(Math.cos(a) * 0.45, 0.2 + k * 1.6, Math.sin(a) * 0.45);
        s.scale.setScalar(Math.sin(k * Math.PI) * 1.3);
      });
    }
    this.sways.forEach((s, i) => (s.rotation.z = Math.sin(t * 1.2 + i) * 0.04));
    this.scenery.update(t, dt);
    this.space.update(t);

    // Box stacks: when one is knocked over, it vanishes in a puff of dust (its boxes become loose props).
    for (const s of this.stacks) {
      const up = level.at(s.c, s.r) === 'X';
      if (s.up && !up) s.poof.fire(s.c + 0.5, s.r + 0.5);
      s.up = up;
      s.obj.visible = up;
      s.poof.update(dt);
    }
    game.crates.forEach((k, i) => this.crates[i]?.update(k));
    while (this.props.length < game.props.length) this.props.push(new PropModel(this.world, game.props[this.props.length]));
    game.props.forEach((p, i) => this.props[i].update(p, dt));
    this.beams.update(level, game.state === 'caught' && game.zapped, t);
  }

  // --- Furniture builders ---------------------------------------------------------

  /** A group in tile (c, r), turned to face away from the nearest wall, and pushed back towards it. */
  private placed(level: Level, c: number, r: number, push: number): THREE.Group {
    const g = group(this.world, c + 0.5, 0, r + 0.5);
    if (level.at(c, r - 1) === '#') {
      g.position.z -= push;
    } else if (level.at(c, r + 1) === '#') {
      g.position.z += push;
      g.rotation.y = Math.PI;
    } else if (level.at(c - 1, r) === '#') {
      g.position.x -= push;
      g.rotation.y = Math.PI / 2;
    } else if (level.at(c + 1, r) === '#') {
      g.position.x += push;
      g.rotation.y = -Math.PI / 2;
    }
    return g;
  }

  private bookshelf(level: Level, c: number, r: number): void {
    const g = this.placed(level, c, r, 0.22);
    add(g, box(0.9, 1.25, 0.44), mat('#8a5a34'), 0, 0.625, 0);
    const books = ['#e8557a', '#4f86ec', '#ffd166', '#2fae86', '#8d63d6'];
    for (let shelf = 0; shelf < 2; shelf++) {
      add(g, block(0.76, 0.5, 0.3), mat('#5e3a1f'), 0, 0.37 + shelf * 0.55, 0.08);
      for (let i = 0; i < 5; i++) {
        const h = 0.36 + ((i * 7 + shelf) % 3) * 0.04;
        add(g, box(0.12, h, 0.26, 0.02), mat(books[(i + shelf * 2) % 5], 0.6), -0.28 + i * 0.14, 0.14 + shelf * 0.55 + h / 2, 0.1);
      }
    }
  }

  private sofa(level: Level, c: number, r: number): void {
    const g = this.placed(level, c, r, 0.05);
    const blue = mat('#6c8cf0', 0.9);
    add(g, box(0.92, 0.32, 0.8, 0.1), blue, 0, 0.2, 0);
    add(g, box(0.92, 0.52, 0.22, 0.1), blue, 0, 0.42, -0.3);
    add(g, box(0.18, 0.44, 0.8, 0.08), blue, -0.38, 0.3, 0);
    add(g, box(0.18, 0.44, 0.8, 0.08), blue, 0.38, 0.3, 0);
    add(g, box(0.28, 0.26, 0.1, 0.05), mat('#ffd166', 0.9), -0.12, 0.5, -0.15).rotation.z = 0.15;
  }

  private table(c: number, r: number): void {
    const g = group(this.world, c + 0.5, 0, r + 0.5);
    add(g, cyl(0.42, 0.42, 0.07), mat('#c98b52', 0.6), 0, 0.52, 0);
    for (const [x, z] of [
      [0.25, 0.25],
      [-0.25, 0.25],
      [0.25, -0.25],
      [-0.25, -0.25],
    ]) {
      add(g, cyl(0.04, 0.035, 0.5), mat('#9c6534'), x, 0.25, z);
    }
    add(g, cyl(0.07, 0.055, 0.14), mat('#4f86ec', 0.4), 0.14, 0.62, 0.06);
    add(g, cyl(0.16, 0.1, 0.06), mat('#ffffff', 0.4), -0.1, 0.59, -0.06);
    add(g, ball(0.06), mat('#ff8a3d', 0.6), -0.13, 0.65, -0.05);
    add(g, ball(0.055), mat('#e63b3b', 0.6), -0.04, 0.65, -0.1);
  }

  private rug(c: number, r: number): void {
    const g = group(this.world, c + 0.5, 0, r + 0.5);
    const outer = add(g, cyl(0.62, 0.62, 0.02), mat('#e8557a', 1), 0, 0.01, 0);
    outer.scale.set(1.5, 1, 1);
    outer.castShadow = false;
    const inner = add(g, cyl(0.42, 0.42, 0.022), mat('#ffd166', 1), 0, 0.012, 0);
    inner.scale.set(1.5, 1, 1);
    inner.castShadow = false;
  }

  /** A tall wobbly stack of cardboard moving boxes. Hides the dog; knock it over by running into it. */
  private stack(c: number, r: number): void {
    const obj = group(this.world, c + 0.5, 0, r + 0.5);
    const sizes: [number, number, number, number, number][] = [
      // w, h, d, x offset, turn
      [0.82, 0.42, 0.78, 0, 0],
      [0.7, 0.38, 0.66, 0.04, 0.12],
      [0.54, 0.34, 0.5, -0.05, -0.2],
    ];
    let y = 0;
    sizes.forEach(([bw, bh, bd, ox, turn], i) => {
      const b = group(obj, ox, y + bh / 2, 0);
      b.rotation.y = turn;
      cardboard(b, bw, bh, bd, i);
      y += bh;
    });
    this.stacks.push({ c, r, obj, up: true, poof: new Poof(this.world, '#d9b98a') });
  }

  private pickup(c: number, r: number): void {
    const base = group(this.world, c + 0.5, 0, r + 0.5);
    // A glowing ring on the floor so it stands out.
    const glow = add(base, shape('glow', () => new THREE.RingGeometry(0.3, 0.42, 40)), new THREE.MeshBasicMaterial({ color: '#fff6b0', transparent: true, opacity: 0.8, toneMapped: false }), 0, 0.03, 0);
    glow.rotation.x = -Math.PI / 2;
    glow.castShadow = false;
    // A flowering plant (the plain pot plants have no flowers), under a shining golden beacon.
    const obj = group(base);
    obj.scale.setScalar(0.85);
    pottedPlant(obj);
    blooms(obj, 1.8);
    const beamMat = new THREE.MeshBasicMaterial({ color: '#fff3a0', transparent: true, opacity: 0.25, depthWrite: false, toneMapped: false });
    const beacon = add(base, cyl(0.3, 0.42, 2.4), beamMat, 0, 1.2, 0);
    beacon.castShadow = beacon.receiveShadow = false;
    beacon.renderOrder = 2;
    const sparkles = Array.from({ length: 4 }, () => {
      const s = add(base, ball(0.045), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), 0, 0.5, 0);
      s.castShadow = false;
      return s;
    });
    this.pickups.push({ c, r, obj, glow, beacon, sparkles });
  }
}

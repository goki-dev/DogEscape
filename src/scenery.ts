/**
 * The world outside the house: garden, brick walkway, planters, trees and lamp posts,
 * with creatures that change with the time of day.
 *
 * Every five levels the time of day moves on: morning (butterflies and birds), afternoon
 * (dragonflies and crows), then evening (lamps on, a sleeping cat, an owl, moonlight).
 * Then it starts over, and from level 16 it sometimes rains.
 */
import * as THREE from 'three';
import { add, ball, block, box, cyl, gold, group, mat, pill, shape } from './kit3d';
import type { Level } from './game';

export type TimeOfDay = 'morning' | 'afternoon' | 'evening';
export interface Theme {
  time: TimeOfDay;
  rain: boolean;
}

const TIMES: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

/**
 * How the outside looks at each time of day. The house has a roof, so the lights inside never
 * change: the garden gets its morning, afternoon or evening look by tinting its own colours.
 */
const TINT: Record<TimeOfDay, string> = { morning: '#ffffff', afternoon: '#ffe2b8', evening: '#5d6c9c' };
const GRASS: Record<TimeOfDay, string> = { morning: '#8fcf6b', afternoon: '#a8c45a', evening: '#2f5640' };
const RAIN_TINT = '#a9b4c0';

/** The lawn's colour for a theme. */
export function grassColour(theme: Theme): THREE.Color {
  const c = new THREE.Color(GRASS[theme.time]);
  if (theme.rain) c.multiply(new THREE.Color(RAIN_TINT));
  return c;
}

/** Seeded random numbers, so a level always gets the same garden. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The time of day (and weather) for level number `index` (0-based). */
export function themeFor(index: number): Theme {
  const time = TIMES[Math.floor(index / 5) % 3];
  const rain = index >= 15 && seeded(index * 977 + 3)() < 0.35;
  return { time, rain };
}

type Updater = (t: number, dt: number) => void;

const noShadow = <T extends THREE.Object3D>(o: T): T => {
  o.traverse((m) => {
    m.castShadow = false;
    m.receiveShadow = false;
  });
  return o;
};

export class Scenery {
  readonly root: THREE.Group;
  private updaters: Updater[] = [];
  private rand: () => number = Math.random;
  private tinted: THREE.Material[] = [];

  constructor(parent: THREE.Object3D) {
    this.root = group(parent);
  }

  build(level: Level, index: number, theme: Theme): void {
    this.root.clear();
    this.updaters = [];
    for (const m of this.tinted) m.dispose();
    this.tinted = [];
    this.rand = seeded(index * 131 + 7);
    const { cols, rows } = level;
    const night = theme.time === 'evening';

    // Where the exit is: the walkway leads away from it.
    let doorX = cols / 2;
    for (let c = 0; c < cols; c++) {
      if (level.at(c, 0) === 'E' || level.at(c, 0) === 'F') {
        let n = 0;
        while (level.at(c + n, 0) === 'E' || level.at(c + n, 0) === 'F') n++;
        doorX = c + n / 2;
        break;
      }
    }

    // The camera hugs the house, so the garden goes where it can be seen: a strip
    // above the house (the walkway), the lawn below it, and narrow edges either side.
    this.walkway(doorX, cols);
    const top = -1.6; // middle of the lawn strip above the house
    const bottom = rows + 1.3; // and below it
    const leftX = -1;
    const rightX = cols + 1;
    // Planter boxes along the outside walls.
    for (const side of [-1, 1]) {
      const x = side < 0 ? -0.25 : cols + 0.25;
      for (let z = 1.5; z < rows - 1; z += 3.2 + this.rand()) this.planter(x, z, side);
    }
    // Lamp posts at the corners of the house.
    for (const [x, z] of [
      [leftX, -0.9],
      [rightX, -0.9],
      [leftX, rows + 0.7],
      [rightX, rows + 0.7],
    ]) {
      this.lamp(x, z, night);
    }
    // Trees: either side of the walkway, and at the far corners of the lawn below.
    const away = Math.max(doorX + 2.6, cols - doorX + 2.6);
    const trees: [number, number][] = [
      [doorX - 2.6 - this.rand() * 1.5, top - 0.6],
      [doorX + 2.6 + this.rand() * 1.5, top - 0.6],
      [-1.2, bottom + 0.6],
      [cols + 1.2, bottom + 0.6],
    ];
    if (away < cols) trees.push([doorX < cols / 2 ? cols - 1 : 1, top - 0.6]);
    for (const [x, z] of trees) this.tree(x, z);
    // The lawn below: a flower bed, a pond, bushes and a hedge at the back.
    const pondX = cols * (this.rand() < 0.5 ? 0.25 : 0.75);
    const pond = this.pond(pondX, bottom, night);
    this.flowerBed(cols - pondX, bottom);
    for (let i = 0; i < 4; i++) this.bush(1 + this.rand() * (cols - 2), bottom + 1.3 + this.rand() * 0.4, 0.8);
    for (let x = -3; x < cols + 3; x += 1.1) this.bush(x + this.rand() * 0.3, bottom + 2.3 + this.rand() * 0.3, 0.9);
    // The side lawns: bushes, flower clumps and stepping stones.
    for (const x of [-0.8, cols + 0.8]) {
      for (let z = 0.6 + this.rand(); z < rows - 0.4; z += 1.1 + this.rand() * 0.9) {
        const k = this.rand();
        const px = x - 0.1 + this.rand() * 0.2;
        if (k < 0.3) this.bush(px, z, 0.6);
        else if (k < 0.7) this.clump(px, z);
        else this.stone(px, z);
      }
    }

    // The neighbourhood: a picket fence round the garden, buildings next door and across the
    // walkway, and trees further out, so the garden never just stops at the edge of the screen.
    this.neighbourhood(cols, bottom, night);

    // Places on the lawn: above the house beside the walkway, below it, or on the narrow
    // lawns either side. The last number is how far it may wander from there.
    const lawn = (): [number, number, number] => {
      const k = this.rand();
      if (k < 0.3) {
        const x = this.rand() < 0.5 ? doorX - 2 - this.rand() * 4 : doorX + 2 + this.rand() * 4;
        return [x, top + (this.rand() - 0.5) * 0.8, 1.2];
      }
      if (k < 0.55) return [0.5 + this.rand() * (cols - 1), bottom + 0.6 + (this.rand() - 0.5) * 0.6, 1.2];
      return [this.rand() < 0.5 ? -0.85 : cols + 0.85, 0.8 + this.rand() * (rows - 1.6), 0.25];
    };
    // Who's about depends on the time of day (and nobody flies in the rain).
    if (theme.time === 'morning') {
      if (!theme.rain) for (let i = 0; i < 6; i++) this.butterfly(...lawn());
      for (let i = 0; i < 4; i++) this.bird(...lawn(), false);
      if (!theme.rain) for (let i = 0; i < 2; i++) this.flyer(cols, false, i);
    } else if (theme.time === 'afternoon') {
      if (!theme.rain) for (let i = 0; i < 5; i++) this.dragonfly(...lawn());
      for (let i = 0; i < 3; i++) this.bird(...lawn(), true);
      if (!theme.rain) this.flyer(cols, true, 0);
    } else {
      const [catX, catZ] = lawn();
      this.cat(catX, catZ);
      const perch = trees[Math.floor(this.rand() * 2)];
      this.owl(perch[0], perch[1]);
      this.moonOnWater(pond);
    }
    if (theme.rain) this.rain(cols, rows);
    this.tint(theme);
  }

  /** Give everything outside its own copy of its materials, tinted for the time of day. */
  private tint(theme: Theme): void {
    const tint = new THREE.Color(TINT[theme.time]);
    if (theme.rain) tint.multiply(new THREE.Color(RAIN_TINT));
    const copies = new Map<THREE.Material, THREE.Material>();
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const m = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!mesh.isMesh || !m || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
      let copy = copies.get(m) as THREE.MeshStandardMaterial | undefined;
      if (!copy) {
        copy = m.clone();
        copy.color.multiply(tint);
        copy.emissive.multiply(tint);
        copies.set(m, copy);
        this.tinted.push(copy);
      }
      mesh.material = copy;
    });
  }

  update(t: number, dt: number): void {
    for (const u of this.updaters) u(t, dt);
  }

  // --- Things that stay put -----------------------------------------------------------

  /** Red brick paving: out from the door, then across the top towards the park. */
  private walkway(doorX: number, cols: number): void {
    const bricks: [number, number][] = [];
    const W = 0.5;
    const H = 0.25;
    for (let z = -0.45, row = 0; z > -3.1; z -= H, row++) {
      for (let x = doorX - 1.5 + (row % 2 ? W / 2 : 0); x < doorX + 1.5; x += W) bricks.push([x, z]);
    }
    for (let z = -3.1, row = 0; z > -4.8; z -= H, row++) {
      for (let x = -18 + (row % 2 ? W / 2 : 0); x < cols + 18; x += W) bricks.push([x, z]);
    }
    const mesh = new THREE.InstancedMesh(block(W - 0.03, 0.04, H - 0.03), new THREE.MeshStandardMaterial({ roughness: 0.9 }), bricks.length);
    const m = new THREE.Matrix4();
    const colours = ['#b5523b', '#a3472f', '#c2654a', '#9c4a36'].map((c) => new THREE.Color(c));
    bricks.forEach(([x, z], i) => {
      m.makeTranslation(x, 0.0, z);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, colours[Math.floor(this.rand() * colours.length)]);
    });
    mesh.receiveShadow = true;
    this.root.add(mesh);
  }

  // --- Next door ---------------------------------------------------------------------

  private neighbourhood(cols: number, bottom: number, night: boolean): void {
    // Picket fences down both sides of the garden.
    for (const x of [-2.4, cols + 2.4]) this.fence(x, -2.6, bottom + 1.7);
    // Buildings next door, facing the house, and a row across the walkway facing the camera.
    for (const side of [-1, 1]) {
      const x = side < 0 ? -4.7 : cols + 4.7;
      for (let z = -2 + this.rand() * 0.5; z < bottom + 3; ) {
        const b = this.pickBuilding();
        // Along the side the building's front runs down the screen, so its width is along z.
        this.building(b, x, z + b.w / 2, side < 0 ? Math.PI / 2 : -Math.PI / 2, night);
        z += b.w + 0.6 + this.rand() * 0.8;
      }
    }
    for (let x = -17 + this.rand(); x < cols + 17; ) {
      const b = this.pickBuilding();
      this.building(b, x + b.w / 2, -5.6 - b.d / 2, 0, night);
      x += b.w + 0.5 + this.rand() * 0.9;
    }
    // Trees further out on both sides, and beyond the hedge at the bottom.
    for (const side of [-1, 1]) {
      for (let z = -1.5 + this.rand(); z < bottom + 5; z += 1.6 + this.rand() * 1.2) {
        const x = side < 0 ? -8 - this.rand() * 3 : cols + 8 + this.rand() * 3;
        if (this.rand() < 0.7) this.tree(x, z);
        else this.bush(x, z, 1.1);
      }
    }
    for (let x = -3 + this.rand(); x < cols + 3; x += 1.8 + this.rand() * 1.4) this.tree(x, bottom + 4 + this.rand() * 1.2);
  }

  private fence(x: number, z0: number, z1: number): void {
    const n = Math.floor((z1 - z0) / 0.3);
    const pickets = new THREE.InstancedMesh(block(0.06, 0.45, 0.12), mat('#fffaf0', 0.8), n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      m.makeTranslation(x, 0.22, z0 + i * 0.3);
      pickets.setMatrixAt(i, m);
    }
    this.root.add(noShadow(pickets));
    for (const y of [0.14, 0.34]) noShadow(add(this.root, block(0.04, 0.05, z1 - z0), mat('#fffaf0', 0.8), x, y, (z0 + z1) / 2));
  }

  private pickBuilding(): { kind: Building; w: number; d: number } {
    const k = this.rand();
    const kind: Building = k < 0.3 ? 'house' : k < 0.45 ? 'shed' : k < 0.6 ? 'garage' : k < 0.72 ? 'greenhouse' : k < 0.86 ? 'shop' : 'doghouse';
    const [w, d] = BUILDING_SIZE[kind];
    return { kind, w, d };
  }

  /** A building of this kind, with the middle of its front at (x, z) offset back by half its depth. */
  private building(b: { kind: Building; w: number; d: number }, x: number, z: number, facing: number, night: boolean): void {
    const g = group(this.root, x, 0, z);
    g.rotation.y = facing;
    const { w, d } = b;
    const pick = <T>(xs: T[]) => xs[Math.floor(this.rand() * xs.length)];
    const glass = night
      ? new THREE.MeshBasicMaterial({ color: this.rand() < 0.75 ? '#ffd98a' : '#4a5670', toneMapped: false })
      : mat('#bfe3ff', 0.2, 0.1);
    const front = d / 2 + 0.01;
    const win = (wx: number, wy: number, ww = 0.4, wh = 0.38) => {
      add(g, block(ww + 0.08, wh + 0.08, 0.03), mat('#ffffff', 0.6), wx, wy, front);
      add(g, block(ww, wh, 0.04), glass, wx, wy, front + 0.005);
    };
    const door = (dx: number, col: string, h = 0.8) => {
      add(g, block(0.46, h, 0.05), mat(col, 0.6), dx, h / 2, front);
      add(g, ball(0.03), gold(), dx + 0.15, h / 2, front + 0.04);
    };
    if (b.kind === 'house' || b.kind === 'shop') {
      const two = b.kind === 'shop';
      const h = two ? 2.1 : 1.3;
      add(g, box(w, h, d, 0.05), mat(pick(['#f6c8a8', '#c9e4f6', '#f8e7a0', '#d8f0c8', '#f2c6d6', '#e8e0d4']), 0.85), 0, h / 2, 0);
      add(g, roof(w + 0.3, d + 0.3, two ? 0.5 : 0.9), mat(pick(['#c0523b', '#5b6b80', '#7a4a2a', '#3f6e9c', '#8a3b5c']), 0.7), 0, h, 0);
      add(g, block(0.24, 0.5, 0.24), mat('#9c4a36', 0.9), w * 0.28, h + 0.55, -d * 0.15); // chimney
      if (two) {
        // A little shop: big window, striped awning, and flats upstairs.
        door(-w * 0.3, '#3f6e9c', 0.85);
        win(w * 0.15, 0.55, 1.1, 0.6);
        const stripes = ['#e63b3b', '#ffffff'];
        for (let i = 0; i < 6; i++) {
          const s = add(g, block(w / 6, 0.03, 0.5), mat(stripes[i % 2], 0.7), -w / 2 + (i + 0.5) * (w / 6), 1.12, front + 0.2);
          s.rotation.x = 0.35;
        }
        for (const wx of [-w * 0.28, 0, w * 0.28]) win(wx, 1.6, 0.36, 0.42);
      } else {
        door(0, pick(['#e63b3b', '#2fbf5b', '#4f86ec', '#ffd23f']));
        for (const wx of [-w * 0.3, w * 0.3]) win(wx, 0.7);
        add(g, block(0.8, 0.03, 0.4), mat('#b8c0c8', 0.9), 0, 0.015, front + 0.2); // doorstep
      }
    } else if (b.kind === 'shed') {
      add(g, box(w, 0.95, d, 0.03), mat(pick(['#9c6534', '#6f8f5a', '#7a8fa8']), 0.9), 0, 0.475, 0);
      const r = add(g, block(w + 0.2, 0.06, d + 0.25), mat('#4a5566', 0.7), 0, 1.02, 0);
      r.rotation.x = -0.2; // a sloping roof
      door(0, '#7a4a2a', 0.72);
      add(g, block(0.4, 0.02, 0.02), mat('#5a3a22', 0.8), 0, 0.36, front + 0.03).rotation.z = 0.9;
    } else if (b.kind === 'garage') {
      add(g, box(w, 1.05, d, 0.03), mat(pick(['#e8e0d4', '#d9d4ee', '#f6c8a8']), 0.85), 0, 0.525, 0);
      add(g, block(w + 0.15, 0.1, d + 0.15), mat('#5b6b80', 0.7), 0, 1.1, 0);
      // The roll-up door, in slats.
      for (let i = 0; i < 6; i++) add(g, block(w * 0.72, 0.12, 0.04), mat(i % 2 ? '#c9d2dc' : '#b4c0cc', 0.5, 0.2), 0, 0.08 + i * 0.13, front);
      add(g, block(w * 0.8, 0.03, 0.7), mat('#9aa3ab', 0.95), 0, 0.012, front + 0.35); // driveway
    } else if (b.kind === 'greenhouse') {
      const pane = new THREE.MeshStandardMaterial({ color: '#d8f4ff', transparent: true, opacity: 0.35, roughness: 0.1 });
      add(g, block(w, 0.12, d), mat('#b8c0c8', 0.9), 0, 0.06, 0);
      add(g, block(w, 0.75, d), pane, 0, 0.5, 0).castShadow = false;
      add(g, roof(w, d, 0.45), pane, 0, 0.87, 0).castShadow = false;
      for (const fx of [-w / 2, 0, w / 2]) add(g, block(0.04, 0.8, 0.04), mat('#ffffff', 0.5), fx, 0.47, front - 0.01);
      for (let i = 0; i < 4; i++) {
        const px = -w / 2 + 0.3 + i * ((w - 0.6) / 3);
        add(g, cyl(0.1, 0.08, 0.14), mat('#d0703c', 0.7), px, 0.19, 0);
        add(g, ball(0.13), mat(i % 2 ? '#4cb85a' : '#3f9e4a', 0.8), px, 0.35, 0);
        if (i % 2) add(g, ball(0.05), mat(pick(['#e63b3b', '#ffd23f', '#ff5fa2']), 0.5), px + 0.05, 0.45, 0.06);
      }
    } else {
      // A doghouse, with a bone outside and a name board.
      add(g, box(w, 0.55, d, 0.03), mat(pick(['#e63b3b', '#4f86ec', '#ffd23f', '#2fbf5b']), 0.7), 0, 0.275, 0);
      add(g, roof(w + 0.15, d + 0.15, 0.35), mat('#7a4a2a', 0.8), 0, 0.55, 0);
      const hole = add(g, cyl(0.17, 0.17, 0.03), mat('#2a1d14', 1), 0, 0.22, front);
      hole.rotation.x = Math.PI / 2;
      add(g, block(0.34, 0.2, 0.03), mat('#2a1d14', 1), 0, 0.11, front);
      const bone = group(g, 0.2, 0.04, front + 0.3);
      bone.rotation.y = 0.6;
      add(bone, cyl(0.025, 0.025, 0.22), mat('#fffaf2', 0.6)).rotation.z = Math.PI / 2;
      for (const s of [-1, 1]) for (const t of [-1, 1]) add(bone, ball(0.035), mat('#fffaf2', 0.6), s * 0.11, 0, t * 0.03);
    }
    noShadow(g);
  }

  private planter(x: number, z: number, side: number): void {
    const g = group(this.root, x, 0, z);
    add(g, box(0.5, 0.32, 1.3, 0.04), mat('#9c6534', 0.8), 0, 0.16, 0);
    add(g, block(0.42, 0.02, 1.2), mat('#5a3a22', 1), 0, 0.31, 0);
    const cols = ['#ff5fa2', '#ffd23f', '#b77bff', '#ff8a3d', '#ffffff'];
    for (let i = 0; i < 5; i++) {
      const fz = -0.48 + i * 0.24;
      add(g, cyl(0.015, 0.015, 0.2), mat('#3fa34d', 0.7), 0, 0.4, fz);
      add(g, ball(0.08), mat(cols[(i + Math.floor(this.rand() * 5)) % cols.length], 0.5), 0, 0.52, fz).scale.set(1, 0.6, 1);
      add(g, ball(0.07), mat('#4cb85a', 0.7), side * 0.08, 0.36, fz + 0.1).scale.set(1, 0.6, 1);
    }
    noShadow(g);
  }

  private lamp(x: number, z: number, on: boolean): void {
    const g = group(this.root, x, 0, z);
    const iron = mat('#2f3540', 0.5, 0.4);
    add(g, cyl(0.14, 0.18, 0.12), iron, 0, 0.06, 0);
    add(g, cyl(0.05, 0.06, 2), iron, 0, 1.1, 0);
    add(g, cyl(0.2, 0.08, 0.1), iron, 0, 2.15, 0);
    const bulb = on
      ? new THREE.MeshBasicMaterial({ color: '#ffe39a', toneMapped: false })
      : new THREE.MeshStandardMaterial({ color: '#dfe6ee', roughness: 0.2, transparent: true, opacity: 0.85 });
    add(g, ball(0.16), bulb, 0, 2.32, 0).castShadow = false;
    add(g, cyl(0.06, 0.18, 0.12), iron, 0, 2.5, 0);
    if (on) {
      // A warm pool of light on the ground, and a soft glow round the bulb.
      // (Just a glow, not a real light: real light would shine in through the walls.)
      const halo = add(g, ball(0.42), new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.25, depthWrite: false, toneMapped: false }), 0, 2.32, 0);
      halo.castShadow = false;
      const pool = add(g, shape('lampPool', () => new THREE.CircleGeometry(1.6, 40)), new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false }), 0, 0.02, 0);
      pool.rotation.x = -Math.PI / 2;
      pool.castShadow = pool.receiveShadow = false;
      this.updaters.push((t) => halo.scale.setScalar(1 + Math.sin(t * 2 + x) * 0.06));
    }
  }

  private tree(x: number, z: number): void {
    const g = group(this.root, x, 0, z);
    const s = 0.8 + this.rand() * 0.5;
    g.scale.setScalar(s);
    add(g, cyl(0.14, 0.2, 1.2), mat('#7a4a2a', 0.9), 0, 0.6, 0);
    const greens = ['#3f9e4a', '#4cb85a', '#358a40'];
    for (const [bx, by, bz, r] of [
      [0, 1.55, 0, 0.75],
      [0.4, 1.3, 0.2, 0.5],
      [-0.4, 1.35, -0.15, 0.55],
      [0.1, 2, -0.1, 0.5],
    ]) {
      add(g, ball(r), mat(greens[Math.floor(this.rand() * 3)], 0.8), bx, by, bz);
    }
  }

  /** A little clump of wild flowers. */
  private clump(x: number, z: number): void {
    const g = group(this.root, x, 0, z);
    const cols = ['#ff5fa2', '#ffd23f', '#b77bff', '#ffffff', '#ff8a3d'];
    const col = cols[Math.floor(this.rand() * cols.length)];
    add(g, ball(0.16), mat('#4cb85a', 0.85), 0, 0.06, 0).scale.set(1.3, 0.5, 1.3);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + this.rand();
      const h = 0.15 + this.rand() * 0.12;
      add(g, cyl(0.012, 0.012, h), mat('#3fa34d', 0.7), Math.cos(a) * 0.12, h / 2, Math.sin(a) * 0.12);
      add(g, ball(0.06), mat(col, 0.5), Math.cos(a) * 0.12, h + 0.03, Math.sin(a) * 0.12).scale.set(1, 0.6, 1);
    }
    noShadow(g);
  }

  /** A flat stepping stone in the grass. */
  private stone(x: number, z: number): void {
    const s = add(this.root, cyl(0.2, 0.22, 0.05), mat(this.rand() < 0.5 ? '#b8c0c8' : '#a3acb5', 0.9), x, 0.02, z);
    s.scale.set(1 + this.rand() * 0.4, 1, 0.8 + this.rand() * 0.3);
    s.rotation.y = this.rand() * Math.PI;
    s.castShadow = false;
  }

  private bush(x: number, z: number, size = 1): void {
    const g = group(this.root, x, 0, z);
    g.scale.setScalar(size * (0.7 + this.rand() * 0.5));
    add(g, ball(0.38), mat('#46a852', 0.85), 0, 0.28, 0).scale.set(1.2, 0.8, 1);
    add(g, ball(0.28), mat('#3a9446', 0.85), 0.3, 0.22, 0.1).scale.set(1, 0.8, 1);
    noShadow(g);
  }

  private flowerBed(x: number, z: number): void {
    const g = group(this.root, x, 0, z);
    const soil = add(g, cyl(0.9, 0.95, 0.06), mat('#6b4528', 1), 0, 0.03, 0);
    soil.scale.set(1, 1, 1.5);
    const cols = ['#ff5fa2', '#ffd23f', '#b77bff', '#ff8a3d', '#ffffff', '#ff4d4d'];
    for (let i = 0; i < 18; i++) {
      const a = this.rand() * Math.PI * 2;
      const d = Math.sqrt(this.rand()) * 0.8;
      const fx = Math.cos(a) * d;
      const fz = Math.sin(a) * d * 1.5;
      const h = 0.2 + this.rand() * 0.2;
      add(g, cyl(0.015, 0.015, h), mat('#3fa34d', 0.7), fx, h / 2, fz);
      add(g, ball(0.075), mat(cols[Math.floor(this.rand() * cols.length)], 0.5), fx, h + 0.04, fz).scale.set(1, 0.6, 1);
    }
    noShadow(g);
  }

  /** A little pond with stones round it. Returns where it is. */
  private pond(x: number, z: number, night: boolean): [number, number] {
    const g = group(this.root, x, 0, z);
    const water = add(g, cyl(0.85, 0.85, 0.04), new THREE.MeshStandardMaterial({ color: night ? '#24466e' : '#4fa3d9', roughness: 0.1, metalness: 0.1 }), 0, 0.03, 0);
    water.scale.set(1.3, 1, 1);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      add(g, ball(0.16), mat(i % 2 ? '#9aa3ab' : '#b8c0c8', 0.9), Math.cos(a) * 1.12, 0.06, Math.sin(a) * 0.88).scale.set(1, 0.6, 1);
    }
    // A lily pad.
    add(g, cyl(0.2, 0.2, 0.02), mat('#3fa34d', 0.6), 0.3, 0.06, 0.1);
    noShadow(g);
    return [x, z];
  }

  // --- Creatures ---------------------------------------------------------------------

  private butterfly(x: number, z: number, spread = 1.2): void {
    const g = group(this.root, x, 0.8, z);
    const col = ['#ff8ad8', '#ffd23f', '#8ad8ff', '#ff9a3d'][Math.floor(this.rand() * 4)];
    const wingMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.5, side: THREE.DoubleSide });
    add(g, pill(0.025, 0.14), mat('#2a2a2a', 0.6), 0, 0, 0).rotation.z = Math.PI / 2;
    const wings: THREE.Mesh[] = [];
    for (const s of [-1, 1]) {
      const w = add(g, shape('bfWing', () => new THREE.CircleGeometry(0.13, 16)), wingMat, 0, 0, 0);
      w.position.z = s * 0.02;
      wings.push(w);
    }
    noShadow(g);
    const seed = this.rand() * 100;
    this.updaters.push((t) => {
      // Fluttering about a spot in loops.
      const a = t * 0.6 + seed;
      g.position.set(x + Math.sin(a) * spread, 0.8 + Math.sin(t * 2.3 + seed) * 0.3, z + Math.sin(a * 1.7) * 0.9);
      g.rotation.y = -Math.atan2(Math.cos(a * 1.7) * 1.5, Math.cos(a) * 1.2);
      const flap = Math.sin(t * 18 + seed) * 1.1;
      wings[0].rotation.set(Math.PI / 2 + flap, 0, 0);
      wings[1].rotation.set(Math.PI / 2 - flap, 0, 0);
      wings[0].position.z = -0.09;
      wings[1].position.z = 0.09;
    });
  }

  private dragonfly(x: number, z: number, spread = 1.2): void {
    const g = group(this.root, x, 1, z);
    const body = add(g, pill(0.025, 0.32), mat('#2fae86', 0.3, 0.3), 0, 0, 0);
    body.rotation.z = Math.PI / 2;
    add(g, ball(0.045), mat('#1f7a5e', 0.3), 0.19, 0, 0);
    const wingMat = new THREE.MeshStandardMaterial({ color: '#d8f4ff', transparent: true, opacity: 0.55, roughness: 0.1, side: THREE.DoubleSide });
    const wings: THREE.Mesh[] = [];
    for (const [wx, s] of [
      [0.06, 1],
      [0.06, -1],
      [-0.03, 1],
      [-0.03, -1],
    ]) {
      const w = add(g, block(0.07, 0.005, 0.24), wingMat, wx, 0.02, s * 0.13);
      wings.push(w);
    }
    noShadow(g);
    const seed = this.rand() * 100;
    let from = new THREE.Vector3(x, 1, z);
    let to = from.clone();
    let k = 1;
    this.updaters.push((t, dt) => {
      // Hover, then dart somewhere nearby.
      k += dt * 1.6;
      if (k >= 1.6) {
        k = 0;
        from = g.position.clone();
        to = new THREE.Vector3(x + (this.rand() - 0.5) * spread * 2.5, 0.7 + this.rand() * 0.7, z + (this.rand() - 0.5) * 3);
        g.rotation.y = -Math.atan2(to.z - from.z, to.x - from.x);
      }
      const e = Math.min(1, k * 3);
      g.position.lerpVectors(from, to, 1 - Math.pow(1 - e, 3));
      g.position.y += Math.sin(t * 6 + seed) * 0.03;
      wings.forEach((w, i) => (w.rotation.x = Math.sin(t * 40 + i) * 0.4));
    });
  }

  /** A bird on the lawn, pecking and hopping about. Crows are bigger and black. */
  private bird(x: number, z: number, spread: number, crow: boolean): void {
    const g = group(this.root, x, 0, z);
    g.scale.setScalar(crow ? 1.5 : 1);
    const bodyCol = crow ? '#1c1c22' : ['#8a5a34', '#4f86ec', '#e8557a'][Math.floor(this.rand() * 3)];
    const inner = group(g);
    add(inner, ball(0.12), mat(bodyCol, 0.6), 0, 0.16, 0).scale.set(1.3, 1, 1);
    if (!crow) add(inner, ball(0.08), mat('#ffe2b8', 0.6), 0.04, 0.13, 0).scale.set(1, 0.9, 1.2);
    const head = group(inner, 0.13, 0.27, 0);
    add(head, ball(0.075), mat(bodyCol, 0.6));
    add(head, cyl(0.025, 0, 0.09), mat(crow ? '#333' : '#ffb627', 0.5), 0.08, -0.01, 0).rotation.z = -Math.PI / 2;
    for (const s of [-1, 1]) add(head, ball(0.015), mat('#111', 0.3), 0.04, 0.02, s * 0.05);
    add(inner, block(0.14, 0.02, 0.08), mat(bodyCol, 0.6), -0.18, 0.2, 0).rotation.z = 0.4;
    for (const s of [-1, 1]) add(inner, cyl(0.008, 0.008, 0.1), mat('#ffb627', 0.5), 0, 0.05, s * 0.04);
    noShadow(g);
    const seed = this.rand() * 100;
    let hop = 0;
    let dir = this.rand() * Math.PI * 2;
    this.updaters.push((t, dt) => {
      const phase = (t * 0.8 + seed) % 3;
      if (phase < 1.5) {
        // Pecking.
        head.rotation.z = Math.max(0, Math.sin(t * 9 + seed)) * -0.9;
        inner.position.y = 0;
      } else {
        // A couple of hops.
        head.rotation.z = 0;
        hop += dt * 4;
        inner.position.y = Math.abs(Math.sin(hop * Math.PI)) * 0.12;
        if (Math.floor(hop) !== Math.floor(hop - dt * 4)) dir += (this.rand() - 0.5) * 1.5;
        g.position.x += Math.cos(dir) * dt * 0.5;
        g.position.z += Math.sin(dir) * dt * 0.5;
        // Stay near home.
        if (Math.abs(g.position.x - x) > spread || Math.abs(g.position.z - z) > 1.5) dir = Math.atan2(z - g.position.z, x - g.position.x);
        g.rotation.y = -dir;
      }
    });
  }

  /** A bird flying lazy loops over the walkway (never over the house, where it would hide the dog). */
  private flyer(cols: number, crow: boolean, i: number): void {
    const g = group(this.root);
    const col = crow ? '#1c1c22' : '#5b6b80';
    add(g, ball(0.14), mat(col, 0.6)).scale.set(1.5, 0.8, 0.9);
    const wings: THREE.Group[] = [];
    for (const s of [-1, 1]) {
      const w = group(g, 0, 0.03, s * 0.08);
      add(w, block(0.2, 0.02, 0.34), mat(col, 0.6), 0, 0, s * 0.17);
      wings.push(w);
    }
    noShadow(g);
    const cx = cols / 2;
    const cz = -2.6;
    this.updaters.push((t) => {
      const a = t * 0.35 + i * 2;
      g.position.set(cx + Math.cos(a) * cols * 0.5, 2.6 + Math.sin(t) * 0.2, cz + Math.sin(a) * 0.9);
      g.rotation.y = -(a + Math.PI / 2);
      const flap = Math.sin(t * 8 + i) * 0.6;
      wings[0].rotation.x = -flap;
      wings[1].rotation.x = flap;
    });
  }

  /** A cat curled up asleep on the lawn, breathing slowly, with Zs floating up. */
  private cat(x: number, z: number): void {
    const g = group(this.root, x, 0, z);
    const fur = mat('#e89a4a', 0.85);
    const stripe = mat('#c0702c', 0.85);
    const body = add(g, ball(0.32), fur, 0, 0.2, 0);
    body.scale.set(1.25, 0.65, 1);
    add(g, ball(0.2), stripe, -0.05, 0.3, 0).scale.set(1, 0.4, 0.9);
    const head = group(g, 0.3, 0.17, 0.14);
    add(head, ball(0.16), fur).scale.set(1, 0.85, 1);
    for (const s of [-1, 1]) {
      const ear = add(head, cyl(0, 0.06, 0.1), fur, 0, 0.13, s * 0.08);
      ear.rotation.x = s * 0.3;
      // Closed eyes: little dark lines.
      add(head, block(0.005, 0.01, 0.05), mat('#3b2414', 0.6), 0.155, 0.02, s * 0.06);
    }
    const tail = add(g, pill(0.05, 0.5), fur, 0.05, 0.08, -0.32);
    tail.rotation.set(Math.PI / 2, 0, 0.3);
    // Zs: a little canvas texture on sprites.
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 52px ui-rounded, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('z', 32, 34);
    const tex = new THREE.CanvasTexture(c);
    const zs = [0, 1, 2].map(() => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
      g.add(s);
      return s;
    });
    this.updaters.push((t) => {
      body.scale.y = 0.65 + Math.sin(t * 1.6) * 0.04;
      zs.forEach((s, i) => {
        const k = (t * 0.35 + i / 3) % 1;
        s.position.set(0.35 + k * 0.3, 0.45 + k * 0.9, 0.14);
        s.scale.setScalar(0.15 + k * 0.2);
        (s.material as THREE.SpriteMaterial).opacity = Math.sin(k * Math.PI);
      });
    });
  }

  /** An owl on top of a tree, turning its head and blinking its big eyes. */
  private owl(x: number, z: number): void {
    const g = group(this.root, x, 2.35, z);
    const brown = mat('#8a6440', 0.85);
    add(g, ball(0.25), brown, 0, 0.22, 0).scale.set(0.95, 1.2, 0.9);
    add(g, ball(0.17), mat('#d9c09a', 0.85), 0.12, 0.18, 0).scale.set(0.6, 1, 0.9);
    const head = group(g, 0, 0.52, 0);
    add(head, ball(0.2), brown).scale.set(1, 0.9, 1.05);
    const eyes: THREE.Mesh[] = [];
    for (const s of [-1, 1]) {
      add(head, ball(0.08), mat('#f2f0e6', 0.4), 0.15, 0.02, s * 0.08);
      eyes.push(add(head, ball(0.06), mat('#ffb627', 0.3), 0.19, 0.02, s * 0.08));
      add(head, ball(0.03), mat('#111', 0.2), 0.235, 0.02, s * 0.08);
      add(head, cyl(0, 0.05, 0.12), brown, -0.02, 0.18, s * 0.11).rotation.x = s * 0.4;
    }
    add(head, cyl(0.025, 0, 0.06), mat('#e0a030', 0.5), 0.2, -0.05, 0).rotation.z = -Math.PI / 2;
    for (const s of [-1, 1]) add(g, cyl(0.02, 0.02, 0.08), mat('#e0a030', 0.5), 0.05, -0.02, s * 0.08);
    noShadow(g);
    const seed = this.rand() * 10;
    this.updaters.push((t) => {
      // Look this way, then that way: owls turn their heads a long way.
      const turn = Math.sin(t * 0.5 + seed);
      head.rotation.y = Math.sign(turn) * Math.min(1, Math.abs(turn) * 2) * 1.4 + Math.PI / 2 - 0.3;
      const blink = (t + seed) % 4 < 0.15 ? 0.1 : 1;
      for (const e of eyes) e.scale.y = blink;
    });
  }

  /** The moon shining back from the pond. */
  private moonOnWater([x, z]: [number, number]): void {
    const moon = add(this.root, shape('moonDisc', () => new THREE.CircleGeometry(0.28, 32)), new THREE.MeshBasicMaterial({ color: '#f4f1d8', transparent: true, opacity: 0.9, toneMapped: false }), x - 0.2, 0.055, z - 0.1);
    moon.rotation.x = -Math.PI / 2;
    moon.castShadow = moon.receiveShadow = false;
    this.updaters.push((t) => {
      // Rippling a little.
      moon.scale.set(1 + Math.sin(t * 1.3) * 0.05, 1 + Math.cos(t * 1.1) * 0.05, 1);
    });
  }

  /** Rain falling all round the house (it has a roof, after all), with splashes on the ground. */
  private rain(cols: number, rows: number): void {
    const N = 700;
    const pos = new Float32Array(N * 6);
    const drops: { x: number; y: number; z: number; v: number }[] = [];
    const x0 = -10;
    const x1 = cols + 10;
    const z0 = -7;
    const z1 = rows + 6;
    const spot = () => {
      // Anywhere outside the house.
      for (;;) {
        const x = x0 + this.rand() * (x1 - x0);
        const z = z0 + this.rand() * (z1 - z0);
        if (x < -0.2 || x > cols + 0.2 || z < -0.2 || z > rows + 0.2) return [x, z];
      }
    };
    for (let i = 0; i < N; i++) {
      const [x, z] = spot();
      drops.push({ x, y: this.rand() * 8, z, v: 9 + this.rand() * 3 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#cfe3ff', transparent: true, opacity: 0.55 }));
    lines.frustumCulled = false;
    this.root.add(lines);
    // Splash rings.
    const rings = Array.from({ length: 24 }, () => {
      const m = new THREE.MeshBasicMaterial({ color: '#dfeeff', transparent: true, opacity: 0, depthWrite: false });
      const r = add(this.root, shape('splash', () => new THREE.RingGeometry(0.06, 0.09, 16)), m, 0, 0.03, 0);
      r.rotation.x = -Math.PI / 2;
      r.castShadow = r.receiveShadow = false;
      return { mesh: r, mat: m, age: this.rand() };
    });
    this.updaters.push((_t, dt) => {
      drops.forEach((d, i) => {
        d.y -= d.v * dt;
        d.x += dt * 0.8; // a little wind
        if (d.y < 0) {
          const [x, z] = spot();
          d.x = x;
          d.z = z;
          d.y = 7 + this.rand();
        }
        pos.set([d.x, d.y, d.z, d.x - 0.04, d.y + 0.35, d.z], i * 6);
      });
      geo.attributes.position.needsUpdate = true;
      for (const r of rings) {
        r.age += dt * 1.8;
        if (r.age >= 1) {
          r.age = 0;
          const [x, z] = spot();
          r.mesh.position.set(x, 0.03, z);
        }
        r.mesh.scale.setScalar(1 + r.age * 3);
        r.mat.opacity = (1 - r.age) * 0.6;
      }
    });
  }
}

type Building = 'house' | 'shed' | 'garage' | 'greenhouse' | 'shop' | 'doghouse';
/** How wide (along the front) and deep each kind of building is. */
const BUILDING_SIZE: Record<Building, [number, number]> = {
  house: [2.6, 2.2],
  shed: [1.4, 1.2],
  garage: [2, 2.2],
  greenhouse: [2, 1.4],
  shop: [2.4, 2],
  doghouse: [0.8, 0.8],
};

/** A pitched roof: a triangular prism `w` wide and `d` deep, `h` tall, sitting on y = 0. */
function roof(w: number, d: number, h: number): THREE.BufferGeometry {
  return shape(`roof${w},${d},${h}`, () => {
    const s = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
    const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
    g.translate(0, 0, -w / 2);
    g.rotateY(Math.PI / 2);
    g.computeVertexNormals();
    return g;
  });
}

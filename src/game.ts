import type { Sound } from './audio';
import { LEVELS, type LevelDef, type WatcherDef } from './levels';

// --- Tuning -------------------------------------------------------------------
export const DOG_R = 0.32; // dog radius, in tiles
const DOG_SPEED = 3; // tiles per second
const SPOT_TIME = 0.6; // seconds in view before a watcher grabs you (forgiving, for small kids)
const CALM_RATE = 1.5; // how fast suspicion fades once out of view
const DISGUISE_TIME = 0.5; // seconds standing still to become a plant
const CAUGHT_PAUSE = 1.3; // seconds of "Busted!" before the level restarts
const GRAB_DIST = 0.65; // bumping into a watcher counts as being seen
const DEFAULT_RANGE = 6;
const DEFAULT_FOV = 60;

const DEG = Math.PI / 180;

// --- Tiles --------------------------------------------------------------------
const SOLID = new Set(['#', ' ', 'B', 'C', 'T', 'P']);
/** Walls are thin strips along the middle of their tiles, so rooms get the rest. */
export const WALL_HALF = 0.2;

/** A solid box: [left, top, right, bottom]. */
export type Rect = [number, number, number, number];

export class Level {
  readonly cols: number;
  readonly rows: number;
  readonly tiles: string[][];
  readonly start = { x: 0, y: 0 };

  constructor(readonly def: LevelDef) {
    this.rows = def.map.length;
    this.cols = def.map[0].length;
    this.tiles = def.map.map((row) => [...row]);
    for (let r = 0; r < this.rows; r++) {
      if (this.tiles[r].length !== this.cols) console.warn(`Level "${def.name}": row ${r} has the wrong length`);
      for (let c = 0; c < this.cols; c++) {
        if (this.tiles[r][c] === 'S') {
          this.start.x = c + 0.5;
          this.start.y = r + 0.5;
          this.tiles[r][c] = '.';
        }
      }
    }
  }

  at(c: number, r: number): string {
    return this.tiles[r]?.[c] ?? ' ';
  }

  tileAt(x: number, y: number): string {
    return this.at(Math.floor(x), Math.floor(y));
  }

  solid(c: number, r: number): boolean {
    return SOLID.has(this.at(c, r));
  }

  /** The thin wall strip in a wall tile: a middle square plus arms towards neighbouring walls. */
  wallRects(c: number, r: number): Rect[] {
    const h = WALL_HALF;
    const mx = c + 0.5;
    const my = r + 0.5;
    const rects: Rect[] = [[mx - h, my - h, mx + h, my + h]];
    if (this.at(c - 1, r) === '#') rects.push([c, my - h, mx, my + h]);
    if (this.at(c + 1, r) === '#') rects.push([mx, my - h, c + 1, my + h]);
    if (this.at(c, r - 1) === '#') rects.push([mx - h, r, mx + h, my]);
    if (this.at(c, r + 1) === '#') rects.push([mx - h, my, mx + h, r + 1]);
    return rects;
  }

  /** The solid parts of a tile. */
  solidRects(c: number, r: number): Rect[] {
    const t = this.at(c, r);
    if (t === '#') return this.wallRects(c, r);
    return SOLID.has(t) ? [[c, r, c + 1, r + 1]] : [];
  }

  blocksSight(x: number, y: number): boolean {
    const c = Math.floor(x);
    const r = Math.floor(y);
    const t = this.at(c, r);
    if (t === ' ' || t === 'B') return true;
    if (t !== '#') return false;
    return this.wallRects(c, r).some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
  }

  /** Can you see from (x1, y1) to (x2, y2) without a wall in the way? */
  lineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.ceil(dist / 0.05);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.blocksSight(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)) return false;
    }
    return true;
  }

  /** How far a ray goes from (x, y) at `angle` (radians) before a wall stops it. */
  castRay(x: number, y: number, angle: number, max: number): number {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    for (let d = 0.05; d < max; d += 0.05) {
      if (this.blocksSight(x + dx * d, y + dy * d)) return d;
    }
    return max;
  }
}

// --- Watchers -----------------------------------------------------------------
type Action =
  | { kind: 'move'; x: number; y: number }
  | { kind: 'turn'; to: number }
  | { kind: 'wait'; time: number };

export class Watcher {
  x: number;
  y: number;
  face: number; // degrees; not wrapped, so turns go the way the level says
  readonly range: number;
  readonly fov: number;
  suspicion = 0; // 0..1; at 1 they grab the dog
  sees = false; // the dog is in view and not disguised
  puzzled = false; // looking right at a disguised dog
  walking = false;
  step = 0; // walk animation phase

  private actions: Action[] = [];
  private index = 0;
  private timer = 0;
  private readonly speed: number;
  private readonly turnSpeed: number;
  private readonly spin: number;

  constructor(def: WatcherDef, readonly id: number) {
    this.x = def.at[0] + 0.5;
    this.y = def.at[1] + 0.5;
    this.range = def.range ?? DEFAULT_RANGE;
    this.fov = def.fov ?? DEFAULT_FOV;
    this.speed = def.speed ?? 1.3;
    this.turnSpeed = def.turnSpeed ?? 180;
    this.spin = def.spin ?? 0;
    this.face = def.face ?? def.looks?.[0]?.angle ?? 0;

    if (def.path && def.path.length > 1) {
      // Walk there and back again, pausing at each point.
      const pts = def.path.map(([c, r]) => ({ x: c + 0.5, y: r + 0.5 }));
      const loop = [...pts.slice(1), ...pts.slice(0, -1).reverse()];
      for (const p of loop) {
        this.actions.push({ kind: 'move', x: p.x, y: p.y });
        this.actions.push({ kind: 'wait', time: def.wait ?? 1 });
      }
      const first = pts[1];
      this.face = (Math.atan2(first.y - this.y, first.x - this.x) / DEG) | 0;
    } else if (def.looks) {
      for (const l of def.looks) {
        this.actions.push({ kind: 'turn', to: l.angle });
        this.actions.push({ kind: 'wait', time: l.hold });
      }
    }
  }

  update(dt: number): void {
    this.walking = false;
    if (this.spin) {
      this.face += this.spin * dt;
      return;
    }
    if (this.actions.length === 0) return;

    const a = this.actions[this.index];
    let done = false;
    if (a.kind === 'wait') {
      this.timer += dt;
      done = this.timer >= a.time;
    } else if (a.kind === 'turn') {
      done = this.turnTo(a.to, dt);
    } else {
      const dx = a.x - this.x;
      const dy = a.y - this.y;
      const dist = Math.hypot(dx, dy);
      // Turn to face the way they're going (the short way round), then walk.
      const want = Math.atan2(dy, dx) / DEG;
      const target = this.face + wrap(want - this.face);
      if (dist > 0.01 && !this.turnTo(target, dt)) return;
      const stepLen = this.speed * dt;
      if (dist <= stepLen) {
        this.x = a.x;
        this.y = a.y;
        done = true;
      } else {
        this.x += (dx / dist) * stepLen;
        this.y += (dy / dist) * stepLen;
        this.walking = true;
        this.step += dt * 9;
      }
    }
    if (done) {
      this.timer = 0;
      this.index = (this.index + 1) % this.actions.length;
    }
  }

  /** Turn towards `target` degrees. Returns true once facing it. */
  private turnTo(target: number, dt: number): boolean {
    const diff = target - this.face;
    const max = this.turnSpeed * dt;
    if (Math.abs(diff) <= max) {
      this.face = target;
      return true;
    }
    this.face += Math.sign(diff) * max;
    return false;
  }

  /** Is the point inside this watcher's view cone, with nothing in the way? */
  inView(level: Level, x: number, y: number): boolean {
    const dx = x - this.x;
    const dy = y - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist > this.range) return false;
    const angle = Math.atan2(dy, dx) / DEG;
    if (Math.abs(wrap(angle - this.face)) > this.fov / 2) return false;
    return level.lineOfSight(this.x, this.y, x, y);
  }

  /** Points of the view cone, clipped by walls, for drawing. */
  cone(level: Level): [number, number][] {
    const pts: [number, number][] = [[this.x, this.y]];
    const rays = Math.max(12, Math.round(this.fov / 1.5));
    for (let i = 0; i <= rays; i++) {
      const a = (this.face - this.fov / 2 + (this.fov * i) / rays) * DEG;
      const d = level.castRay(this.x, this.y, a, this.range);
      pts.push([this.x + Math.cos(a) * d, this.y + Math.sin(a) * d]);
    }
    return pts;
  }
}

/** Wrap degrees into -180..180. */
function wrap(d: number): number {
  return ((((d + 180) % 360) + 360) % 360) - 180;
}

// --- Dog ----------------------------------------------------------------------
export class Dog {
  x = 0;
  y = 0;
  face = -90; // degrees
  right = true; // drawn facing right (or left)
  moving = false;
  still = 0; // seconds standing still
  hasPlant = false;
  disguise = 0; // 0..1 while turning into a plant; 1 = a plant
  hidden = false; // inside a cabinet
  wag = 0;
  step = 0;

  get isPlant(): boolean {
    return this.disguise >= 1;
  }

  /** Watchers can't see the dog right now. */
  get safe(): boolean {
    return this.hidden || this.isPlant;
  }
}

// --- Game ---------------------------------------------------------------------
export type GameState = 'menu' | 'playing' | 'paused' | 'caught' | 'won';

export class Game {
  state: GameState = 'menu';
  levelIndex = 0;
  level = new Level(LEVELS[0]);
  dog = new Dog();
  watchers: Watcher[] = [];
  catcher: Watcher | null = null;
  time = 0;
  stateTime = 0;
  /** How alarmed the most alarmed watcher is, 0..1. */
  alarm = 0;

  private moveX = 0;
  private moveY = 0;

  constructor(
    private readonly sound: Sound,
    private readonly events: { won: () => void; caught: () => void; restarted: () => void },
  ) {}

  get levelCount(): number {
    return LEVELS.length;
  }

  load(index: number): void {
    this.levelIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
    this.restart();
  }

  restart(): void {
    this.level = new Level(LEVELS[this.levelIndex]);
    this.dog = new Dog();
    this.dog.x = this.level.start.x;
    this.dog.y = this.level.start.y;
    this.watchers = this.level.def.watchers.map((w, i) => new Watcher(w, i));
    this.catcher = null;
    this.alarm = 0;
    this.state = 'playing';
    this.stateTime = 0;
    this.events.restarted();
  }

  pause(): void {
    if (this.state === 'playing') this.state = 'paused';
  }

  resume(): void {
    if (this.state === 'paused') this.state = 'playing';
  }

  toMenu(): void {
    this.state = 'menu';
  }

  /** Movement input: a direction with length 0 (stop) to 1 (full speed). */
  setMove(x: number, y: number): void {
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    this.moveX = x;
    this.moveY = y;
  }

  update(dt: number): void {
    this.time += dt;
    this.stateTime += dt;
    if (this.state === 'paused' || this.state === 'menu') return;

    if (this.state === 'caught') {
      if (this.stateTime >= CAUGHT_PAUSE) this.restart();
      return;
    }
    if (this.state === 'won') {
      this.dog.wag += dt * 18;
      return;
    }

    this.updateDog(dt);
    for (const w of this.watchers) w.update(dt);
    this.updateSight(dt);
  }

  private updateDog(dt: number): void {
    const dog = this.dog;
    const speed = Math.hypot(this.moveX, this.moveY);
    dog.moving = speed > 0.08;

    if (dog.moving) {
      const nx = dog.x + this.moveX * DOG_SPEED * dt;
      const ny = dog.y + this.moveY * DOG_SPEED * dt;
      const [x, y] = this.collide(nx, ny);
      dog.x = x;
      dog.y = y;
      dog.face = Math.atan2(this.moveY, this.moveX) / DEG;
      if (Math.abs(this.moveX) > 0.15) dog.right = this.moveX > 0;
      dog.still = 0;
      dog.step += dt * 14 * speed;
      dog.wag += dt * 10;
      if (dog.disguise > 0) dog.disguise = 0;
    } else {
      dog.still += dt;
      dog.wag += dt * 4;
      if (dog.hasPlant && !dog.hidden && dog.disguise < 1) {
        const before = dog.disguise;
        dog.disguise = Math.min(1, dog.disguise + dt / DISGUISE_TIME);
        if (before < 1 && dog.disguise >= 1) this.sound.plant();
      }
    }

    const tile = this.level.tileAt(dog.x, dog.y);
    const wasHidden = dog.hidden;
    dog.hidden = tile === 'H';
    if (dog.hidden && !wasHidden) this.sound.hide();

    if (tile === 'p') {
      this.level.tiles[Math.floor(dog.y)][Math.floor(dog.x)] = '.';
      dog.hasPlant = true;
      this.sound.pickup();
    }

    if (tile === 'E') {
      this.state = 'won';
      this.stateTime = 0;
      this.sound.win();
      this.events.won();
    }
  }

  /** Slide the dog's circle out of anything solid it overlaps. */
  private collide(x: number, y: number): [number, number] {
    for (let pass = 0; pass < 3; pass++) {
      for (let r = Math.floor(y - DOG_R); r <= Math.floor(y + DOG_R); r++) {
        for (let c = Math.floor(x - DOG_R); c <= Math.floor(x + DOG_R); c++) {
          for (const [x0, y0, x1, y1] of this.level.solidRects(c, r)) {
            const nx = Math.max(x0, Math.min(x, x1));
            const ny = Math.max(y0, Math.min(y, y1));
            const dx = x - nx;
            const dy = y - ny;
            const d = Math.hypot(dx, dy);
            if (d >= DOG_R) continue;
            if (d > 1e-6) {
              x = nx + (dx / d) * DOG_R;
              y = ny + (dy / d) * DOG_R;
            } else {
              // Centre inside the box (shouldn't happen): push out the short way.
              const m = Math.min(x - x0, x1 - x, y - y0, y1 - y);
              if (m === x - x0) x = x0 - DOG_R;
              else if (m === x1 - x) x = x1 + DOG_R;
              else if (m === y - y0) y = y0 - DOG_R;
              else y = y1 + DOG_R;
            }
          }
        }
      }
    }
    return [x, y];
  }

  private updateSight(dt: number): void {
    const dog = this.dog;
    this.alarm = 0;
    for (const w of this.watchers) {
      const inView = !dog.hidden && w.inView(this.level, dog.x, dog.y);
      const bumped = !dog.safe && Math.hypot(w.x - dog.x, w.y - dog.y) < GRAB_DIST;
      w.sees = (inView && !dog.isPlant) || bumped;
      w.puzzled = inView && dog.isPlant;

      const before = w.suspicion;
      if (bumped) w.suspicion = 1;
      else if (w.sees) w.suspicion = Math.min(1, w.suspicion + dt / SPOT_TIME);
      else w.suspicion = Math.max(0, w.suspicion - dt * CALM_RATE);
      if (before === 0 && w.suspicion > 0) this.sound.notice();
      this.alarm = Math.max(this.alarm, w.suspicion);

      if (w.suspicion >= 1) {
        this.caughtBy(w);
        return;
      }
    }
  }

  private caughtBy(w: Watcher): void {
    this.catcher = w;
    w.face = w.face + wrap(Math.atan2(this.dog.y - w.y, this.dog.x - w.x) / DEG - w.face);
    this.dog.disguise = 0;
    this.state = 'caught';
    this.stateTime = 0;
    this.sound.caught();
    this.events.caught();
  }
}

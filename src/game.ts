import type { Sound } from './audio';
import { LEVELS, type LevelDef, type WatcherDef } from './levels';

// --- Tuning -------------------------------------------------------------------
export const DOG_R = 0.32; // dog radius, in tiles
/** Everyone moves at this share of their old speed: calmer, easier to follow. */
export const MOVE_SCALE = 0.6;
const DOG_SPEED = 3 * MOVE_SCALE; // tiles per second
const SPOT_TIME = 0.6; // seconds in view before a watcher grabs you (forgiving, for small kids)
const CALM_RATE = 1.5; // how fast suspicion fades once out of view
const DISGUISE_TIME = 0.5; // seconds standing still to become a plant
const CAUGHT_PAUSE = 1.3; // seconds of "Busted!" before the level restarts
const GRAB_DIST = 0.65; // bumping into a watcher counts as being seen
const DEFAULT_RANGE = 6;
const DEFAULT_FOV = 60;

const DEG = Math.PI / 180;

// --- Tiles --------------------------------------------------------------------
/** Laser emitters sit in walls and shine the way their arrow points. */
export const LASER_DIRS: Record<string, [number, number]> = { '>': [1, 0], '<': [-1, 0], v: [0, 1], '^': [0, -1] };
const WALLS = new Set(['#', ...Object.keys(LASER_DIRS)]);
/** A wall tile (plain, or with a laser in it). */
export const isWall = (t: string): boolean => WALLS.has(t);
/** Things the dog can't walk through. Box stacks (X) aren't here: the dog bursts through them. */
/** Doorways: D a locked wooden door (d once it's open), F a locked metal exit door (E once open). */
const DOORWAYS = new Set(['D', 'd', 'F', 'E']);
const SOLID = new Set([...WALLS, ' ', 'B', 'C', 'T', 'P', 'M', 'D', 'F']);
/** Things loose toys bounce off. */
const PROP_SOLID = new Set([...SOLID, 'X', 'E', 'H']);
/** Things that stop a laser beam. */
const BEAM_STOP = new Set([...SOLID, 'X', 'E', 'H']);
/** Walls are thin strips along the middle of their tiles, so rooms get the rest. */
export const WALL_HALF = 0.2;

/** A solid box: [left, top, right, bottom]. */
export type Rect = [number, number, number, number];

const BEAM_R = 0.05; // half the thickness of a laser beam

export interface Beam {
  c: number; // the emitter's tile
  r: number;
  dir: [number, number];
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  stop: [number, number]; // the tile that stops it
}

export class Level {
  readonly cols: number;
  readonly rows: number;
  readonly tiles: string[][];
  readonly start = { x: 0, y: 0 };
  /** Loose toys and travel boxes on the floor at the start. */
  readonly clutter: { kind: 'toy' | 'case'; x: number; y: number; n: number }[] = [];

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
        } else if (this.tiles[r][c] === 'o' || this.tiles[r][c] === 'x') {
          const kind = this.tiles[r][c] === 'o' ? 'toy' : 'case';
          this.clutter.push({ kind, x: c + 0.5, y: r + 0.5, n: c * 7 + r * 3 });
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
    // Walls reach right up to the doors in them (wooden inner doors, open or shut).
    const joins = (t: string) => isWall(t) || t === 'D' || t === 'd';
    if (joins(this.at(c - 1, r))) rects.push([c, my - h, mx, my + h]);
    if (joins(this.at(c + 1, r))) rects.push([mx, my - h, c + 1, my + h]);
    if (joins(this.at(c, r - 1))) rects.push([mx - h, r, mx + h, my]);
    if (joins(this.at(c, r + 1))) rects.push([mx - h, my, mx + h, r + 1]);
    return rects;
  }

  /** A shut door: a thin slab across the doorway, the same thickness as the walls. */
  doorRect(c: number, r: number): Rect {
    const h = WALL_HALF;
    const across = DOORWAYS.has(this.at(c - 1, r)) || DOORWAYS.has(this.at(c + 1, r)) || isWall(this.at(c - 1, r)) || isWall(this.at(c + 1, r));
    return across ? [c, r + 0.5 - h, c + 1, r + 0.5 + h] : [c + 0.5 - h, r, c + 0.5 + h, r + 1];
  }

  /** The doors the switches have opened: K opens the wooden doors, L the metal exit. */
  innerOpen = false;
  exitOpen = false;

  /** Press a switch on this tile, if there is one. Returns what opened, if anything. */
  press(c: number, r: number): 'inner' | 'exit' | null {
    const t = this.at(c, r);
    if (t === 'K' && !this.innerOpen) {
      this.open('inner');
      return 'inner';
    }
    if (t === 'L' && !this.exitOpen) {
      this.open('exit');
      return 'exit';
    }
    return null;
  }

  /** Open the wooden doors, or the metal exit door. */
  open(which: 'inner' | 'exit'): void {
    const [from, to] = which === 'inner' ? ['D', 'd'] : ['F', 'E'];
    for (const row of this.tiles) for (let i = 0; i < row.length; i++) if (row[i] === from) row[i] = to;
    if (which === 'inner') this.innerOpen = true;
    else this.exitOpen = true;
  }

  /** The solid parts of a tile. */
  solidRects(c: number, r: number): Rect[] {
    const t = this.at(c, r);
    if (isWall(t)) return this.wallRects(c, r);
    if (t === 'D' || t === 'F') return [this.doorRect(c, r)];
    return SOLID.has(t) ? [[c, r, c + 1, r + 1]] : [];
  }

  /** The parts of a tile that loose toys bounce off. */
  propRects(c: number, r: number): Rect[] {
    const t = this.at(c, r);
    if (isWall(t)) return this.wallRects(c, r);
    if (t === 'D' || t === 'F') return [this.doorRect(c, r)];
    if (t === 'X') return [[c + 0.06, r + 0.06, c + 0.94, r + 0.94]];
    return PROP_SOLID.has(t) ? [[c, r, c + 1, r + 1]] : [];
  }

  /** A crate blocking a laser is held there by the beam, so it can't be pushed past by mistake. */
  crateLocked(c: number, r: number): boolean {
    return this.beams().some((b) => b.stop[0] === c && b.stop[1] === r);
  }

  /** Can a metal crate be pushed onto this tile? */
  crateCanEnter(c: number, r: number): boolean {
    const t = this.at(c, r);
    return t === '.' || t === 'r';
  }

  /** The laser beams, from each emitter to whatever stops them (walls, furniture, crates, box stacks). */
  beams(): Beam[] {
    const out: Beam[] = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const dir = LASER_DIRS[this.at(c, r)];
        if (!dir) continue;
        const [dx, dy] = dir;
        let k = 1;
        while (k < 100 && !BEAM_STOP.has(this.at(c + dx * k, r + dy * k))) k++;
        // Stop at the near face of a thin wall strip, or of whatever else is in the way.
        const back = isWall(this.at(c + dx * k, r + dy * k)) ? 0.5 - WALL_HALF : 0;
        out.push({
          c,
          r,
          dir,
          x0: c + 0.5 + dx * WALL_HALF,
          y0: r + 0.5 + dy * WALL_HALF,
          x1: c + 0.5 + dx * (k - 0.5 + back),
          y1: r + 0.5 + dy * (k - 0.5 + back),
          stop: [c + dx * k, r + dy * k],
        });
      }
    }
    return out;
  }

  /** Does a circle at (x, y) with this radius touch a laser beam? */
  laserAt(x: number, y: number, radius: number, beams = this.beams()): boolean {
    return beams.some((b) => {
      const px = Math.max(Math.min(b.x0, b.x1), Math.min(x, Math.max(b.x0, b.x1)));
      const py = Math.max(Math.min(b.y0, b.y1), Math.min(y, Math.max(b.y0, b.y1)));
      return Math.hypot(x - px, y - py) < radius + BEAM_R;
    });
  }

  blocksSight(x: number, y: number): boolean {
    const c = Math.floor(x);
    const r = Math.floor(y);
    const t = this.at(c, r);
    if (t === ' ' || t === 'B') return true;
    // A tall stack of moving boxes hides you, until you knock it over.
    if (t === 'X') return x > c + 0.06 && x < c + 0.94 && y > r + 0.06 && y < r + 0.94;
    if (t === 'D') {
      const [x0, y0, x1, y1] = this.doorRect(c, r);
      return x >= x0 && x <= x1 && y >= y0 && y <= y1;
    }
    if (!isWall(t)) return false;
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
    this.speed = (def.speed ?? 1.3) * MOVE_SCALE;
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
        this.step += dt * 9 * MOVE_SCALE;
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

// --- Clutter: loose toys and boxes that get knocked about -----------------------
export type PropKind = 'ball' | 'blocks' | 'duck' | 'car' | 'box' | 'case';

const PROP_INFO: Record<PropKind, { r: number; bounce: number; drag: number }> = {
  ball: { r: 0.2, bounce: 0.8, drag: 0.9 }, // rolls a long way
  blocks: { r: 0.2, bounce: 0.35, drag: 4 },
  duck: { r: 0.19, bounce: 0.45, drag: 3 },
  car: { r: 0.2, bounce: 0.4, drag: 1.6 }, // rolls on its wheels
  box: { r: 0.22, bounce: 0.25, drag: 5 },
  case: { r: 0.24, bounce: 0.2, drag: 6 },
};
const TOYS: PropKind[] = ['ball', 'blocks', 'duck', 'car'];
const GRAVITY = 14;

export class Prop {
  vx = 0;
  vy = 0;
  z = 0; // height off the floor, for little hops
  vz = 0;
  angle: number; // which way it's turned, radians
  spin = 0;
  readonly r: number;
  readonly bounce: number;
  readonly drag: number;
  hitCool = 0; // seconds until it may make another bump sound

  constructor(
    readonly kind: PropKind,
    public x: number,
    public y: number,
    readonly variant: number,
  ) {
    const info = PROP_INFO[kind];
    this.r = info.r;
    this.bounce = info.bounce;
    this.drag = info.drag;
    this.angle = (variant * 1.37) % (Math.PI * 2);
  }
}

/** A heavy metal crate. Push it a whole tile at a time; it stops laser beams. */
export class Crate {
  x: number; // where it's drawn: slides towards its tile
  y: number;
  constructor(
    public c: number,
    public r: number,
  ) {
    this.x = c + 0.5;
    this.y = r + 0.5;
  }

  get sliding(): boolean {
    return Math.abs(this.x - (this.c + 0.5)) > 0.01 || Math.abs(this.y - (this.r + 0.5)) > 0.01;
  }
}

const CRATE_SPEED = 5; // tiles per second while sliding
const PUSH_TIME = 0.12; // seconds leaning on a crate before it moves

// --- Game ---------------------------------------------------------------------
export type GameState = 'menu' | 'playing' | 'paused' | 'caught' | 'won';

export class Game {
  state: GameState = 'menu';
  levelIndex = 0;
  def: LevelDef = LEVELS[0];
  level = new Level(LEVELS[0]);
  dog = new Dog();
  watchers: Watcher[] = [];
  catcher: Watcher | null = null;
  /** Caught by a laser beam rather than a watcher. */
  zapped = false;
  props: Prop[] = [];
  crates: Crate[] = [];
  time = 0;
  stateTime = 0;
  /** How alarmed the most alarmed watcher is, 0..1. */
  alarm = 0;

  private moveX = 0;
  private moveY = 0;
  private pushTime = 0;
  private bumped = false; // already clunked against a crate that won't move
  private watcherPrev: { x: number; y: number }[] = [];

  constructor(
    private readonly sound: Sound,
    private readonly events: { won: () => void; caught: () => void; restarted: () => void },
  ) {}

  /** Play level number `index` (0-based), which is `def`. */
  load(index: number, def: LevelDef): void {
    this.levelIndex = Math.max(0, index);
    this.def = def;
    this.keepOpen = { inner: false, exit: false };
    this.restart(true);
  }

  /** Doors opened by a switch stay open when the level restarts (after being caught, say). */
  private keepOpen = { inner: false, exit: false };

  /** Start the level again. `fresh`: as if for the first time, with every door shut. */
  restart(fresh = false): void {
    if (!fresh) {
      this.keepOpen.inner ||= this.level.innerOpen;
      this.keepOpen.exit ||= this.level.exitOpen;
    }
    this.level = new Level(this.def);
    if (this.keepOpen.inner) this.level.open('inner');
    if (this.keepOpen.exit) this.level.open('exit');
    this.dog = new Dog();
    this.dog.x = this.level.start.x;
    this.dog.y = this.level.start.y;
    this.watchers = this.level.def.watchers.map((w, i) => new Watcher(w, i));
    this.watcherPrev = this.watchers.map((w) => ({ x: w.x, y: w.y }));
    this.props = this.level.clutter.map(({ kind, x, y, n }) => {
      const k = kind === 'toy' ? TOYS[n % TOYS.length] : n % 3 === 0 ? 'case' : 'box';
      return new Prop(k, x, y, n);
    });
    this.crates = [];
    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) if (this.level.at(c, r) === 'M') this.crates.push(new Crate(c, r));
    }
    this.pushTime = 0;
    this.catcher = null;
    this.zapped = false;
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
    if (dt <= 0) return;
    if (this.state === 'paused' || this.state === 'menu') return;

    this.updateCrates(dt);
    if (this.state === 'caught') {
      this.updateProps(dt, 0, 0);
      if (this.stateTime >= CAUGHT_PAUSE) this.restart();
      return;
    }
    if (this.state === 'won') {
      this.dog.wag += dt * 18;
      this.updateProps(dt, 0, 0);
      return;
    }

    const x0 = this.dog.x;
    const y0 = this.dog.y;
    this.updateDog(dt);
    for (const w of this.watchers) w.update(dt);
    this.updateProps(dt, (this.dog.x - x0) / dt, (this.dog.y - y0) / dt);
    if (this.state !== 'playing') return;
    if (this.level.laserAt(this.dog.x, this.dog.y, DOG_R * 0.8)) {
      this.zap();
      return;
    }
    this.updateSight(dt);
  }

  private zap(): void {
    this.zapped = true;
    this.catcher = null;
    this.dog.disguise = 0;
    this.state = 'caught';
    this.stateTime = 0;
    this.sound.zap();
    this.events.caught();
  }

  // --- Crates ---

  private updateCrates(dt: number): void {
    for (const k of this.crates) {
      const tx = k.c + 0.5;
      const ty = k.r + 0.5;
      const step = CRATE_SPEED * dt;
      k.x += Math.max(-step, Math.min(step, tx - k.x));
      k.y += Math.max(-step, Math.min(step, ty - k.y));
    }
  }

  /** Lean on a crate (straight at it) and it slides one tile, if there's room. */
  private tryPush(dt: number): void {
    const dog = this.dog;
    const mx = this.moveX;
    const my = this.moveY;
    let dc = 0;
    let dr = 0;
    if (Math.abs(mx) > 0.4 && Math.abs(mx) > Math.abs(my) * 1.5) dc = Math.sign(mx);
    else if (Math.abs(my) > 0.4 && Math.abs(my) > Math.abs(mx) * 1.5) dr = Math.sign(my);
    const c = Math.floor(dog.x);
    const r = Math.floor(dog.y);
    const crate = dc || dr ? this.crates.find((k) => k.c === c + dc && k.r === r + dr && !k.sliding) : undefined;
    // Touching its face, and lined up with it.
    const gap = dc ? Math.abs((dc > 0 ? c + 1 : c) - dog.x) : Math.abs((dr > 0 ? r + 1 : r) - dog.y);
    const off = dc ? Math.abs(dog.y - (r + 0.5)) : Math.abs(dog.x - (c + 0.5));
    if (!crate || gap > DOG_R + 0.06 || off > 0.4) {
      this.pushTime = 0;
      this.bumped = false;
      return;
    }
    this.pushTime += dt;
    if (this.pushTime < PUSH_TIME) return;
    const tc = crate.c + dc;
    const tr = crate.r + dr;
    const blocked =
      this.level.crateLocked(crate.c, crate.r) ||
      !this.level.crateCanEnter(tc, tr) || this.watchers.some((w) => Math.abs(w.x - (tc + 0.5)) < 0.9 && Math.abs(w.y - (tr + 0.5)) < 0.9);
    if (blocked) {
      if (!this.bumped) this.sound.bump();
      this.bumped = true;
      return;
    }
    this.level.tiles[crate.r][crate.c] = '.';
    this.level.tiles[tr][tc] = 'M';
    crate.c = tc;
    crate.r = tr;
    this.pushTime = 0;
    this.sound.scrape();
    // Line the dog up behind it, so the next push goes straight.
    if (dc) dog.y += (r + 0.5 - dog.y) * 0.5;
    else dog.x += (c + 0.5 - dog.x) * 0.5;
  }

  // --- Box stacks ---

  /** Knock over any box stack the dog runs into: it tumbles into loose boxes. */
  private breakStacks(): void {
    const dog = this.dog;
    for (let r = Math.floor(dog.y - DOG_R); r <= Math.floor(dog.y + DOG_R); r++) {
      for (let c = Math.floor(dog.x - DOG_R); c <= Math.floor(dog.x + DOG_R); c++) {
        if (this.level.at(c, r) !== 'X') continue;
        const nx = Math.max(c + 0.1, Math.min(dog.x, c + 0.9));
        const ny = Math.max(r + 0.1, Math.min(dog.y, r + 0.9));
        if (Math.hypot(dog.x - nx, dog.y - ny) >= DOG_R) continue;
        this.level.tiles[r][c] = '.';
        // Away from the dog, in a spray.
        const away = Math.atan2(r + 0.5 - dog.y, c + 0.5 - dog.x);
        for (let i = 0; i < 3; i++) {
          const a = away + (i - 1) * 0.7 + (Math.random() - 0.5) * 0.4;
          const p = new Prop(i === 1 ? 'case' : 'box', c + 0.5 + Math.cos(a) * 0.15, r + 0.5 + Math.sin(a) * 0.15, c * 5 + r * 11 + i);
          const sp = 2.2 + Math.random() * 1.5;
          p.vx = Math.cos(a) * sp;
          p.vy = Math.sin(a) * sp;
          p.z = 0.3 + i * 0.3;
          p.vz = 2 + Math.random() * 1.5;
          p.spin = (Math.random() - 0.5) * 12;
          this.props.push(p);
        }
        this.sound.crash();
      }
    }
  }

  // --- Loose toys ---

  /** Knock the toys about: pushed by the dog and the grown-ups, bouncing off walls and each other. */
  private updateProps(dt: number, dogVx: number, dogVy: number): void {
    const props = this.props;
    const level = this.level;
    // Movers: the dog (not while hiding) and the watchers, with their speeds.
    const movers: { x: number; y: number; vx: number; vy: number; r: number }[] = [];
    if (!this.dog.hidden && !this.dog.isPlant) movers.push({ x: this.dog.x, y: this.dog.y, vx: dogVx, vy: dogVy, r: DOG_R });
    this.watchers.forEach((w, i) => {
      const prev = this.watcherPrev[i];
      movers.push({ x: w.x, y: w.y, vx: (w.x - prev.x) / dt, vy: (w.y - prev.y) / dt, r: 0.28 });
      prev.x = w.x;
      prev.y = w.y;
    });

    for (const p of props) {
      p.hitCool = Math.max(0, p.hitCool - dt);
      // Hops.
      if (p.z > 0 || p.vz > 0) {
        p.vz -= GRAVITY * dt;
        p.z += p.vz * dt;
        if (p.z <= 0) {
          p.z = 0;
          p.vz = p.vz < -1.5 ? -p.vz * 0.35 : 0;
        }
      }
      // Slide, slowing down (much less while in the air).
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const slow = Math.exp(-(p.z > 0 ? 0.3 : p.drag) * dt);
      p.vx *= slow;
      p.vy *= slow;
      if (Math.hypot(p.vx, p.vy) < 0.03) p.vx = p.vy = 0;
      p.angle += p.spin * dt;
      p.spin *= Math.exp(-3 * dt);

      // Shoved by the dog or a grown-up. They're far heavier, so only the toy moves.
      for (const m of movers) {
        const dx = p.x - m.x;
        const dy = p.y - m.y;
        const d = Math.hypot(dx, dy);
        const min = p.r + m.r;
        if (d >= min || d < 1e-6) continue;
        const nx = dx / d;
        const ny = dy / d;
        p.x = m.x + nx * min;
        p.y = m.y + ny * min;
        const rel = (p.vx - m.vx) * nx + (p.vy - m.vy) * ny;
        if (rel < 0) {
          const kick = -(1 + p.bounce) * rel + 0.4;
          p.vx += nx * kick;
          p.vy += ny * kick;
          // A glancing hit sets it spinning; a hard one makes it hop.
          p.spin += ((m.vx * ny - m.vy * nx) / Math.max(0.2, p.r)) * 0.25;
          if (kick > 2.5 && p.z === 0) p.vz = Math.min(2.5, kick * 0.35);
          this.thud(p, kick);
        }
      }
    }

    // Toys bump into each other: equal masses, a bit springy.
    for (let i = 0; i < props.length; i++) {
      for (let j = i + 1; j < props.length; j++) {
        const a = props[i];
        const b = props[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = a.r + b.r;
        if (d >= min || d < 1e-6) continue;
        const nx = dx / d;
        const ny = dy / d;
        const push = (min - d) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const j2 = (-(1 + Math.min(a.bounce, b.bounce)) * rel) / 2;
          a.vx -= nx * j2;
          a.vy -= ny * j2;
          b.vx += nx * j2;
          b.vy += ny * j2;
          this.thud(a, j2 * 2);
        }
      }
    }

    // Walls, furniture, crates and box stacks.
    for (const p of props) {
      for (let r = Math.floor(p.y - p.r); r <= Math.floor(p.y + p.r); r++) {
        for (let c = Math.floor(p.x - p.r); c <= Math.floor(p.x + p.r); c++) {
          for (const [x0, y0, x1, y1] of level.propRects(c, r)) {
            const nx0 = Math.max(x0, Math.min(p.x, x1));
            const ny0 = Math.max(y0, Math.min(p.y, y1));
            let dx = p.x - nx0;
            let dy = p.y - ny0;
            let d = Math.hypot(dx, dy);
            if (d >= p.r) continue;
            if (d < 1e-6) {
              // Centre inside (a crate slid onto it): out the short way.
              const m = Math.min(p.x - x0, x1 - p.x, p.y - y0, y1 - p.y);
              dx = m === p.x - x0 ? -1 : m === x1 - p.x ? 1 : 0;
              dy = dx ? 0 : m === p.y - y0 ? -1 : 1;
              p.x = dx ? (dx < 0 ? x0 : x1) + dx * p.r : p.x;
              p.y = dy ? (dy < 0 ? y0 : y1) + dy * p.r : p.y;
              d = 1;
            } else {
              p.x = nx0 + (dx / d) * p.r;
              p.y = ny0 + (dy / d) * p.r;
            }
            const nx = dx / d;
            const ny = dy / d;
            const rel = p.vx * nx + p.vy * ny;
            if (rel < 0) {
              p.vx -= (1 + p.bounce) * rel * nx;
              p.vy -= (1 + p.bounce) * rel * ny;
              this.thud(p, -rel);
            }
          }
        }
      }
    }
  }

  private thud(p: Prop, strength: number): void {
    if (strength < 0.8 || p.hitCool > 0) return;
    p.hitCool = 0.15;
    if (p.kind === 'ball') this.sound.boing(strength);
    else if (p.kind === 'duck') this.sound.squeak();
    else this.sound.thump(strength, p.kind === 'box' || p.kind === 'case');
  }

  private updateDog(dt: number): void {
    const dog = this.dog;
    const speed = Math.hypot(this.moveX, this.moveY);
    dog.moving = speed > 0.08;

    if (dog.moving) {
      this.tryPush(dt);
      const nx = dog.x + this.moveX * DOG_SPEED * dt;
      const ny = dog.y + this.moveY * DOG_SPEED * dt;
      const [x, y] = this.collide(nx, ny);
      dog.x = x;
      dog.y = y;
      this.breakStacks();
      dog.face = Math.atan2(this.moveY, this.moveX) / DEG;
      if (Math.abs(this.moveX) > 0.15) dog.right = this.moveX > 0;
      dog.still = 0;
      dog.step += dt * 14 * MOVE_SCALE * speed;
      dog.wag += dt * 10;
      if (dog.disguise > 0) dog.disguise = 0;
    } else {
      dog.still += dt;
      this.pushTime = 0;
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

    const opened = this.level.press(Math.floor(dog.x), Math.floor(dog.y));
    if (opened) {
      this.sound.press();
      this.sound.doorOpen(opened === 'exit');
    }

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

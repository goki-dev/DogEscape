import type { Sound } from './audio';

/*
 * World units: the scene is WORLD_H units tall and at least MIN_VIEW_W wide;
 * main.ts scales it to the screen. Everything that scrolls has a world x,
 * measured along the street; the dog's world x is `scroll`, and it is drawn
 * at a fixed screen x (`dogX`).
 */
export const WORLD_H = 540;
export const MIN_VIEW_W = 760;
/** Where feet touch the sidewalk. */
export const GROUND = 470;

const GRAVITY = 2600;
const JUMP_V = 930;
const DOUBLE_JUMP_V = 800;
const START_SPEED = 380;
const MAX_SPEED = 900;
const ACCEL = 9; // speed gained per second
const UNITS_PER_METER = 50;
const BONE_POINTS = 10;

/** Head start on the catcher, 0 (caught) to 1 (far away). */
const LEAD_START = 0.35;
const LEAD_HIT = 0.45;
const LEAD_REGEN = 0.055;
const INVULNERABLE = 1.2;
const CAUGHT_PAUSE = 1.3;

export type State = 'menu' | 'playing' | 'paused' | 'caught' | 'over';
export type ObstacleKind = 'cone' | 'hydrant' | 'bin' | 'fence';

const SIZES: Record<ObstacleKind, [w: number, h: number]> = {
  cone: [38, 46],
  hydrant: [34, 54],
  bin: [48, 64],
  fence: [100, 68],
};

export interface Obstacle {
  kind: ObstacleKind;
  x: number;
  w: number;
  h: number;
  hit: boolean;
}

export interface Bone {
  x: number;
  y: number;
  phase: number;
}

export interface Particle {
  kind: 'dust' | 'spark' | 'text';
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  text?: string;
}

export interface Dog {
  y: number;
  vy: number;
  grounded: boolean;
  jumps: number;
  /** Run-cycle angle. */
  phase: number;
  invulnerable: number;
  /** Landing squash, 1 → 0. */
  squash: number;
}

export class Game {
  state: State = 'menu';
  /** Seconds since the game loaded (drives idle animations). */
  time = 0;
  scroll = 0;
  speed = START_SPEED;
  bones = 0;
  lead = 1;
  /** `lead` smoothed for drawing, so the catcher glides instead of jumping. */
  shownLead = 1;
  catcherPhase = 0;
  caughtTime = 0;

  viewW = 1000;
  dogX = 220;

  readonly dog: Dog = { y: GROUND, vy: 0, grounded: true, jumps: 0, phase: 0, invulnerable: 0, squash: 0 };
  obstacles: Obstacle[] = [];
  boneList: Bone[] = [];
  particles: Particle[] = [];

  private runStart = 0;
  private nextSpawn = 0;
  private dustTimer = 0;

  constructor(
    private readonly sound: Sound,
    private readonly onOver: () => void,
  ) {}

  get meters(): number {
    return Math.max(0, Math.floor((this.scroll - this.runStart) / UNITS_PER_METER));
  }

  get score(): number {
    return this.meters + this.bones * BONE_POINTS;
  }

  setView(viewW: number): void {
    this.viewW = viewW;
    this.dogX = Math.min(260, Math.max(150, viewW * 0.24));
  }

  start(): void {
    this.clearRun();
    this.state = 'playing';
    this.runStart = this.scroll;
    this.lead = LEAD_START;
    this.speed = START_SPEED;
    this.nextSpawn = this.scroll + this.viewW + 300;
    this.sound.bark();
  }

  toMenu(): void {
    this.clearRun();
    this.state = 'menu';
  }

  pause(): void {
    if (this.state === 'playing') this.state = 'paused';
  }

  resume(): void {
    if (this.state === 'paused') this.state = 'playing';
  }

  /** Tap / Space: jump, or double jump in the air. */
  press(): void {
    if (this.state !== 'playing') return;
    const d = this.dog;
    if (d.grounded) {
      d.vy = -JUMP_V;
      d.grounded = false;
      d.jumps = 1;
      this.sound.jump();
      this.puff(this.scroll - 10, GROUND, 5);
    } else if (d.jumps < 2) {
      d.vy = -DOUBLE_JUMP_V;
      d.jumps = 2;
      this.sound.doubleJump();
      this.puff(this.scroll - 10, d.y - 10, 6);
    }
  }

  update(dt: number): void {
    if (this.state === 'paused') return;
    this.time += dt;
    this.shownLead += (this.lead - this.shownLead) * Math.min(1, dt * 3);
    this.updateParticles(dt);

    switch (this.state) {
      case 'menu':
        // Attract mode: the dog trots along an empty street.
        this.scroll += 170 * dt;
        this.dog.phase += dt * 9;
        this.lead = 1;
        return;
      case 'over':
        return;
      case 'caught':
        this.caughtTime += dt;
        this.speed = Math.max(0, this.speed - 1400 * dt);
        this.scroll += this.speed * dt;
        this.catcherPhase += dt * 6;
        this.updateDog(dt);
        if (this.caughtTime >= CAUGHT_PAUSE) {
          this.state = 'over';
          this.onOver();
        }
        return;
      case 'playing':
        this.speed = Math.min(MAX_SPEED, this.speed + ACCEL * dt);
        this.scroll += this.speed * dt;
        this.catcherPhase += dt * (this.speed / 30);
        this.lead = Math.min(1, this.lead + LEAD_REGEN * dt);
        this.updateDog(dt);
        this.spawn();
        this.collide();
        this.cleanup();
    }
  }

  private clearRun(): void {
    this.obstacles = [];
    this.boneList = [];
    this.bones = 0;
    this.caughtTime = 0;
    this.lead = 1;
    Object.assign(this.dog, { y: GROUND, vy: 0, grounded: true, jumps: 0, invulnerable: 0, squash: 0 });
  }

  private updateDog(dt: number): void {
    const d = this.dog;
    d.invulnerable = Math.max(0, d.invulnerable - dt);
    d.squash = Math.max(0, d.squash - dt * 5);

    if (!d.grounded) {
      d.vy += GRAVITY * dt;
      d.y += d.vy * dt;
      if (d.y >= GROUND && d.vy >= 0) {
        d.y = GROUND;
        d.vy = 0;
        d.grounded = true;
        d.jumps = 0;
        d.squash = 1;
        this.puff(this.scroll, GROUND, 6);
      }
    }

    if (d.grounded && this.speed > 0) {
      d.phase += dt * (this.speed / 22);
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        this.dustTimer = 0.09;
        this.puff(this.scroll - 24, GROUND, 1);
      }
    }
  }

  private spawn(): void {
    while (this.nextSpawn < this.scroll + this.viewW + 200) {
      const x = this.nextSpawn;
      const m = this.meters;
      const pool: ObstacleKind[] =
        m < 120 ? ['cone', 'hydrant'] : m < 350 ? ['cone', 'hydrant', 'bin'] : ['cone', 'hydrant', 'bin', 'fence', 'fence'];
      const kind = pool[Math.floor(Math.random() * pool.length)];
      const [w, h] = SIZES[kind];
      this.obstacles.push({ kind, x, w, h, hit: false });

      // Always wider than a full jump covers at this speed, so every gap is landable.
      const gap = this.speed * (0.95 + Math.random() * 0.9) + 240;
      const r = Math.random();
      if (r < 0.4) {
        // An arc of bones that traces a jump over the obstacle.
        for (let i = -2; i <= 2; i++) {
          const t = i / 2.6;
          this.addBone(x + w / 2 + i * 46, GROUND - 50 - 110 * (1 - t * t));
        }
      } else if (r < 0.75) {
        // A row in the gap: low ones to grab running, high ones need a double jump.
        const high = m > 80 && Math.random() < 0.3;
        const n = 3 + Math.floor(Math.random() * 3);
        const start = x + w + gap * 0.3;
        for (let i = 0; i < n; i++) this.addBone(start + i * 46, high ? GROUND - 240 : GROUND - 30);
      }
      this.nextSpawn = x + w + gap;
    }
  }

  private addBone(x: number, y: number): void {
    this.boneList.push({ x, y, phase: Math.random() * Math.PI * 2 });
  }

  private collide(): void {
    const d = this.dog;
    const left = this.scroll - 28;
    const right = this.scroll + 36;
    const top = d.y - 46;
    const bottom = d.y - 4;

    for (const o of this.obstacles) {
      if (o.hit || d.invulnerable > 0) continue;
      if (right > o.x + 5 && left < o.x + o.w - 5 && bottom > GROUND - o.h + 6) {
        o.hit = true;
        this.hit();
        if (this.state !== 'playing') return;
      }
    }

    this.boneList = this.boneList.filter((b) => {
      const by = b.y + Math.sin(this.time * 4 + b.phase) * 4;
      if (Math.abs(b.x - (this.scroll + 6)) < 42 && by > top - 22 && by < bottom + 18) {
        this.bones++;
        this.sound.bone();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          this.particles.push({ kind: 'spark', x: b.x, y: by, vx: Math.cos(a) * 160, vy: Math.sin(a) * 160, life: 0.4, max: 0.4, size: 4, color: '#ffd84a' });
        }
        this.particles.push({ kind: 'text', x: b.x, y: by - 20, vx: 40, vy: -90, life: 0.8, max: 0.8, size: 26, color: '#fff', text: `+${BONE_POINTS}` });
        return false;
      }
      return true;
    });
  }

  private hit(): void {
    const d = this.dog;
    this.lead -= LEAD_HIT;
    this.speed *= 0.8;
    this.sound.bump();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI * Math.random();
      this.particles.push({ kind: 'spark', x: this.scroll + 30, y: d.y - 30, vx: Math.cos(a) * 220, vy: Math.sin(a) * 220, life: 0.5, max: 0.5, size: 5, color: i % 2 ? '#ffffff' : '#ffd84a' });
    }

    if (this.lead <= 0) {
      this.lead = 0;
      this.state = 'caught';
      this.caughtTime = 0;
      this.sound.caught();
      return;
    }
    d.invulnerable = INVULNERABLE;
    // A little stumble hop.
    d.vy = -380;
    d.grounded = false;
    d.jumps = 1;
  }

  private cleanup(): void {
    const behind = this.scroll - this.dogX - 150;
    this.obstacles = this.obstacles.filter((o) => o.x + o.w > behind);
    this.boneList = this.boneList.filter((b) => b.x > behind);
  }

  private puff(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++) {
      this.particles.push({
        kind: 'dust',
        x: x + (Math.random() - 0.5) * 20,
        y: y - Math.random() * 6,
        vx: -40 - Math.random() * 60,
        vy: -20 - Math.random() * 40,
        life: 0.45,
        max: 0.45,
        size: 5 + Math.random() * 5,
        color: 'rgba(170, 155, 135, 1)',
      });
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'spark') p.vy += 500 * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }
}

// Solves levels: a search through space and time against the real watcher code.
// Stricter than the game (no grace period before being spotted), so a level
// it can solve can be beaten in the game. Used by `npm run check` and to
// test the endless random levels before they're played.
import { DOG_R, Level, MOVE_SCALE, Watcher } from './game';
import type { LevelDef } from './levels';

const STEP = 0.34 / MOVE_SCALE; // seconds per tile at the dog's speed, with a little to spare
const MAX_TIME = 150;
const STILL_STEPS = Math.ceil(0.5 / STEP); // steps standing still to become a plant
// Metal crates (M), box stacks (X) and switches change as the dog plays, so they are part of each
// state: where the crates are, which stacks are knocked over, and which switches have been pressed
// (sw: 1 for the wooden doors' switch K, 2 for the metal exit's switch L).
export type State = {
  c: number;
  r: number;
  plant: boolean;
  still: number;
  crates: string[];
  broken: string[];
  sw: number;
  prev: State | null;
  t: number;
};

/**
 * Find a way to the exit, or null. `maxStates` and `maxTime` give up early (returning null) when
 * the search gets too big or too long, so the game can test random levels quickly.
 */
export function solve(def: LevelDef, allowPlant: boolean, maxStates = Infinity, maxTime = MAX_TIME): State | null {
  // Standing still only matters for turning into a plant.
  const plants = allowPlant && def.map.some((row) => row.includes('p'));
  const level = new Level(def);
  const watchers = level.def.watchers.map((w, i) => new Watcher(w, i));
  const beamCache = new Map<string, ReturnType<Level['beams']>>();
  // Knocked-over stacks aren't in the key: of two states that differ only there, the one with
  // fewer stacks down is kept (more places to hide). That can miss a few solutions, but every
  // solution it finds is real, so a level that passes can still be beaten.
  const key = (s: State) => `${s.c},${s.r},${s.plant ? 1 : 0},${s.still},${s.sw}|${s.crates.join(';')}`;
  const crates0: string[] = [];
  const stacks0: string[] = [];
  const doors0: string[] = [];
  const metal0: string[] = [];
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      if (level.at(c, r) === 'M') crates0.push(`${c},${r}`);
      if (level.at(c, r) === 'X') stacks0.push(`${c},${r}`);
      if (level.at(c, r) === 'D') doors0.push(`${c},${r}`);
      if (level.at(c, r) === 'F') metal0.push(`${c},${r}`);
    }
  }
  const set = (k: string, t: string) => {
    const [c, r] = k.split(',').map(Number);
    level.tiles[r][c] = t;
  };
  // Every tile a crate has been on in any state, to clear before placing this state's crates.
  const crateTiles = new Set(crates0);
  /** Put the level's tiles the way they are in this state. */
  const apply = (crates: string[], broken: string[], sw: number) => {
    for (const k of doors0) set(k, sw & 1 ? 'd' : 'D');
    for (const k of metal0) set(k, sw & 2 ? 'E' : 'F');
    for (const k of crateTiles) set(k, '.');
    for (const k of crates) crateTiles.add(k);
    for (const k of stacks0) set(k, 'X');
    for (const k of broken) set(k, '.');
    for (const k of crates) set(k, 'M');
  };
  let layer: State[] = [
    { c: Math.floor(level.start.x), r: Math.floor(level.start.y), plant: false, still: 0, crates: crates0, broken: [], sw: 0, prev: null, t: 0 },
  ];

  const seen = (x: number, y: number) => watchers.some((w) => w.inView(level, x, y) || Math.hypot(w.x - x, w.y - y) < 0.65);

  for (let t = 0; t < maxTime; t += STEP) {
    // Watcher positions at the middle and end of this step.
    const sub = 5;
    const frames: { x: number; y: number; face: number }[][] = [];
    for (let i = 0; i < sub; i++) {
      for (const w of watchers) w.update(STEP / sub);
      frames.push(watchers.map((w) => ({ x: w.x, y: w.y, face: w.face })));
    }
    const at = (f: number) => {
      frames[f].forEach((p, i) => Object.assign(watchers[i], p));
    };

    const next = new Map<string, State>();
    for (const s of layer) {
      const moves: [number, number][] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dc, dr] of moves) {
        const c = s.c + dc;
        const r = s.r + dr;
        apply(s.crates, s.broken, s.sw);
        const tile = level.at(c, r);
        let crates = s.crates;
        let broken = s.broken;
        if (tile === 'M') {
          // Push the crate one tile on, if there's room.
          if (level.crateLocked(c, r) || !level.crateCanEnter(c + dc, r + dr)) continue;
          crates = s.crates.map((k) => (k === `${c},${r}` ? `${c + dc},${r + dr}` : k)).sort();
        } else if (tile === 'X') {
          broken = [...s.broken, `${c},${r}`].sort();
        } else if (level.solid(c, r)) continue;
        // Stepping on a switch opens its doors (from the start of the step: stricter).
        const sw = s.sw | (tile === 'K' ? 1 : 0) | (tile === 'L' ? 2 : 0);
        apply(crates, broken, sw);
        const beamKey = `${crates.join(';')}|${broken.join(';')}|${sw}`;
        let beams = beamCache.get(beamKey);
        if (!beams) {
          beams = level.beams();
          beamCache.set(beamKey, beams);
        }
        const moving = dc !== 0 || dr !== 0;
        const plant = s.plant || (allowPlant && tile === 'p');
        const still = moving || !plants ? 0 : Math.min(STILL_STEPS, s.still + 1);
        const isPlant = plant && !moving && s.still >= STILL_STEPS; // already a plant for this whole step
        let ok = true;
        for (let f = 0; f < sub && ok; f++) {
          at(f);
          const k = (f + 1) / sub;
          const x = s.c + 0.5 + dc * k;
          const y = s.r + 0.5 + dr * k;
          const hidden = level.tileAt(x, y) === 'H';
          if (!hidden && !isPlant && seen(x, y)) ok = false;
          if (level.laserAt(x, y, DOG_R * 0.8, beams)) ok = false;
        }
        at(sub - 1);
        if (!ok) continue;
        const ns: State = { c, r, plant, still, crates, broken, sw, prev: s, t: t + STEP };
        if (tile === 'E') return ns;
        const old = next.get(key(ns));
        if (!old || ns.broken.length < old.broken.length) next.set(key(ns), ns);
      }
    }
    layer = [...next.values()];
    if (layer.length === 0 || layer.length > maxStates) return null;
  }
  return null;
}

/**
 * Standing still at the start must always be safe, so the player has time to
 * look and plan. Checks a ring around the dog (a bit wider than the dog) over
 * two minutes of watcher movement. Returns the first time the start is seen.
 */
export function startSeenAt(def: LevelDef, seconds = 120): number | null {
  const level = new Level(def);
  const watchers = level.def.watchers.map((w, i) => new Watcher(w, i));
  const { x, y } = level.start;
  if (level.laserAt(x, y, DOG_R)) return 0;
  const pts: [number, number][] = [[x, y]];
  for (let a = 0; a < 8; a++) pts.push([x + Math.cos((a * Math.PI) / 4) * 0.45, y + Math.sin((a * Math.PI) / 4) * 0.45]);
  const dt = 1 / 30;
  for (let t = 0; t < seconds; t += dt) {
    for (const w of watchers) {
      w.update(dt);
      if (Math.hypot(w.x - x, w.y - y) < 1.2) return t;
      if (pts.some(([px, py]) => w.inView(level, px, py))) return t;
    }
  }
  return null;
}

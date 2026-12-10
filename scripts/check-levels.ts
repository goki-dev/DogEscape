// Checks every level can be beaten: a search through space and time against
// the real watcher code. Stricter than the game (no grace period before
// being spotted), so a level that passes here can be beaten in the game.
// Run: npm run check
import { Level, Watcher } from '../src/game';
import { LEVELS } from '../src/levels';

const STEP = 0.34; // seconds per tile at the dog's speed (3 tiles per second)
const MAX_TIME = 90;
const STILL_STEPS = Math.ceil(0.5 / STEP); // steps standing still to become a plant
const SOLID = new Set(['#', ' ', 'B', 'C', 'T', 'P']);

type State = { c: number; r: number; plant: boolean; still: number; prev: State | null; t: number };

function solve(index: number, allowPlant: boolean): State | null {
  const level = new Level(LEVELS[index]);
  const watchers = level.def.watchers.map((w, i) => new Watcher(w, i));
  const key = (s: State) => `${s.c},${s.r},${s.plant ? 1 : 0},${s.still}`;
  let layer: State[] = [
    { c: Math.floor(level.start.x), r: Math.floor(level.start.y), plant: false, still: 0, prev: null, t: 0 },
  ];

  const seen = (x: number, y: number) => watchers.some((w) => w.inView(level, x, y) || Math.hypot(w.x - x, w.y - y) < 0.65);

  for (let t = 0; t < MAX_TIME; t += STEP) {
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
        const tile = level.at(c, r);
        if (SOLID.has(tile)) continue;
        const moving = dc !== 0 || dr !== 0;
        const plant = s.plant || (allowPlant && tile === 'p');
        const still = moving ? 0 : Math.min(STILL_STEPS, s.still + 1);
        const isPlant = plant && !moving && s.still >= STILL_STEPS; // already a plant for this whole step
        let ok = true;
        for (let f = 0; f < sub && ok; f++) {
          at(f);
          const k = (f + 1) / sub;
          const x = s.c + 0.5 + dc * k;
          const y = s.r + 0.5 + dr * k;
          const hidden = level.tileAt(x, y) === 'H';
          if (!hidden && !isPlant && seen(x, y)) ok = false;
        }
        at(sub - 1);
        if (!ok) continue;
        const ns: State = { c, r, plant, still, prev: s, t: t + STEP };
        if (tile === 'E') return ns;
        next.set(key(ns), ns);
      }
    }
    layer = [...next.values()];
    if (layer.length === 0) return null;
  }
  return null;
}

/**
 * Standing still at the start must always be safe, so the player has time to
 * look and plan. Checks a ring around the dog (a bit wider than the dog) over
 * two minutes of watcher movement. Returns the first time the start is seen.
 */
function startSeenAt(index: number): number | null {
  const level = new Level(LEVELS[index]);
  const watchers = level.def.watchers.map((w, i) => new Watcher(w, i));
  const { x, y } = level.start;
  const pts: [number, number][] = [[x, y]];
  for (let a = 0; a < 8; a++) pts.push([x + Math.cos((a * Math.PI) / 4) * 0.45, y + Math.sin((a * Math.PI) / 4) * 0.45]);
  const dt = 1 / 30;
  for (let t = 0; t < 120; t += dt) {
    for (const w of watchers) {
      w.update(dt);
      if (Math.hypot(w.x - x, w.y - y) < 1.2) return t;
      if (pts.some(([px, py]) => w.inView(level, px, py))) return t;
    }
  }
  return null;
}

let failed = false;
LEVELS.forEach((def, i) => {
  const usesPlant = def.map.some((row) => row.includes('p'));
  const win = solve(i, true);
  const line = `${String(i + 1).padStart(2)}. ${def.name.padEnd(18)} `;
  if (!win) {
    failed = true;
    console.log(line + 'NOT BEATABLE');
    return;
  }
  const seenAt = startSeenAt(i);
  if (seenAt !== null) {
    failed = true;
    console.log(line + `START NOT SAFE (seen after ${seenAt.toFixed(1)} s)`);
    return;
  }
  let note = `beatable in ${win.t.toFixed(1)} s`;
  if (usesPlant) note += solve(i, false) ? ' (also without the plant)' : ' (needs the plant)';
  console.log(line + note);
});
process.exit(failed ? 1 : 0);

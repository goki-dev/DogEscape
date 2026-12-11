/**
 * Endless levels: after the hand-made ones, every level is a new random house.
 *
 * A level number always makes the same house (the random numbers are seeded by it),
 * so restarting or coming back gives the same layout. Each house is tested with the
 * solver before it's played: it must be beatable, and the start spot must be safe.
 * Houses get bigger and trickier the further you go.
 */
import { LEVELS, type LevelDef, type WatcherDef } from './levels';
import { solve, startSeenAt } from './solver';

const COLS = 13;
const cache = new Map<number, LevelDef>();

/** The level with this number (0-based): hand-made first, then endless random ones. */
export function levelDef(index: number): LevelDef {
  if (index < LEVELS.length) return LEVELS[Math.max(0, index)];
  let def = cache.get(index);
  if (!def) {
    def = generate(index);
    cache.set(index, def);
  }
  return def;
}

/** Is this level ready to play without waiting? */
export function levelReady(index: number): boolean {
  return index < LEVELS.length || cache.has(index);
}

/** Keep a level made somewhere else (the background worker). */
export function rememberLevel(index: number, def: LevelDef): void {
  if (!cache.has(index)) cache.set(index, def);
}

/** Small, fast, seeded random numbers (mulberry32). */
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

function generate(index: number): LevelDef {
  const depth = index - LEVELS.length; // 0 for the first endless level
  // Keep it quick (this runs when the level starts): if good houses are slow to find,
  // try smaller, simpler ones.
  const t0 = performance.now();
  for (let attempt = 0; attempt < 80; attempt++) {
    const spent = performance.now() - t0;
    if (spent > 2500) break;
    // If it's slow going, try a less crowded house (the grown-ups stay just as quick).
    const d = spent < 500 ? depth : spent < 1300 ? Math.floor(depth * 0.6) : Math.floor(depth * 0.3);
    const def = build(seeded(index * 7919 + attempt * 104729 + 17), d, index, depth);
    if (startSeenAt(def, 40) !== null) continue;
    if (!solve(def, true, 2000, 50)) continue;
    return def;
  }
  // Still nothing: a calm house, with quick grown-ups all the same.
  for (let attempt = 0; attempt < 40; attempt++) {
    const def = build(seeded(index * 31 + attempt * 7 + 5), 0, index, depth);
    if (startSeenAt(def, 40) === null && solve(def, true, 2000, 50)) return def;
  }
  // Very unlikely: replay a hand-made level from the second half instead.
  const base = LEVELS[LEVELS.length / 2 + (index % (LEVELS.length / 2))];
  return { ...base, name: `${base.name} again` };
}

const ADJ = ['Sneaky', 'Busy', 'Tricky', 'Sleepy', 'Noisy', 'Messy', 'Twisty', 'Sunny', 'Spooky', 'Cosy', 'Bouncy', 'Secret'];
const ROOM = ['kitchen', 'hallway', 'attic', 'basement', 'playroom', 'garage', 'den', 'library', 'workshop', 'nursery', 'cellar', 'studio'];

type Trap = 'look' | 'spin' | 'patrol' | 'laser' | 'stacks';

/**
 * One random house. `depth` (levels past the hand-made ones) sets how many traps;
 * `pace` sets how quick the grown-ups are. Both creep up a little every level.
 */
function build(rand: () => number, depth: number, index: number, paceDepth = depth): LevelDef {
  const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];

  // Rooms from top (the exit) to bottom (the start). The house grows slowly: two rooms, then
  // three from level 29 (more would make the house too small to see on a tablet, and the camera
  // would pull back far enough to show the edge of the garden). Rooms start short and only
  // gradually get taller; after that the rooms fill up with more traps instead.
  const traps = depth >= 8 ? 3 : 2;
  const tall = Math.min(0.5, depth * 0.025);
  const heights = Array.from({ length: traps }, () => (rand() < tall ? 4 : 3));
  const rows: string[][] = [];
  const wallRow = () => Array.from({ length: COLS }, () => '#');
  const roomRow = () => Array.from({ length: COLS }, (_, c) => (c === 0 || c === COLS - 1 ? '#' : '.'));
  const exitAt = int(2, 8);
  rows.push(wallRow());
  for (let c = exitAt; c < exitAt + 3; c++) rows[0][c] = 'E';
  const rooms: { top: number; bot: number; doorRow: number; door: number }[] = [];
  let doorAbove = exitAt;
  for (const h of heights) {
    const top = rows.length;
    for (let i = 0; i < h; i++) rows.push(roomRow());
    rooms.push({ top, bot: rows.length - 1, doorRow: top - 1, door: doorAbove });
    // The wall below, with a 3-wide doorway somewhere else than the one above.
    const w = wallRow();
    let d = int(1, 9);
    if (Math.abs(d - doorAbove) < 2) d = d <= 5 ? d + 4 : d - 4;
    for (let c = d; c < d + 3; c++) w[c] = '.';
    rows.push(w);
    doorAbove = d;
  }
  // The start room: two rows, safe and calm.
  const startTop = rows.length;
  rows.push(roomRow(), roomRow());
  rows.push(wallRow());

  const reserved = new Set<string>();
  const key = (c: number, r: number) => `${c},${r}`;
  const free = (c: number, r: number) => rows[r]?.[c] === '.' && !reserved.has(key(c, r)) && !isWallRow(rows[r]);
  const isWallRow = (row: string[] | undefined) => !!row && row.filter((t) => t === '#').length > 6;
  // Tiles just inside a doorway stay clear, so furniture never blocks the way.
  const nearDoor = (c: number, r: number) =>
    [-1, 1].some((dr) => isWallRow(rows[r + dr]) && ['.', 'X', 'E', 'D', 'F'].includes(rows[r + dr][c]));
  const freeSpot = (top: number, bot: number, cols: [number, number] = [1, 11]): [number, number] | null => {
    for (let i = 0; i < 40; i++) {
      const c = int(cols[0], cols[1]);
      const r = int(top, bot);
      if (free(c, r) && !nearDoor(c, r)) return [c, r];
    }
    return null;
  };

  const watchers: WatcherDef[] = [];
  const kinds: Trap[] = ['look', 'spin', 'patrol', 'laser', 'stacks'];
  let lasers = 0;
  /** Put one trap in a room. False if it doesn't fit (nothing is changed then). */
  const place = (trap: Trap, room: (typeof rooms)[number], i: number, used: Set<Trap>): boolean => {
    const { top, bot } = room;
    const h = bot - top + 1;
    const range = 4 + Math.min(2, depth * 0.1) + rand();
    const rowFree = (r: number) => Array.from({ length: COLS - 2 }, (_, k) => k + 1).every((c) => free(c, r));
    if (trap === 'laser') {
      // A beam along the room's top row, right under the doorway out, and a crate below it to push up.
      if (h < 3 || lasers >= (depth >= 10 ? 3 : 2) || !rowFree(top)) return false;
      const left = rand() < 0.5;
      const cc = left ? int(1, 4) : int(8, 11);
      if (!free(cc, top + 1) || !free(cc, top + 2) || nearDoor(cc, top + 2)) return false;
      lasers++;
      rows[top][left ? 0 : COLS - 1] = left ? '>' : '<';
      rows[top + 1][cc] = 'M';
      for (let c = 1; c < COLS - 1; c++) reserved.add(key(c, top));
      reserved.add(key(cc, top + 1));
      reserved.add(key(cc, top + 2));
      return true;
    }
    if (trap === 'look') {
      const left = rand() < 0.5;
      const c = left ? 1 : 11;
      const r = int(top + (h > 3 ? 1 : 0), bot);
      if (!free(c, r) || nearDoor(c, r)) return false;
      reserved.add(key(c, r));
      const away = r - top < bot - r ? 90 : -90; // towards the nearer wall
      watchers.push({
        at: [c, r],
        looks: [
          { angle: left ? 0 : 180, hold: 1.5 + rand() },
          { angle: left ? away : 180 + (away > 0 ? -90 : 90), hold: 1.5 + rand() },
        ],
        turnSpeed: 80 + int(0, 40),
        range,
      });
      return true;
    }
    if (trap === 'spin') {
      const spot = freeSpot(top + 1, Math.max(top + 1, bot - 1), [4, 8]);
      if (!spot) return false;
      reserved.add(key(...spot));
      watchers.push({ at: spot, spin: (rand() < 0.5 ? -1 : 1) * (35 + int(0, 25)), range: range - 0.5, fov: 60 + int(0, 10) });
      const hide = freeSpot(top, bot);
      if (hide) rows[hide[1]][hide[0]] = 'H';
      return true;
    }
    if (trap === 'patrol') {
      const r = int(top + (h > 3 ? 1 : 0), bot);
      if (!rowFree(r)) return false;
      for (let c = 1; c < COLS - 1; c++) reserved.add(key(c, r));
      const left = rand() < 0.5;
      watchers.push({ at: [left ? 1 : 11, r], path: [[left ? 1 : 11, r], [left ? 11 : 1, r]], wait: 0.8 + rand() * 0.7, range: range - 0.5 });
      const hide = freeSpot(top, bot);
      if (hide) rows[hide[1]][hide[0]] = 'H';
      return true;
    }
    // Stacks: boxes piled in the doorway up, and a few more inside to hide behind.
    if (i === 0) return false;
    const wr = room.doorRow;
    for (let c = room.door; c < room.door + 3; c++) if (rows[wr][c] === '.') rows[wr][c] = 'X';
    for (let n = int(2, 4); n > 0; n--) {
      const s = freeSpot(top, bot);
      if (s) rows[s[1]][s[0]] = 'X';
    }
    if (depth >= 2 && !used.has('look')) {
      const left = rand() < 0.5;
      const r = int(top, bot);
      if (free(left ? 1 : 11, r)) watchers.push({ at: [left ? 1 : 11, r], face: left ? 0 : 180, range: range - 0.5 });
    }
    return true;
  };

  rooms.forEach((room, i) => {
    // Later on, some rooms get two traps.
    // More and more rooms get two traps.
    const count = depth >= 3 && rand() < Math.min(0.75, 0.1 + depth * 0.04) ? 2 : 1;
    const used = new Set<Trap>();
    for (let k = 0; k < count; k++) {
      // Try a few kinds until one fits in this room.
      for (let tries = 0; tries < 8; tries++) {
        const trap = pick(kinds);
        if (used.has(trap)) continue;
        if (place(trap, room, i, used)) {
          used.add(trap);
          break;
        }
      }
    }
  });

  // A locked wooden door between two rooms, opened by a yellow button in the room below it
  // (so the dog has to hunt for the button before it can go on).
  if (rand() < 0.5) {
    const options = rooms.map((_, i) => i).filter((i) => i >= 1 && [0, 1, 2].every((k) => rows[rooms[i].doorRow][rooms[i].door + k] === '.'));
    if (options.length) {
      const room = rooms[pick(options)];
      const k = freeSpot(room.top, room.bot);
      if (k) {
        for (let c = room.door; c < room.door + 3; c++) rows[room.doorRow][c] = 'D';
        rows[k[1]][k[0]] = 'K';
        reserved.add(key(...k));
      }
    }
  }
  // A metal exit door, opened by a red button somewhere below the exit room.
  if (rand() < 0.4) {
    const room = rooms[int(1, rooms.length - 1)];
    const l = freeSpot(room.top, room.bot) ?? freeSpot(startTop, startTop + 1);
    if (l) {
      for (let c = exitAt; c < exitAt + 3; c++) rows[0][c] = 'F';
      rows[l[1]][l[0]] = 'L';
      reserved.add(key(...l));
    }
  }

  // The start, a disguise sometimes, then furniture and clutter.
  const sc = int(2, 10);
  rows[startTop + 1][sc] = 'S';
  reserved.add(key(sc, startTop + 1));
  if (depth >= 3 && rand() < 0.4) {
    const p = freeSpot(startTop, startTop + 1);
    if (p) rows[p[1]][p[0]] = 'p';
  }
  for (const [c, r, t] of [
    [1, 1, 'B'],
    [11, 1, 'B'],
    [1, startTop + 1, pick(['C', 'P', 'T'])],
    [11, startTop + 1, pick(['C', 'P', 'T'])],
  ] as [number, number, string][]) {
    if (free(c, r) && !nearDoor(c, r) && rand() < 0.75) rows[r][c] = t;
  }
  for (let n = int(3, 6); n > 0; n--) {
    const s = freeSpot(1, startTop + 1);
    if (s) rows[s[1]][s[0]] = rand() < 0.6 ? 'o' : 'x';
  }

  // Quicker grown-ups every level: they walk, turn and spin faster (up to 1.6 times as fast).
  const pace = 1 + Math.min(0.6, paceDepth * 0.025);
  for (const w of watchers) {
    if (w.path) {
      w.speed = 1.3 * pace;
      w.wait = (w.wait ?? 1) / pace;
    }
    if (w.spin) w.spin *= pace;
    if (w.looks) w.turnSpeed = (w.turnSpeed ?? 180) * pace;
  }

  const map = rows.map((r) => r.join(''));
  const hasLaser = map.some((r) => /[<>]/.test(r));
  const hasStacks = map.some((r) => r.includes('X'));
  const hasDoor = map.some((r) => r.includes('D'));
  const hasMetal = map[0].includes('F');
  const hint = hasMetal
    ? 'A surprise house! Find the red button to open the metal door.'
    : hasDoor
      ? 'A surprise house! Find the yellow button to open the wooden door.'
      : hasLaser
        ? 'A surprise house! Watch out for lasers.'
        : hasStacks
          ? 'A surprise house! Boxes everywhere.'
          : 'A surprise house! Sneak to the door.';
  return { name: `${pick(ADJ)} ${pick(ROOM)} #${index + 1}`, hint, map, watchers };
}

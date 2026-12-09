/**
 * Level data. Each level is a top-down tile map plus a list of watchers.
 *
 * Map legend (one character per tile, every row the same length):
 *   #  wall                 .  floor              E  exit gate (on the outer wall)
 *   S  dog start            r  rug (decoration)
 *   B  bookshelf: tall, blocks walking and sight
 *   C  sofa, T  table, P  potted plant: low, block walking but not sight
 *   H  hiding basket: walk in and nobody can see you
 *   p  plant disguise pickup: then stand still to become a plant
 *
 * Watcher coordinates are tile columns and rows (the watcher stands in the
 * middle of that tile). Angles are degrees: 0 right, 90 down, -90 up, 180 left.
 * Turns between `looks` go through the numbers in between, so [0, -180]
 * sweeps over the top and [0, 180] sweeps over the bottom.
 */

export interface Look {
  angle: number;
  hold: number; // seconds to keep looking there
}

export interface WatcherDef {
  at: [number, number];
  face?: number; // standing still, looking one way
  looks?: Look[]; // standing still, looking around in a loop
  spin?: number; // standing still, turning round at this many degrees per second
  path?: [number, number][]; // walking back and forth between these points
  wait?: number; // seconds to stop at each end of the path
  speed?: number; // tiles per second when walking
  turnSpeed?: number; // degrees per second
  range?: number; // how far they can see, in tiles
  fov?: number; // width of the view cone, in degrees
}

export interface LevelDef {
  name: string;
  hint?: string;
  map: string[];
  watchers: WatcherDef[];
}

export const LEVELS: LevelDef[] = [
  {
    name: 'The gate is open',
    hint: 'Drag anywhere to move. Run to the gate!',
    map: [
      '#######E#######',
      '#BB.......P..B#',
      '#.............#',
      '#.....r.......#',
      '######..#######',
      '#......C......#',
      '#.............#',
      '#P.....S.....P#',
      '###############',
    ],
    watchers: [],
  },
  {
    name: 'Reading time',
    hint: "Stay out of the light. If someone sees you, you're caught!",
    map: [
      '#######E#######',
      '#B...........B#',
      '#.............#',
      '###..##########',
      '#.........T...#',
      '#.............#',
      '#.............#',
      '###..##########',
      '#.............#',
      '#P.....S.....P#',
      '###############',
    ],
    watchers: [{ at: [12, 5], face: 180, range: 5.5 }],
  },
  {
    name: 'Look both ways',
    hint: 'Watch where they look. Move when they look away.',
    map: [
      '#######E#######',
      '#P...........P#',
      '#.....r.......#',
      '##########..###',
      '#.............#',
      '#.............#',
      '#.............#',
      '###..##########',
      '#.............#',
      '#B.....S.....B#',
      '###############',
    ],
    watchers: [
      {
        at: [7, 5],
        looks: [
          { angle: 0, hold: 1.6 },
          { angle: -180, hold: 1.6 },
        ],
        turnSpeed: 90,
        range: 6.5,
      },
    ],
  },
  {
    name: 'Round and round',
    hint: 'Hop into a basket to hide. Nobody can see you in there.',
    map: [
      '#######E#######',
      '#.............#',
      '#B....r......B#',
      '###########..##',
      '#.........H...#',
      '#.............#',
      '#.............#',
      '#...H.........#',
      '##..###########',
      '#.............#',
      '#C.....S.....C#',
      '###############',
    ],
    watchers: [{ at: [7, 5], spin: 60, range: 8 }],
  },
  {
    name: 'Hallway patrol',
    hint: 'Sneak along behind them, and hide when they turn round.',
    map: [
      '#######E#######',
      '#.............#',
      '#B.....P.....B#',
      '#..############',
      '#...H.........#',
      '#.............#',
      '#.........H...#',
      '#######.#######',
      '#.............#',
      '#......S......#',
      '###############',
    ],
    watchers: [
      {
        at: [2, 5],
        path: [
          [2, 5],
          [12, 5],
        ],
        wait: 1.2,
        range: 6,
      },
    ],
  },
  {
    name: 'Pot luck',
    hint: "Grab the little plant. Stand still and you'll turn into one!",
    map: [
      '#######E#######',
      '#B...........B#',
      '#######.#######',
      '#.............#',
      '#.............#',
      '#.............#',
      '#.............#',
      '#.............#',
      '#######.#######',
      '#.....p.......#',
      '#C.....S.....C#',
      '###############',
    ],
    watchers: [
      { at: [3, 5], spin: 75, range: 7, fov: 70 },
      { at: [11, 5], spin: -75, range: 7, fov: 70 },
    ],
  },
  {
    name: 'Garden party',
    hint: 'No baskets here. Move when nobody is looking, and freeze when they are.',
    map: [
      '#######E#######',
      '#P....r......P#',
      '#.....r.......#',
      '###########..##',
      '#.............#',
      '#.............#',
      '#.............#',
      '#.............#',
      '#.............#',
      '##..###########',
      '#.p...........#',
      '#C.....S.....T#',
      '###############',
    ],
    watchers: [
      { at: [4, 4], spin: 90, range: 6, fov: 70 },
      {
        at: [3, 7],
        path: [
          [3, 7],
          [11, 7],
        ],
        wait: 0.8,
        range: 5,
      },
      {
        at: [12, 5],
        looks: [
          { angle: 180, hold: 1.2 },
          { angle: 90, hold: 1.2 },
        ],
        turnSpeed: 120,
        range: 7,
      },
    ],
  },
];

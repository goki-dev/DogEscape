/**
 * Level data. Each level is a top-down tile map plus a list of watchers.
 *
 * Map legend (one character per tile, every row the same length):
 *   #  wall                 .  floor              E  exit door (on the outer wall; EE is a double door)
 *   S  dog start            r  rug (decoration)
 *   B  bookshelf: tall, blocks walking and sight
 *   C  sofa, T  table, P  potted plant: low, block walking but not sight
 *   H  hiding cabinet: walk in and nobody can see you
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
    name: 'The door is open',
    hint: 'Drag to move. Go to the green door!',
    map: [
      '####EE#####',
      '#B.......P#',
      '#....r....#',
      '####...####',
      '#.........#',
      '#P...S...C#',
      '###########',
    ],
    watchers: [],
  },
  {
    name: 'Reading time',
    hint: "Stay out of the light. Don't let anyone see you!",
    map: [
      '####EE#####',
      '#B.......B#',
      '##..#######',
      '#.........#',
      '#.........#',
      '##..#######',
      '#P...S...P#',
      '###########',
    ],
    watchers: [{ at: [9, 3], face: 180, range: 4.5 }],
  },
  {
    name: 'Look both ways',
    hint: 'Wait until they look away, then go!',
    map: [
      '####EE#####',
      '#P.......P#',
      '#######..##',
      '#.........#',
      '#.........#',
      '#.........#',
      '##..#######',
      '#B...S...B#',
      '###########',
    ],
    watchers: [
      {
        at: [5, 4],
        looks: [
          { angle: 0, hold: 2 },
          { angle: -180, hold: 2 },
        ],
        turnSpeed: 80,
        range: 5,
      },
    ],
  },
  {
    name: 'Round and round',
    hint: 'Hide in a cabinet. Nobody can see you in there!',
    map: [
      '####EE#####',
      '#B.......B#',
      '#######..##',
      '#......H..#',
      '#.........#',
      '#.H.......#',
      '##..#######',
      '#C...S...C#',
      '###########',
    ],
    watchers: [{ at: [5, 4], spin: 45, range: 6 }],
  },
  {
    name: 'Hallway patrol',
    hint: 'Follow behind them. Hide when they turn round!',
    map: [
      '####EE#####',
      '#B...P...B#',
      '#..########',
      '#...H.....#',
      '#.........#',
      '#......H..#',
      '####..#####',
      '#P...S...P#',
      '###########',
    ],
    watchers: [
      {
        at: [1, 4],
        path: [
          [1, 4],
          [9, 4],
        ],
        wait: 1.5,
        range: 5,
      },
    ],
  },
  {
    name: 'Pot luck',
    hint: 'Grab the little plant. Then stand still to turn into a plant!',
    map: [
      '####EE#####',
      '#B.......B#',
      '####..#####',
      '#.........#',
      '#.........#',
      '#.........#',
      '#.........#',
      '####..#####',
      '#..p.S...C#',
      '###########',
    ],
    watchers: [
      { at: [2, 5], spin: 60, range: 5, fov: 70 },
      { at: [8, 5], spin: -60, range: 5, fov: 70 },
    ],
  },
  {
    name: 'Garden party',
    hint: 'Walk when nobody is looking. Stand still when they are!',
    map: [
      '####EE#####',
      '#P..r....P#',
      '#######..##',
      '#.........#',
      '#.........#',
      '#.........#',
      '#.........#',
      '##..#######',
      '#.p..S...T#',
      '###########',
    ],
    watchers: [
      { at: [3, 3], spin: 70, range: 5, fov: 70 },
      {
        at: [2, 5],
        path: [
          [2, 5],
          [8, 5],
        ],
        wait: 1,
        range: 4,
      },
      {
        at: [9, 4],
        looks: [
          { angle: 180, hold: 1.5 },
          { angle: 90, hold: 1.5 },
        ],
        turnSpeed: 100,
        range: 5,
      },
    ],
  },
];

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
 *   o  a loose toy, x  a loose travel box: just clutter, knocked about by anyone walking into it
 *   X  a tall stack of moving boxes: hides you, and topples over when the dog runs into it
 *   M  a heavy metal crate: lean on it to push it one tile; it stops laser beams
 *   > < v ^  a laser in the wall, shining that way. Touch the beam and you're zapped.
 *   D  a locked wooden door in an inside wall (DDD fills a doorway); K  the yellow floor button that opens it
 *   F  a locked metal exit door (instead of E); L  the red button on a post that opens it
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


const look = (angle: number, hold: number): Look => ({ angle, hold });

/** The hand-made levels, easiest first. After these come endless random ones (see levelgen.ts). */
export const LEVELS: LevelDef[] = [
  {
    name: 'Sneak past',
    hint: "Drag to move. Wait until they look away, then run to the green door!",
    map: [
      '#####EEE#####',
      '#B.........P#',
      '#...........#',
      '#####...#####',
      '#..o........#',
      '#.S.......x.#',
      '#P.........C#',
      '#############',
    ],
    watchers: [{ at: [10, 2], looks: [look(180, 2.5), look(90, 2)], turnSpeed: 90, range: 7 }],
  },
  {
    name: 'Reading time',
    hint: "Stay out of the red light. Go when they look at their book!",
    map: [
      '#####EEE#####',
      '#B.........B#',
      '#...........#',
      '#.....#######',
      '#.....o.....#',
      '#...........#',
      '#..........T#',
      '#.....#######',
      '#.x.........#',
      '#P....S....P#',
      '#############',
    ],
    watchers: [{ at: [10, 5], looks: [look(180, 2.5), look(90, 2)], turnSpeed: 100, range: 8 }],
  },
  {
    name: 'Toy trouble',
    hint: 'Boxes in the way? Run right through them!',
    map: [
      '#####EEE#####',
      '#B..o....x.B#',
      '#...........#',
      '#####XXX#####',
      '#.o.....x...#',
      '#....o......#',
      '#..x.....o..#',
      '####XXX######',
      '#..o.....x..#',
      '#P....S...o.#',
      '#############',
    ],
    watchers: [{ at: [11, 5], face: 180, range: 4.5 }],
  },
  {
    name: 'Look both ways',
    hint: 'Press the yellow button to open the wooden door. Then wait until they look away!',
    map: [
      '#####EEE#####',
      '#P.........P#',
      '#...........#',
      '########DDD##',
      '#...........#',
      '#.....o.....#',
      '#...........#',
      '#K..........#',
      '#....########',
      '#..x........#',
      '#B....S....B#',
      '#############',
    ],
    watchers: [{ at: [6, 5], looks: [look(0, 2), look(-180, 2)], turnSpeed: 80, range: 5.5 }],
  },
  {
    name: 'Laser beam',
    hint: 'Push the metal box into the laser. Then press the red button to open the metal door!',
    map: [
      '#####FFF#####',
      '#P.........P#',
      '>...........#',
      '#...........#',
      '#..M.......L#',
      '#...........#',
      '#o....S....x#',
      '#############',
    ],
    watchers: [],
  },
  {
    name: 'Round and round',
    hint: 'Hide in a cabinet. Nobody can see you in there!',
    map: [
      '#####EEE#####',
      '#B.........B#',
      '#...........#',
      '########DDD##',
      '#..........H#',
      '#...........#',
      '#K..........#',
      '#......H....#',
      '#....########',
      '#...........#',
      '#C....S....C#',
      '#############',
    ],
    watchers: [{ at: [5, 5], spin: 45, range: 6 }],
  },
  {
    name: 'Hallway patrol',
    hint: 'Follow behind them. Hide when they turn round!',
    map: [
      '#####EEE#####',
      '#B....P....B#',
      '#...........#',
      '#DDDD########',
      '#.....H....K#',
      '#...........#',
      '#...........#',
      '#........H..#',
      '####....#####',
      '#...........#',
      '#P........SP#',
      '#############',
    ],
    watchers: [{ at: [1, 6], path: [[1, 6], [11, 6]], wait: 1.5, range: 5 }],
  },
  {
    name: 'Moving day',
    hint: 'Hide behind the boxes. Knock them over and they cannot hide you!',
    map: [
      '#####EEE#####',
      '#x.........x#',
      '#...........#',
      '########DDD##',
      '#.o.xK...x..#',
      '#..XXXX.....#',
      '#...........#',
      '#.....XXXX.o#',
      '#....########',
      '#..x......o.#',
      '#P....S....x#',
      '#############',
    ],
    watchers: [
      { at: [1, 6], looks: [look(0, 2), look(-90, 1.5)], turnSpeed: 90, range: 6 },
      { at: [11, 4], looks: [look(180, 2), look(90, 1.5)], turnSpeed: 90, range: 5 },
    ],
  },
  {
    name: 'Zip zap',
    hint: 'Two lasers, two metal boxes!',
    map: [
      '#####FFF#####',
      '#P.........P#',
      '#...........<',
      '#.........M.#',
      '########...##',
      '#o..........#',
      '>...........#',
      '#.M.........#',
      '#..........L#',
      '#x....S....o#',
      '#############',
    ],
    watchers: [],
  },
  {
    name: 'Pot luck',
    hint: 'Grab the little plant. Then stand still to turn into a plant!',
    map: [
      '#####EEE#####',
      '#B.........B#',
      '#...........#',
      '#####...#####',
      '#...........#',
      '#...........#',
      '#...........#',
      '#...........#',
      '#...........#',
      '#####...#####',
      '#...........#',
      '#..p......SC#',
      '#############',
    ],
    watchers: [
      { at: [2, 6], spin: 60, range: 5, fov: 70 },
      { at: [10, 6], spin: -60, range: 5, fov: 70 },
    ],
  },
  {
    name: 'Sidestep',
    hint: 'This laser shines down. Push the box sideways into it!',
    map: [
      '####vFFF#####',
      '#.M.........#',
      '#...........#',
      '#...#########',
      '#...........#',
      '#.....o....L#',
      '#.x.........#',
      '#####...#####',
      '#...........#',
      '#P....S....C#',
      '#############',
    ],
    watchers: [{ at: [1, 5], path: [[1, 5], [11, 5]], wait: 1, range: 4 }],
  },
  {
    name: 'Laser lookout',
    hint: 'Block the laser while nobody is looking!',
    map: [
      '#####EEE#####',
      '#B.........B#',
      '>...........#',
      '#.....M.....#',
      '#####DDD#####',
      '#..o.....H..#',
      '#...........#',
      '#.x........K#',
      '#####...#####',
      '#...........#',
      '#o....S....C#',
      '#############',
    ],
    watchers: [{ at: [1, 6], path: [[1, 6], [11, 6]], wait: 1.5, range: 4 }],
  },
  {
    name: 'Two guards',
    hint: 'One walks, one spins. Use the cabinets!',
    map: [
      '#####EEE#####',
      '#P.........P#',
      '#...........#',
      '########DDD##',
      '#H..........#',
      '#...........#',
      '#..........H#',
      '#K..........#',
      '#...#########',
      '#.o.........#',
      '#C....S....T#',
      '#############',
    ],
    watchers: [
      { at: [1, 5], path: [[1, 5], [11, 5]], wait: 1, range: 4 },
      { at: [7, 7], spin: 45, range: 4 },
    ],
  },
  {
    name: 'Garden party',
    hint: 'Walk when nobody is looking. Stand still when they are!',
    map: [
      '#####FFF#####',
      '#P....r....P#',
      '#...........#',
      '########...##',
      '#...........#',
      '#...........#',
      '#...........#',
      '#L..........#',
      '#....########',
      '#...........#',
      '#.p...S....T#',
      '#############',
    ],
    watchers: [
      { at: [3, 4], spin: 70, range: 5, fov: 70 },
      { at: [2, 6], path: [[2, 6], [10, 6]], wait: 1, range: 4 },
      { at: [11, 5], looks: [look(180, 1.5), look(90, 1.5)], turnSpeed: 100, range: 5 },
    ],
  },
  {
    name: 'Laser hall',
    hint: 'Two lasers and a lookout. Take your time!',
    map: [
      '#####EEE#####',
      '#B.........B#',
      '>...........#',
      '#.M.........#',
      '#...........#',
      '#####DDD#####',
      '#...........<',
      '#.........M.#',
      '#..........K#',
      '#####...#####',
      '#..o.....x..#',
      '#P....S....P#',
      '#############',
    ],
    watchers: [{ at: [1, 8], looks: [look(0, 2), look(-90, 2)], turnSpeed: 90, range: 5 }],
  },
  {
    name: 'Box fort',
    hint: 'Hide behind the box stacks. Careful not to knock them over!',
    map: [
      '#####EEE#####',
      '#B.........B#',
      '#...........#',
      '#####DDD#####',
      '#...........#',
      '#.X.X...X.X.#',
      '#...........#',
      '#.X.X...X.X.#',
      '#K..........#',
      '#####...#####',
      '#S.o.......x#',
      '#############',
    ],
    watchers: [{ at: [6, 6], spin: 40, range: 5 }],
  },
  {
    name: 'Leafy lasers',
    hint: 'A plant, a laser and a lookout by the door!',
    map: [
      '#####FFF#####',
      '#P.........P#',
      '#...........#',
      '#####...#####',
      '#..........L#',
      '#...........#',
      '>...........#',
      '#.M.........#',
      '#...........#',
      '#p....S....x#',
      '#############',
    ],
    watchers: [{ at: [6, 2], looks: [look(90, 2.5), look(0, 1.2), look(180, 1.2)], turnSpeed: 120, range: 6 }],
  },
  {
    name: 'Night patrol',
    hint: 'Two grown-ups walking about. Hide and wait!',
    map: [
      '#####EEE#####',
      '#B.........B#',
      '#...........#',
      '#H..........#',
      '##...########',
      '#..........H#',
      '#...........#',
      '#...........#',
      '########...##',
      '#.x......o..#',
      '#P....S....C#',
      '#############',
    ],
    watchers: [
      { at: [1, 2], path: [[1, 2], [11, 2]], wait: 1, range: 4 },
      { at: [11, 7], path: [[11, 7], [1, 7]], wait: 1, range: 4 },
    ],
  },
  {
    name: 'The big escape',
    hint: 'Boxes, lasers and grown-ups. You can do it!',
    map: [
      '#####FFF#####',
      '#B.........B#',
      '#...........<',
      '#.........M.#',
      '########...##',
      '#.o..x......#',
      '#...XXX.....#',
      '#.H.........#',
      '#.....x....L#',
      '####...######',
      '>...........#',
      '#..M........#',
      '#p....S..o..#',
      '#############',
    ],
    watchers: [{ at: [9, 6], spin: 50, range: 4.5, fov: 70 }],
  },
  {
    name: 'To the park!',
    hint: 'The last house before the park. Use everything you know!',
    map: [
      '#####FFF#####',
      '#B.........B#',
      '#...........<',
      '#.........M.#',
      '########DDD##',
      '#.o.H.......#',
      '#...........#',
      '#K..........#',
      '####XXX######',
      '#..........L#',
      '>...........#',
      '#.M.........#',
      '#...........#',
      '#####...#####',
      '#x...o...p..#',
      '#C....S....P#',
      '#############',
    ],
    watchers: [
      { at: [1, 6], path: [[1, 6], [11, 6]], wait: 1, range: 4 },
      { at: [11, 12], looks: [look(180, 2), look(-90, 2)], turnSpeed: 90, range: 5 },
    ],
  },
];

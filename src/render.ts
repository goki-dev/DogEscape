import { isWall, LASER_DIRS, WALL_HALF, type Dog, type Game, type Level, type Prop, type Watcher } from './game';

export interface View {
  dpr: number;
  width: number; // CSS pixels
  height: number;
  ox: number; // board origin, CSS pixels
  oy: number;
  tile: number; // CSS pixels per tile
  stick: { x0: number; y0: number; x: number; y: number } | null;
}

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

const C = {
  grass: '#8fcf6b',
  floor: '#ecc995',
  floorAlt: '#e5bf88',
  plank: 'rgba(150, 95, 45, 0.18)',
  wall: '#fbf3e4',
  wallFace: '#dcc9a8',
  wallEdge: '#8a6a4b',
  ink: '#3b2414',
  door: '#2fbf5b',
  doorDark: '#1f9445',
  doorLight: '#5fd981',
  wood: '#c98b52',
  woodDark: '#9c6534',
  woodLight: '#dda46c',
};

// Beagle colours.
const B = {
  tan: '#d08a45',
  tanDark: '#a8692f',
  ear: '#8a4f22',
  white: '#fffaf2',
  saddle: '#2e2622',
};

const SHIRTS = ['#e8557a', '#4f86ec', '#8d63d6', '#2fae86'];
const HAIR = ['#4a2c1a', '#e3b04b', '#1f1f2b', '#b5522c'];

export function render(ctx: CanvasRenderingContext2D, game: Game, v: View): void {
  const { dpr } = v;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = C.grass;
  ctx.fillRect(0, 0, v.width, v.height);
  if (game.state === 'menu') return;

  const level = game.level;
  ctx.setTransform(dpr * v.tile, 0, 0, dpr * v.tile, dpr * v.ox, dpr * v.oy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  drawFloor(ctx, level);
  for (const w of game.watchers) drawCone(ctx, level, w, game.catcher === w);
  drawWalls(ctx, level);
  drawExits(ctx, level, game);
  drawFurniture(ctx, level, game);
  for (const p of game.props) drawProp(ctx, p);
  for (const k of game.crates) crate(ctx, k.x - 0.5, k.y - 0.5);
  drawLasers(ctx, level, game);

  // Characters, back to front, so whoever is lower on screen is in front.
  const actors: { y: number; draw: () => void }[] = game.watchers.map((w) => ({ y: w.y, draw: () => drawWatcher(ctx, w) }));
  actors.push({ y: game.dog.y, draw: () => drawDog(ctx, game.dog, game.time) });
  actors.sort((a, b) => a.y - b.y);
  for (const a of actors) a.draw();

  for (const w of game.watchers) drawBubble(ctx, w, game.catcher === w, game.time);
  if (game.dog.hasPlant && !game.dog.hidden && game.dog.disguise > 0 && game.dog.disguise < 1) {
    drawProgress(ctx, game.dog);
  }

  if (game.state === 'caught') {
    const a = Math.max(0, 0.28 * (1 - game.stateTime / 0.6));
    ctx.fillStyle = `rgba(239, 75, 75, ${a})`;
    ctx.fillRect(0, 0, level.cols, level.rows);
  }

  if (v.stick && game.state === 'playing') drawStick(ctx, v);
}

// --- Floor, walls, exit --------------------------------------------------------

function drawFloor(ctx: CanvasRenderingContext2D, level: Level): void {
  // The floor runs to the middle of the outer walls; walls are thin strips on top.
  const x0 = 0.5;
  const y0 = 0.5;
  const x1 = level.cols - 0.5;
  const y1 = level.rows - 0.5;
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      ctx.fillStyle = (r + c) % 2 ? C.floor : C.floorAlt;
      const l = Math.max(c, x0);
      const t = Math.max(r, y0);
      const w = Math.min(c + 1, x1) - l;
      const h = Math.min(r + 1, y1) - t;
      if (w > 0 && h > 0) ctx.fillRect(l, t, w + 0.01, h + 0.01);
    }
  }
  // Planks.
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.clip();
  ctx.strokeStyle = C.plank;
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      line(ctx, c, r + 0.5, c + 1, r + 0.5);
      const off = (r * 0.37 + c * 0.5) % 1;
      line(ctx, c + off, r, c + off, r + 0.5);
      line(ctx, c + ((off + 0.5) % 1), r + 0.5, c + ((off + 0.5) % 1), r + 1);
    }
  }
  ctx.stroke();
  ctx.restore();

  // Rugs.
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      if (level.at(c, r) !== 'r') continue;
      ring(ctx, c + 0.5, r + 0.5, 0.62, '#f08a5d');
      ring(ctx, c + 0.5, r + 0.5, 0.46, '#ffd27a');
      ring(ctx, c + 0.5, r + 0.5, 0.28, '#f08a5d');
    }
  }
}

/** Thin walls: a strip along the middle of each wall tile, with a front face where it meets the floor. */
function drawWalls(ctx: CanvasRenderingContext2D, level: Level): void {
  const FACE = 0.16;
  const rects: [number, number, number, number][] = [];
  const faces: [number, number, number, number][] = [];
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      if (!isWall(level.at(c, r))) continue;
      for (const rect of level.wallRects(c, r)) {
        rects.push(rect);
        // Front face under the parts that run left-right, when there's floor below.
        const [x0, , x1, y1] = rect;
        const flat = x1 - x0 > WALL_HALF * 2 + 1e-6 || !isWall(level.at(c, r + 1));
        if (flat && r < level.rows - 1 && !isWall(level.at(c, r + 1))) faces.push([x0, y1, x1, y1 + FACE]);
      }
    }
  }
  // Faces, then the outline of all strips, then the strips filled over it,
  // so only the outside edge of the joined-up walls is outlined.
  ctx.fillStyle = C.wallFace;
  ctx.strokeStyle = C.wallEdge;
  ctx.lineWidth = 0.05;
  for (const [x0, y0, x1, y1] of faces) {
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  }
  ctx.lineWidth = 0.1;
  for (const [x0, y0, x1, y1] of rects) ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  ctx.fillStyle = C.wall;
  for (const [x0, y0, x1, y1] of rects) ctx.fillRect(x0 - 0.002, y0 - 0.002, x1 - x0 + 0.004, y1 - y0 + 0.004);
  ctx.fillStyle = C.wallFace;
  for (const [x0, y0, x1, y1] of faces) ctx.fillRect(x0 - 0.002, y0 + 0.02, x1 - x0 + 0.004, y1 - y0 - 0.04);
}

/** Green doors in the outer wall. They swing open as the dog gets close. */
function drawExits(ctx: CanvasRenderingContext2D, level: Level, game: Game): void {
  const dog = game.dog;
  const groups: { c: number; r: number; n: number }[] = [];
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      const exit = (t: string) => t === 'E' || t === 'F';
      if (!exit(level.at(c, r)) || exit(level.at(c - 1, r))) continue;
      let n = 1;
      while (exit(level.at(c + n, r))) n++;
      groups.push({ c, r, n });
    }
  }

  for (const g of groups) {
    const cx = g.c + g.n / 2;
    const near = Math.hypot(dog.x - cx, dog.y - (g.r + 0.5)) < 2.2 && game.state !== 'caught';
    const won = game.state === 'won';
    const locked = level.at(g.c, g.r) === 'F';
    const open = locked ? 0 : won ? 1 : near ? 0.75 : 0;

    // The door stands in the thin wall, a little taller than a tile.
    const bottom = g.r + 0.5 + WALL_HALF + 0.16;
    const top = bottom - 1.05;
    const dh = bottom - top - 0.1;
    // Frame.
    roundRect(ctx, g.c - 0.06, top - 0.08, g.n + 0.12, bottom - top + 0.08, 0.12, C.woodDark, C.ink);
    // Daylight through the doorway.
    ctx.fillStyle = '#bff0a8';
    ctx.fillRect(g.c + 0.06, top + 0.02, g.n - 0.12, dh);
    ctx.fillStyle = '#8fcf6b';
    ctx.fillRect(g.c + 0.06, top + dh * 0.55, g.n - 0.12, dh * 0.45);

    // One leaf per tile, hinged on the outside edges.
    for (let i = 0; i < g.n; i++) {
      const left = i < g.n / 2;
      const hinge = left ? g.c + 0.06 + i : g.c + i + 0.94;
      const w = 0.88 * (1 - open * 0.8);
      const x = left ? hinge : hinge - w;
      roundRect(ctx, x, top + 0.02, w, dh, 0.06, locked ? '#8d9aa8' : C.door, C.ink);
      if (w > 0.3) {
        // Panels and a knob.
        const px = x + w * 0.16;
        const pw = w * 0.68;
        roundRect(ctx, px, top + 0.12, pw, dh * 0.36, 0.04, C.doorLight, null);
        roundRect(ctx, px, top + 0.2 + dh * 0.4, pw, dh * 0.4, 0.04, C.doorLight, null);
        ring(ctx, left ? x + w - 0.12 : x + 0.12, top + dh * 0.5, 0.06, '#ffd166', C.ink);
      } else {
        ctx.fillStyle = C.doorDark;
        ctx.fillRect(x + 0.04, top + 0.08, Math.max(0, w - 0.08), dh - 0.12);
      }
    }

    // A big bouncing arrow pointing at the door.
    if (!won) {
      const bob = Math.abs(Math.sin(game.time * 4)) * 0.2;
      const ax = cx;
      const ay = g.r === 0 ? g.r + 1.55 + bob : g.r - 0.55 - bob;
      const up = g.r === 0 ? 1 : -1;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 0.06;
      ctx.beginPath();
      ctx.moveTo(ax, ay - 0.32 * up);
      ctx.lineTo(ax + 0.32, ay + 0.04 * up);
      ctx.lineTo(ax + 0.13, ay + 0.04 * up);
      ctx.lineTo(ax + 0.13, ay + 0.3 * up);
      ctx.lineTo(ax - 0.13, ay + 0.3 * up);
      ctx.lineTo(ax - 0.13, ay + 0.04 * up);
      ctx.lineTo(ax - 0.32, ay + 0.04 * up);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
}

// --- Furniture -----------------------------------------------------------------

function drawFurniture(ctx: CanvasRenderingContext2D, level: Level, game: Game): void {
  const dog = game.dog;
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      const t = level.at(c, r);
      if (t === 'B') bookshelf(ctx, c, r);
      else if (t === 'C') sofa(ctx, c, r);
      else if (t === 'T') table(ctx, c, r);
      else if (t === 'P') sidePlant(ctx, c + 0.5, r + 0.85, 0.9, 0);
      else if (t === 'H') {
        const inside = dog.hidden && Math.floor(dog.x) === c && Math.floor(dog.y) === r;
        cabinet(ctx, c, r, inside, game.time);
      } else if (t === 'p') pickup(ctx, c, r, game.time);
      else if (t === 'X') boxStack(ctx, c, r);
      else if (t === 'D') {
        // A locked wooden door, with the yellow band of its switch.
        roundRect(ctx, c, r + 0.5 - WALL_HALF - 0.05, 1, WALL_HALF * 2 + 0.1, 0.04, '#b0703a', C.ink);
        ctx.fillStyle = '#ffc92e';
        ctx.fillRect(c + 0.05, r + 0.46, 0.9, 0.08);
      } else if (t === 'K' || t === 'L') {
        const pressed = t === 'K' ? level.innerOpen : level.exitOpen;
        if (!pressed) {
          // Ripples rolling out, so it's easy to spot.
          const col = t === 'K' ? '255, 201, 46' : '255, 42, 42';
          for (let i = 0; i < 3; i++) {
            const k = (game.time * 0.7 + i / 3) % 1;
            ctx.strokeStyle = `rgba(${col}, ${(1 - k) * 0.85})`;
            ctx.lineWidth = 0.08;
            ctx.beginPath();
            ctx.arc(c + 0.5, r + 0.5, 0.4 + k * 0.65, 0, TAU);
            ctx.stroke();
          }
          ring(ctx, c + 0.5, r + 0.5, 0.5 + Math.sin(game.time * 5) * 0.06, `rgba(${col}, 0.35)`);
        }
        if (t === 'K') {
          ring(ctx, c + 0.5, r + 0.5, 0.36, '#8a5a34', C.ink);
          ring(ctx, c + 0.5, r + 0.5, 0.24, pressed ? '#3dcc5a' : '#ffc92e', C.ink);
        } else {
          roundRect(ctx, c + 0.2, r + 0.2, 0.6, 0.6, 0.06, '#8d9aa8', C.ink);
          ring(ctx, c + 0.5, r + 0.45, 0.2, pressed ? '#3dcc5a' : '#e82020', C.ink);
        }
      }
    }
  }
}

function boxStack(ctx: CanvasRenderingContext2D, c: number, r: number): void {
  roundRect(ctx, c + 0.06, r + 0.3, 0.88, 0.62, 0.05, '#c99a5e', C.ink);
  roundRect(ctx, c + 0.14, r - 0.15, 0.72, 0.48, 0.05, '#d4a66a', C.ink);
  roundRect(ctx, c + 0.24, r - 0.52, 0.54, 0.4, 0.05, '#bb8b52', C.ink);
  ctx.fillStyle = '#e8d6a8';
  ctx.fillRect(c + 0.45, r + 0.3, 0.1, 0.62);
  ctx.fillRect(c + 0.45, r - 0.15, 0.1, 0.48);
}

function crate(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  roundRect(ctx, x + 0.07, y + 0.07, 0.86, 0.86, 0.08, '#8fa3b8', C.ink);
  roundRect(ctx, x + 0.2, y + 0.2, 0.6, 0.6, 0.05, '#ffcf4a', C.ink);
  ctx.strokeStyle = '#2a2a2a';
  ctx.lineWidth = 0.08;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) line(ctx, x + 0.25 + i * 0.18, y + 0.75, x + 0.4 + i * 0.18, y + 0.25);
  ctx.stroke();
}

const TOY_COLOURS = ['#e8557a', '#4f86ec', '#ffd166', '#2fae86', '#8d63d6', '#ff8a3d'];

function drawProp(ctx: CanvasRenderingContext2D, p: Prop): void {
  const y = p.y - p.z;
  const col = TOY_COLOURS[p.variant % TOY_COLOURS.length];
  ctx.save();
  ctx.translate(p.x, y);
  ctx.rotate(p.angle);
  if (p.kind === 'ball') {
    ring(ctx, 0, 0, p.r, '#ffffff', C.ink);
    ring(ctx, 0, 0, p.r * 0.55, col);
  } else if (p.kind === 'duck') {
    ring(ctx, 0, 0, p.r, '#ffd23f', C.ink);
    ring(ctx, p.r * 0.8, 0, p.r * 0.3, '#ff8a3d');
  } else {
    const w = p.r * (p.kind === 'case' ? 2 : 1.6);
    const h = p.r * (p.kind === 'case' ? 1.3 : 1.6);
    const fill = p.kind === 'box' ? '#c99a5e' : col;
    roundRect(ctx, -w / 2, -h / 2, w, h, 0.04, fill, C.ink);
    if (p.kind === 'box') {
      ctx.fillStyle = '#e8d6a8';
      ctx.fillRect(-0.04, -h / 2, 0.08, h);
    }
  }
  ctx.restore();
}

function drawLasers(ctx: CanvasRenderingContext2D, level: Level, game: Game): void {
  const flash = game.state === 'caught' && game.zapped && Math.sin(game.time * 40) > 0;
  // Breathing: the glow swells and fades about once a second.
  const breath = 0.5 + 0.5 * Math.sin(game.time * Math.PI * 2 * 1.1);
  for (const b of level.beams()) {
    ctx.strokeStyle = `rgba(255, 40, 40, ${0.15 + 0.3 * breath})`;
    ctx.lineWidth = 0.14 + 0.22 * breath;
    ctx.beginPath();
    line(ctx, b.x0, b.y0, b.x1, b.y1);
    ctx.stroke();
    ctx.strokeStyle = flash ? '#ffffff' : breath > 0.7 ? '#ff8a7a' : '#ff2a2a';
    ctx.lineWidth = 0.05 + 0.04 * breath;
    ctx.beginPath();
    line(ctx, b.x0, b.y0, b.x1, b.y1);
    ctx.stroke();
    // Pulses of energy racing along it.
    const len = Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
    for (let k = 0; k < 3; k++) {
      const d = (game.time * 3.2 + (k * len) / 3) % len;
      ring(ctx, b.x0 + ((b.x1 - b.x0) * d) / len, b.y0 + ((b.y1 - b.y0) * d) / len, 0.05 + 0.03 * breath, '#fff0e0');
    }
  }
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      const d = LASER_DIRS[level.at(c, r)];
      if (!d) continue;
      ring(ctx, c + 0.5 + d[0] * WALL_HALF, r + 0.5 + d[1] * WALL_HALF, 0.2, '#4a5566', C.ink);
      ring(ctx, c + 0.5 + d[0] * WALL_HALF, r + 0.5 + d[1] * WALL_HALF, 0.09, '#ff2a2a');
    }
  }
}

function bookshelf(ctx: CanvasRenderingContext2D, c: number, r: number): void {
  roundRect(ctx, c + 0.06, r - 0.3, 0.88, 1.2, 0.08, '#8a5a34', C.ink);
  const books = ['#e8557a', '#4f86ec', '#ffd166', '#2fae86', '#8d63d6'];
  for (let shelf = 0; shelf < 2; shelf++) {
    const y = r - 0.2 + shelf * 0.55;
    ctx.fillStyle = '#5e3a1f';
    ctx.fillRect(c + 0.14, y, 0.72, 0.48);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = books[(i + c + r + shelf * 2) % books.length];
      ctx.fillRect(c + 0.17 + i * 0.135, y + 0.08, 0.11, 0.4);
    }
  }
}

function sofa(ctx: CanvasRenderingContext2D, c: number, r: number): void {
  roundRect(ctx, c + 0.04, r - 0.1, 0.92, 0.96, 0.2, '#6c8cf0', C.ink);
  roundRect(ctx, c + 0.16, r + 0.22, 0.68, 0.56, 0.14, '#88a4ff', C.ink);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(c + 0.24, r + 0.04, 0.24, 0.24);
}

function table(ctx: CanvasRenderingContext2D, c: number, r: number): void {
  ring(ctx, c + 0.5, r + 0.5, 0.42, '#b9824f', C.ink);
  ring(ctx, c + 0.38, r + 0.42, 0.1, '#ffffff');
  ring(ctx, c + 0.62, r + 0.58, 0.08, '#e8557a');
}

/** A pot plant seen from the front, standing on (x, y). */
function sidePlant(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, sway: number): void {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
  ctx.beginPath();
  ctx.ellipse(x, y, 0.3 * s, 0.08 * s, 0, 0, TAU);
  ctx.fill();

  // Leaves.
  const leaves: [number, number, number][] = [
    [-0.2, -0.62, 0.2],
    [0.2, -0.62, 0.2],
    [0, -0.78, 0.22],
    [-0.12, -0.92, 0.17],
    [0.13, -0.9, 0.17],
    [0, -0.55, 0.2],
  ];
  for (const [lx, ly, lr] of leaves) {
    ring(ctx, x + (lx + sway * (0.2 - ly * 0.3)) * s, y + ly * s, lr * s, '#4cb85a', '#2a6e33');
  }
  for (const [lx, ly, lr] of leaves.slice(0, 3)) {
    ring(ctx, x + (lx - 0.04 + sway * 0.2) * s, y + (ly - 0.05) * s, lr * 0.4 * s, '#7ad66f');
  }

  // Pot.
  ctx.fillStyle = '#e07a45';
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.moveTo(x - 0.27 * s, y - 0.42 * s);
  ctx.lineTo(x + 0.27 * s, y - 0.42 * s);
  ctx.lineTo(x + 0.2 * s, y);
  ctx.lineTo(x - 0.2 * s, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  roundRect(ctx, x - 0.31 * s, y - 0.5 * s, 0.62 * s, 0.14 * s, 0.04 * s, '#f0915e', C.ink);
}

/** A wooden cabinet: walk in to hide. Peeking eyes when the dog is inside. */
function cabinet(ctx: CanvasRenderingContext2D, c: number, r: number, inside: boolean, time: number): void {
  const x = c + 0.06;
  const y = r - 0.45;
  const w = 0.88;
  const h = 1.38;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
  ctx.fillRect(x + 0.04, r + 0.85, w, 0.12);
  roundRect(ctx, x, y, w, h, 0.08, C.wood, C.ink);
  roundRect(ctx, x - 0.03, y - 0.03, w + 0.06, 0.16, 0.05, C.woodLight, C.ink);
  // Little legs.
  ctx.fillStyle = C.woodDark;
  ctx.fillRect(x + 0.08, y + h - 0.02, 0.1, 0.06);
  ctx.fillRect(x + w - 0.18, y + h - 0.02, 0.1, 0.06);

  const dy = y + 0.2;
  const dh = h - 0.3;
  const half = (w - 0.18) / 2;
  // Left door.
  roundRect(ctx, x + 0.06, dy, half, dh, 0.05, C.woodLight, C.ink);
  if (!inside) {
    // Right door, closed.
    roundRect(ctx, x + 0.12 + half, dy, half, dh, 0.05, C.woodLight, C.ink);
    ring(ctx, x + 0.06 + half - 0.07, dy + dh * 0.5, 0.045, '#ffd166', C.ink);
    ring(ctx, x + 0.12 + half + 0.07, dy + dh * 0.5, 0.045, '#ffd166', C.ink);
    return;
  }

  // Right door ajar, with a beagle peeking out of the dark.
  const gx = x + 0.12 + half;
  ctx.fillStyle = '#3a2416';
  ctx.fillRect(gx, dy, half, dh);
  const peek = Math.sin(time * 2) * 0.02;
  // The door, swung open towards us.
  roundRect(ctx, x + w - 0.02, dy - 0.04, 0.16, dh + 0.08, 0.04, C.woodLight, C.ink);
  const hx = gx + half * 0.55;
  const hy = dy + dh * 0.36 + peek;
  ctx.save();
  ctx.translate(hx, hy);
  ctx.scale(1.25, 1.25);
  ctx.translate(-hx, -hy);
  ring(ctx, hx, hy, 0.2, B.tan, C.ink);
  ctx.fillStyle = B.white;
  ctx.beginPath();
  ctx.ellipse(hx + 0.02, hy - 0.04, 0.04, 0.13, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(hx + 0.08, hy + 0.08, 0.11, 0.08, 0, 0, TAU);
  ctx.fill();
  ctx.lineWidth = 0.03;
  ctx.stroke();
  ring(ctx, hx + 0.16, hy + 0.05, 0.04, '#1b1412');
  const blink = Math.sin(time * 2.7) > 0.97;
  if (blink) {
    ctx.fillStyle = C.ink;
    ctx.fillRect(hx - 0.06, hy - 0.05, 0.1, 0.025);
  } else {
    ring(ctx, hx - 0.01, hy - 0.04, 0.06, '#1b1412');
    ring(ctx, hx + 0.01, hy - 0.06, 0.02, '#ffffff');
  }
  ctx.fillStyle = B.ear;
  ctx.beginPath();
  ctx.ellipse(hx - 0.15, hy + 0.08, 0.08, 0.17, 0.25, 0, TAU);
  ctx.fill();
  ctx.lineWidth = 0.03;
  ctx.stroke();
  ctx.restore();
}

/** A little flower: petals round a yellow middle. */
function blossom(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    ring(ctx, x + Math.cos(a) * s * 0.8, y + Math.sin(a) * s * 0.8, s * 0.6, color);
  }
  ring(ctx, x, y, s * 0.5, '#ffe14a');
}

function pickup(ctx: CanvasRenderingContext2D, c: number, r: number, time: number): void {
  const x = c + 0.5;
  const y = r + 0.8 - Math.abs(Math.sin(time * 3)) * 0.12;
  const pulse = 0.45 + Math.sin(time * 4) * 0.05;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.beginPath();
  ctx.arc(x, r + 0.5, pulse, 0, TAU);
  ctx.fill();
  sidePlant(ctx, x, y, 0.62, Math.sin(time * 3) * 0.15);
  // Flowers, so it doesn't look like the plain pot plants.
  blossom(ctx, x - 0.12, y - 0.5, 0.07, '#ff5fa2');
  blossom(ctx, x + 0.13, y - 0.46, 0.07, '#b77bff');
  blossom(ctx, x, y - 0.62, 0.07, '#ffd23f');
  for (let i = 0; i < 3; i++) {
    const a = time * 2 + (i * TAU) / 3;
    star(ctx, x + Math.cos(a) * 0.48, r + 0.45 + Math.sin(a) * 0.42, 0.09);
  }
}

// --- Characters ------------------------------------------------------------------

function drawCone(ctx: CanvasRenderingContext2D, level: Level, w: Watcher, caught: boolean): void {
  const pts = w.cone(level);
  const s = caught ? 1 : w.suspicion;
  // Red, and redder and stronger while they're noticing the dog.
  ctx.fillStyle = `rgba(240, ${Math.round(70 - 40 * s)}, ${Math.round(70 - 40 * s)}, ${0.38 + 0.22 * s})`;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(190, 25, 25, 0.85)';
  ctx.lineWidth = 0.05;
  ctx.stroke();
}

function drawWatcher(ctx: CanvasRenderingContext2D, w: Watcher): void {
  const shirt = SHIRTS[w.id % SHIRTS.length];
  const hair = HAIR[w.id % HAIR.length];
  ctx.save();
  ctx.translate(w.x, w.y);
  ctx.scale(1.3, 1.3);
  ctx.rotate(w.face * DEG);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
  ctx.beginPath();
  ctx.ellipse(0.03, 0.05, 0.3, 0.44, 0, 0, TAU);
  ctx.fill();

  // Arms swing while walking.
  const swing = w.walking ? Math.sin(w.step) * 0.12 : 0;
  ring(ctx, 0.02 + swing, -0.36, 0.1, '#f2c59b', C.ink);
  ring(ctx, 0.02 - swing, 0.36, 0.1, '#f2c59b', C.ink);

  ctx.fillStyle = shirt;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.ellipse(-0.02, 0, 0.19, 0.37, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Head: mostly hair from above, a bit of face at the front.
  ring(ctx, 0.12, 0, 0.09, '#f2c59b', C.ink);
  ring(ctx, -0.02, 0, 0.19, hair, C.ink);
  ctx.restore();
}

function drawBubble(ctx: CanvasRenderingContext2D, w: Watcher, caught: boolean, time: number): void {
  let text = '';
  let fill = '#ffffff';
  if (caught) {
    text = '!';
    fill = '#ef4b4b';
  } else if (w.suspicion > 0) {
    text = '?';
    fill = '#ffd166';
  } else if (w.puzzled) {
    text = '…';
  } else return;

  const x = w.x;
  const y = w.y - 0.95 + (caught ? Math.sin(time * 20) * 0.03 : 0);
  ring(ctx, x, y, 0.36, fill, C.ink);
  if (!caught && w.suspicion > 0) {
    ctx.strokeStyle = '#ef4b4b';
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.arc(x, y, 0.36, -Math.PI / 2, -Math.PI / 2 + TAU * w.suspicion);
    ctx.stroke();
  }
  text1(ctx, text, x, y + 0.02, 0.5, caught ? '#fff' : C.ink);
}

/** The beagle, seen from the side, standing on (dog.x, dog.y). */
function drawDog(ctx: CanvasRenderingContext2D, dog: Dog, time: number): void {
  if (dog.hidden) return; // peeking out of the cabinet instead

  if (dog.isPlant) {
    // Fully disguised: a pot plant... with a beagle tail poking out the back.
    const wag = Math.sin(time * 6) * 0.15;
    ctx.strokeStyle = B.tan;
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.moveTo(dog.x + 0.15, dog.y - 0.2);
    ctx.quadraticCurveTo(dog.x + 0.38, dog.y - 0.3, dog.x + 0.42 + wag * 0.3, dog.y - 0.5);
    ctx.stroke();
    ring(ctx, dog.x + 0.42 + wag * 0.3, dog.y - 0.52, 0.06, B.white, C.ink);
    sidePlant(ctx, dog.x, dog.y + 0.02, 1.15, Math.sin(time * 1.5) * 0.04);
    blossom(ctx, dog.x - 0.15, dog.y - 0.62, 0.08, '#ff5fa2');
    blossom(ctx, dog.x + 0.16, dog.y - 0.7, 0.08, '#ffd23f');
    blossom(ctx, dog.x, dog.y - 0.95, 0.08, '#b77bff');
    return;
  }

  const moving = dog.moving;
  const bob = moving ? Math.abs(Math.sin(dog.step * 0.5)) * 0.06 : Math.sin(time * 2) * 0.01;
  const stride = moving ? Math.sin(dog.step * 0.5) * 0.07 : 0;

  ctx.save();
  ctx.translate(dog.x, dog.y);
  ctx.scale(dog.right ? 1 : -1, 1);

  // Shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.beginPath();
  ctx.ellipse(0, 0.02, 0.45, 0.11, 0, 0, TAU);
  ctx.fill();

  ctx.translate(0, -bob);
  ctx.lineWidth = 0.045;
  ctx.strokeStyle = C.ink;

  // Tail: up and wagging, with a white tip.
  const wag = Math.sin(dog.wag) * 0.35;
  ctx.save();
  ctx.translate(-0.34, -0.42);
  ctx.rotate(-0.5 + wag);
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 0.13;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-0.08, -0.18, -0.02, -0.34);
  ctx.stroke();
  ctx.strokeStyle = B.tan;
  ctx.lineWidth = 0.08;
  ctx.stroke();
  ring(ctx, -0.02, -0.36, 0.065, B.white, C.ink);
  ctx.restore();

  // Far legs.
  leg(ctx, -0.22 - stride, '#ece4d6');
  leg(ctx, 0.2 + stride, '#ece4d6');

  // Body: tan, with a white belly and chest and a black saddle.
  ctx.fillStyle = B.tan;
  ctx.beginPath();
  ctx.ellipse(-0.02, -0.38, 0.37, 0.21, 0, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = B.white;
  ctx.beginPath();
  ctx.ellipse(0.02, -0.2, 0.36, 0.1, 0, 0, TAU);
  ctx.ellipse(0.3, -0.33, 0.13, 0.17, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = B.saddle;
  ctx.beginPath();
  ctx.ellipse(-0.08, -0.55, 0.27, 0.14, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(-0.02, -0.38, 0.37, 0.21, 0, 0, TAU);
  ctx.stroke();

  // Near legs.
  leg(ctx, -0.16 + stride, B.white);
  leg(ctx, 0.26 - stride, B.white);

  // Collar and tag.
  ctx.save();
  ctx.translate(0.3, -0.5);
  ctx.rotate(0.5);
  roundRect(ctx, -0.04, -0.13, 0.08, 0.27, 0.03, '#e63b3b', C.ink);
  ctx.restore();
  ring(ctx, 0.36, -0.37, 0.05, '#ffd166', C.ink);

  // Head.
  ctx.save();
  ctx.translate(0.36, -0.78);
  ctx.scale(1.18, 1.18);
  ctx.rotate(moving ? Math.sin(dog.step * 0.5) * 0.05 : Math.sin(time * 1.5) * 0.04);
  ring(ctx, 0, 0, 0.26, B.tan, C.ink);
  // White blaze down the face.
  ctx.fillStyle = B.white;
  ctx.beginPath();
  ctx.ellipse(0.06, -0.06, 0.05, 0.17, 0.15, 0, TAU);
  ctx.fill();
  // Muzzle.
  ctx.beginPath();
  ctx.ellipse(0.17, 0.09, 0.15, 0.11, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1b1412';
  ctx.beginPath();
  ctx.ellipse(0.29, 0.04, 0.055, 0.045, 0, 0, TAU);
  ctx.fill();
  ring(ctx, 0.28, 0.025, 0.014, '#ffffff');
  // Smile.
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 0.025;
  ctx.beginPath();
  ctx.arc(0.19, 0.11, 0.06, 0.2 * Math.PI, 0.8 * Math.PI);
  ctx.stroke();
  // Big shiny eye and a blush.
  const blink = Math.sin(time * 1.3 + 1) > 0.985;
  if (blink) {
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.moveTo(0.04, -0.05);
    ctx.lineTo(0.14, -0.05);
    ctx.stroke();
  } else {
    ring(ctx, 0.09, -0.05, 0.075, '#1b1412');
    ring(ctx, 0.115, -0.075, 0.026, '#ffffff');
    ring(ctx, 0.07, -0.025, 0.012, '#ffffff');
  }
  ctx.fillStyle = 'rgba(255, 120, 120, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0.07, 0.07, 0.05, 0.03, 0, 0, TAU);
  ctx.fill();
  // Long floppy ear.
  const flap = moving ? Math.sin(dog.step * 0.5) * 0.2 : 0;
  ctx.save();
  ctx.translate(-0.1, -0.08);
  ctx.rotate(0.2 + flap);
  ctx.fillStyle = B.ear;
  ctx.beginPath();
  ctx.ellipse(0, 0.15, 0.115, 0.23, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 0.04;
  ctx.stroke();
  ctx.restore();
  // A leafy hat once it's carrying the plant disguise.
  if (dog.hasPlant) {
    for (const [a, l] of [
      [-0.6, 0.16],
      [0, 0.2],
      [0.6, 0.16],
    ]) {
      ctx.save();
      ctx.translate(-0.02, -0.24);
      ctx.rotate(-Math.PI / 2 + a);
      ctx.fillStyle = '#5cc35e';
      ctx.strokeStyle = '#2a6e33';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.ellipse(l * 0.6, 0, l * 0.6, 0.06, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    // And flowers on top.
    blossom(ctx, -0.12, -0.42, 0.07, '#ff5fa2');
    blossom(ctx, 0.08, -0.46, 0.07, '#ffd23f');
  }
  ctx.restore();
  ctx.restore();

  // Leaves growing over the dog while it turns into a plant.
  if (dog.disguise > 0) {
    ctx.globalAlpha = dog.disguise;
    sidePlant(ctx, dog.x, dog.y + 0.02, 0.6 + dog.disguise * 0.55, 0);
    ctx.globalAlpha = 1;
  }
}

function leg(ctx: CanvasRenderingContext2D, x: number, color: string): void {
  roundRect(ctx, x - 0.065, -0.3, 0.13, 0.3, 0.06, color, C.ink);
}

function drawProgress(ctx: CanvasRenderingContext2D, dog: Dog): void {
  const x = dog.x;
  const y = dog.y - 1.3;
  ring(ctx, x, y, 0.24, '#ffffff', C.ink);
  ctx.strokeStyle = '#3fa34d';
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.arc(x, y, 0.15, -Math.PI / 2, -Math.PI / 2 + TAU * dog.disguise);
  ctx.stroke();
}

function drawStick(ctx: CanvasRenderingContext2D, v: View): void {
  const s = v.stick!;
  ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.strokeStyle = 'rgba(59, 36, 20, 0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(s.x0, s.y0, 60, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.beginPath();
  ctx.arc(s.x, s.y, 28, 0, TAU);
  ctx.fill();
  ctx.stroke();
}

// --- Helpers -------------------------------------------------------------------

function ring(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, stroke: string | null = null): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.045;
    ctx.stroke();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string, stroke: string | null): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.045;
    ctx.stroke();
  }
}

function line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number): void {
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.fillStyle = '#fff6b0';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const d = i % 2 ? r * 0.35 : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fill();
}

/** Text at a size in tiles (scaled, so it stays crisp in every browser). */
function text1(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 40, size / 40);
  ctx.fillStyle = color;
  ctx.font = '900 40px ui-rounded, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

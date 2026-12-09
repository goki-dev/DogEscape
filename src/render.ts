import type { Dog, Game, Level, Watcher } from './game';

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
  grassDark: '#7dbd5b',
  floor: '#ecc995',
  floorAlt: '#e5bf88',
  plank: 'rgba(150, 95, 45, 0.18)',
  wall: '#fbf3e4',
  wallFace: '#dcc9a8',
  wallEdge: '#8a6a4b',
  ink: '#3b2414',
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

  drawFloor(ctx, level);
  drawExits(ctx, level, game.time);
  for (const w of game.watchers) drawCone(ctx, level, w, game.catcher === w);
  drawFurniture(ctx, level, game);
  drawDog(ctx, game.dog, game.time);
  for (const w of game.watchers) drawWatcher(ctx, w);
  drawWalls(ctx, level);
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
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      const t = level.at(c, r);
      if (t === '#' || t === ' ' || t === 'E') continue;
      ctx.fillStyle = (r + c) % 2 ? C.floor : C.floorAlt;
      ctx.fillRect(c, r, 1.01, 1.01);
    }
  }
  // Planks.
  ctx.strokeStyle = C.plank;
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      const t = level.at(c, r);
      if (t === '#' || t === ' ' || t === 'E') continue;
      ctx.moveTo(c, r + 0.5);
      ctx.lineTo(c + 1, r + 0.5);
      const off = (r * 0.37 + c * 0.5) % 1;
      ctx.moveTo(c + off, r);
      ctx.lineTo(c + off, r + 0.5);
      ctx.moveTo(c + ((off + 0.5) % 1), r + 0.5);
      ctx.lineTo(c + ((off + 0.5) % 1), r + 1);
    }
  }
  ctx.stroke();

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

function drawWalls(ctx: CanvasRenderingContext2D, level: Level): void {
  const isWall = (c: number, r: number) => level.at(c, r) === '#';
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      if (!isWall(c, r)) continue;
      ctx.fillStyle = C.wall;
      ctx.fillRect(c - 0.005, r - 0.005, 1.01, 1.01);
      // A darker face where the wall meets the floor below it.
      const below = level.at(c, r + 1);
      if (below !== '#' && below !== ' ') {
        ctx.fillStyle = C.wallFace;
        ctx.fillRect(c - 0.005, r + 0.72, 1.01, 0.28);
      }
    }
  }
  // Outline only the edges that face something else.
  ctx.strokeStyle = C.wallEdge;
  ctx.lineWidth = 0.06;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      if (!isWall(c, r)) continue;
      if (!isWall(c, r - 1)) line(ctx, c, r, c + 1, r);
      if (!isWall(c, r + 1)) line(ctx, c, r + 1, c + 1, r + 1);
      if (!isWall(c - 1, r)) line(ctx, c, r, c, r + 1);
      if (!isWall(c + 1, r)) line(ctx, c + 1, r, c + 1, r + 1);
    }
  }
  ctx.stroke();
}

function drawExits(ctx: CanvasRenderingContext2D, level: Level, time: number): void {
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      if (level.at(c, r) !== 'E') continue;
      // Outward direction: towards the edge of the map.
      let dx = 0;
      let dy = 0;
      if (r === 0) dy = -1;
      else if (r === level.rows - 1) dy = 1;
      else if (c === 0) dx = -1;
      else dx = 1;

      // Garden path.
      ctx.fillStyle = '#d9c7a0';
      ctx.fillRect(c + 0.15, r, 0.7, 1);
      ctx.fillStyle = C.grassDark;
      ctx.fillRect(c, r, 0.15, 1);
      ctx.fillRect(c + 0.85, r, 0.15, 1);

      // Open gate: two posts and a swung-open leaf.
      ctx.fillStyle = '#7a4a2a';
      ctx.fillRect(c - 0.08, r + 0.25, 0.22, 0.5);
      ctx.fillRect(c + 0.86, r + 0.25, 0.22, 0.5);
      ctx.strokeStyle = '#a8703f';
      ctx.lineWidth = 0.09;
      ctx.beginPath();
      ctx.moveTo(c + 0.95, r + 0.5);
      ctx.lineTo(c + 1.25, r + 0.5 + dy * 0.6 + dx * 0.1);
      ctx.stroke();

      // Bobbing arrow pointing out.
      const bob = Math.sin(time * 5) * 0.1;
      const ax = c + 0.5 + dx * (0.05 + bob);
      const ay = r + 0.5 + dy * (0.05 + bob);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(Math.atan2(dy, dx));
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(0.28, 0);
      ctx.lineTo(-0.08, -0.25);
      ctx.lineTo(-0.08, 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

// --- Furniture -----------------------------------------------------------------

function drawFurniture(ctx: CanvasRenderingContext2D, level: Level, game: Game): void {
  for (let r = 0; r < level.rows; r++) {
    for (let c = 0; c < level.cols; c++) {
      const t = level.at(c, r);
      if (t === 'B') bookshelf(ctx, c, r);
      else if (t === 'C') sofa(ctx, c, r);
      else if (t === 'T') table(ctx, c, r);
      else if (t === 'P') pottedPlant(ctx, c + 0.5, r + 0.5, 1, 0);
      else if (t === 'H') basket(ctx, c, r, game.dog.hidden && level.tileAt(game.dog.x, game.dog.y) === 'H' && Math.floor(game.dog.x) === c && Math.floor(game.dog.y) === r, game.time);
      else if (t === 'p') pickup(ctx, c, r, game.time);
    }
  }
}

function bookshelf(ctx: CanvasRenderingContext2D, c: number, r: number): void {
  roundRect(ctx, c + 0.06, r + 0.06, 0.88, 0.88, 0.08, '#8a5a34', C.ink);
  const books = ['#e8557a', '#4f86ec', '#ffd166', '#2fae86', '#8d63d6'];
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = books[(i + c + r) % books.length];
    ctx.fillRect(c + 0.16 + i * 0.14, r + 0.16, 0.11, 0.62);
  }
}

function sofa(ctx: CanvasRenderingContext2D, c: number, r: number): void {
  roundRect(ctx, c + 0.06, r + 0.1, 0.88, 0.8, 0.18, '#6c8cf0', C.ink);
  roundRect(ctx, c + 0.18, r + 0.3, 0.64, 0.5, 0.12, '#88a4ff', null);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(c + 0.26, r + 0.36, 0.2, 0.2);
}

function table(ctx: CanvasRenderingContext2D, c: number, r: number): void {
  ring(ctx, c + 0.5, r + 0.5, 0.42, '#b9824f', C.ink);
  ring(ctx, c + 0.38, r + 0.42, 0.1, '#ffffff');
  ring(ctx, c + 0.62, r + 0.58, 0.08, '#e8557a');
}

function pottedPlant(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, sway: number): void {
  ring(ctx, x, y, 0.26 * s, '#d96b3b', C.ink);
  ring(ctx, x, y, 0.19 * s, '#6b3d20');
  const leaves = 6;
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * TAU + sway;
    ctx.save();
    ctx.translate(x + Math.cos(a) * 0.14 * s, y + Math.sin(a) * 0.14 * s);
    ctx.rotate(a);
    ctx.fillStyle = i % 2 ? '#3fa34d' : '#5cc35e';
    ctx.strokeStyle = '#2a6e33';
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.ellipse(0.06 * s, 0, 0.2 * s, 0.09 * s, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ring(ctx, x, y, 0.08 * s, '#7ad66f');
}

function basket(ctx: CanvasRenderingContext2D, c: number, r: number, occupied: boolean, time: number): void {
  const x = c + 0.5;
  const y = r + 0.5;
  ctx.fillStyle = '#c98d4a';
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.ellipse(x, y, 0.44, 0.4, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#7a4f25';
  ctx.beginPath();
  ctx.ellipse(x, y, 0.32, 0.28, 0, 0, TAU);
  ctx.fill();
  // Weave.
  ctx.strokeStyle = 'rgba(90, 55, 20, 0.55)';
  ctx.lineWidth = 0.025;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    line1(ctx, x + Math.cos(a) * 0.33, y + Math.sin(a) * 0.29, x + Math.cos(a) * 0.43, y + Math.sin(a) * 0.39);
  }
  // A pile of laundry, with a dog peeking out of it when someone's inside.
  ring(ctx, x - 0.08, y + 0.05, 0.17, '#9fd3f0');
  ring(ctx, x + 0.1, y - 0.06, 0.15, '#f7a3b5');
  if (occupied) {
    const blink = Math.sin(time * 3) > 0.96;
    ctx.fillStyle = C.ink;
    if (blink) {
      ctx.fillRect(x - 0.14, y - 0.02, 0.1, 0.03);
      ctx.fillRect(x + 0.04, y - 0.02, 0.1, 0.03);
    } else {
      ring(ctx, x - 0.09, y, 0.05, C.ink);
      ring(ctx, x + 0.09, y, 0.05, C.ink);
      ring(ctx, x - 0.08, y - 0.015, 0.015, '#fff');
      ring(ctx, x + 0.1, y - 0.015, 0.015, '#fff');
    }
    ctx.fillStyle = '#7a4724';
    ctx.beginPath();
    ctx.ellipse(x - 0.2, y - 0.14, 0.06, 0.1, -0.5, 0, TAU);
    ctx.ellipse(x + 0.2, y - 0.14, 0.06, 0.1, 0.5, 0, TAU);
    ctx.fill();
  }
}

function pickup(ctx: CanvasRenderingContext2D, c: number, r: number, time: number): void {
  const x = c + 0.5;
  const y = r + 0.5 + Math.sin(time * 4) * 0.05;
  // Glow so it reads as something to grab.
  const pulse = 0.38 + Math.sin(time * 4) * 0.05;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.beginPath();
  ctx.arc(x, y, pulse, 0, TAU);
  ctx.fill();
  pottedPlant(ctx, x, y, 0.75, time * 0.8);
  // Sparkles.
  for (let i = 0; i < 3; i++) {
    const a = time * 2 + (i * TAU) / 3;
    star(ctx, x + Math.cos(a) * 0.42, y + Math.sin(a) * 0.42, 0.07);
  }
}

// --- Characters ------------------------------------------------------------------

function drawCone(ctx: CanvasRenderingContext2D, level: Level, w: Watcher, caught: boolean): void {
  const pts = w.cone(level);
  const s = caught ? 1 : w.suspicion;
  const r = 255;
  const g = Math.round(236 - 160 * s);
  const b = Math.round(140 - 60 * s);
  ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.38 + 0.2 * s})`;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = `rgba(${r}, ${g - 40}, ${b - 60}, 0.6)`;
  ctx.lineWidth = 0.03;
  ctx.stroke();
}

function drawWatcher(ctx: CanvasRenderingContext2D, w: Watcher): void {
  const shirt = SHIRTS[w.id % SHIRTS.length];
  const hair = HAIR[w.id % HAIR.length];
  ctx.save();
  ctx.translate(w.x, w.y);
  ctx.rotate(w.face * DEG);

  // Shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
  ctx.beginPath();
  ctx.ellipse(0.03, 0.05, 0.3, 0.44, 0, 0, TAU);
  ctx.fill();

  // Arms swing while walking.
  const swing = w.walking ? Math.sin(w.step) * 0.12 : 0;
  ring(ctx, 0.02 + swing, -0.36, 0.1, '#f2c59b', C.ink);
  ring(ctx, 0.02 - swing, 0.36, 0.1, '#f2c59b', C.ink);

  // Shoulders.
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
  const y = w.y - 0.78 + (caught ? Math.sin(time * 20) * 0.03 : 0);
  ring(ctx, x, y, 0.3, fill, C.ink);
  // Suspicion fills the bubble's outline.
  if (!caught && w.suspicion > 0) {
    ctx.strokeStyle = '#ef4b4b';
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.arc(x, y, 0.3, -Math.PI / 2, -Math.PI / 2 + TAU * w.suspicion);
    ctx.stroke();
  }
  text1(ctx, text, x, y + 0.02, 0.4, caught ? '#fff' : C.ink);
}

function drawDog(ctx: CanvasRenderingContext2D, dog: Dog, time: number): void {
  if (dog.hidden) return; // drawn as part of the basket

  if (dog.isPlant) {
    // Fully disguised: just a pot plant (with the odd suspicious wiggle).
    const wiggle = Math.sin(time * 1.3) > 0.95 ? Math.sin(time * 40) * 0.08 : 0;
    pottedPlant(ctx, dog.x, dog.y, 1.05, wiggle);
    return;
  }

  ctx.save();
  ctx.translate(dog.x, dog.y);
  ctx.rotate(dog.face * DEG);

  const brown = '#b0703f';
  const dark = '#7a4724';
  const light = '#dba06a';

  ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
  ctx.beginPath();
  ctx.ellipse(0.02, 0.04, 0.42, 0.24, 0, 0, TAU);
  ctx.fill();

  // Paws.
  const st = dog.moving ? Math.sin(dog.step) * 0.07 : 0;
  ring(ctx, 0.14 + st, -0.16, 0.06, dark);
  ring(ctx, 0.14 - st, 0.16, 0.06, dark);
  ring(ctx, -0.22 - st, -0.16, 0.06, dark);
  ring(ctx, -0.22 + st, 0.16, 0.06, dark);

  // Tail.
  ctx.strokeStyle = brown;
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.08;
  ctx.beginPath();
  ctx.moveTo(-0.3, 0);
  ctx.quadraticCurveTo(-0.45, Math.sin(dog.wag) * 0.08, -0.52, Math.sin(dog.wag) * 0.16);
  ctx.stroke();

  // Body.
  ctx.fillStyle = brown;
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.ellipse(-0.06, 0, 0.29, 0.19, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ring(ctx, -0.12, 0.02, 0.09, light);

  // Collar.
  ctx.fillStyle = '#e63b3b';
  ctx.fillRect(0.11, -0.13, 0.06, 0.26);

  // Head.
  ring(ctx, 0.27, 0, 0.16, brown, C.ink);
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.ellipse(0.4, 0, 0.09, 0.08, 0, 0, TAU);
  ctx.fill();
  ring(ctx, 0.48, 0, 0.035, C.ink);

  // Ears flop while running.
  const flap = dog.moving ? Math.sin(dog.step * 0.5) * 0.25 : 0;
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(0.2, -0.15, 0.1, 0.06, -0.6 + flap, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0.2, 0.15, 0.1, 0.06, 0.6 - flap, 0, TAU);
  ctx.fill();

  // A leafy hat once it's carrying the plant disguise.
  if (dog.hasPlant) {
    ctx.fillStyle = '#5cc35e';
    ctx.strokeStyle = '#2a6e33';
    ctx.lineWidth = 0.025;
    for (const a of [-0.7, 0, 0.7]) {
      ctx.save();
      ctx.translate(0.22, 0);
      ctx.rotate(Math.PI + a);
      ctx.beginPath();
      ctx.ellipse(0.12, 0, 0.13, 0.05, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();

  // Leaves growing over the dog while it turns into a plant.
  if (dog.disguise > 0) {
    ctx.globalAlpha = dog.disguise;
    pottedPlant(ctx, dog.x, dog.y, 0.5 + dog.disguise * 0.55, 0);
    ctx.globalAlpha = 1;
  }
}

function drawProgress(ctx: CanvasRenderingContext2D, dog: Dog): void {
  const x = dog.x;
  const y = dog.y - 0.7;
  ring(ctx, x, y, 0.2, '#ffffff', C.ink);
  ctx.strokeStyle = '#3fa34d';
  ctx.lineWidth = 0.08;
  ctx.beginPath();
  ctx.arc(x, y, 0.13, -Math.PI / 2, -Math.PI / 2 + TAU * dog.disguise);
  ctx.stroke();
}

function drawStick(ctx: CanvasRenderingContext2D, v: View): void {
  const s = v.stick!;
  ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.strokeStyle = 'rgba(59, 36, 20, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(s.x0, s.y0, 46, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(s.x, s.y, 20, 0, TAU);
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

function line1(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number): void {
  ctx.beginPath();
  line(ctx, x1, y1, x2, y2);
  ctx.stroke();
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

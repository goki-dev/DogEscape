import { GROUND, WORLD_H, type Bone, type Game, type Obstacle } from './game';

/*
 * Everything is drawn with canvas shapes, in world units. The caller sets the
 * transform so y = 0 is the top of the world and y = WORLD_H the bottom of
 * the screen; on tall screens the sky continues up to y = -topPad.
 */

const TAU = Math.PI * 2;

/** Stable pseudo-random 0..1 for a tile index, so scenery never changes as it scrolls back. */
function hash(i: number, salt: number): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Rounded rectangle path (ctx.roundRect is missing on older iPads). */
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string, rot = 0): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  ctx.fill();
}

export function render(ctx: CanvasRenderingContext2D, g: Game, viewW: number, topPad: number): void {
  drawSky(ctx, viewW, topPad);
  drawClouds(ctx, g.scroll * 0.08 + g.time * 6, viewW);
  drawHills(ctx, g.scroll * 0.15, viewW, 330, '#b9e2a4', 0.003);
  drawHills(ctx, g.scroll * 0.25, viewW, 365, '#97d17f', 0.005);
  drawHouses(ctx, g.scroll * 0.5, viewW);
  drawStreet(ctx, g.scroll, viewW);

  const off = g.dogX - g.scroll; // world x → screen x
  for (const o of g.obstacles) drawObstacle(ctx, o, o.x + off);
  for (const b of g.boneList) drawBone(ctx, b, b.x + off, g.time);

  const showCatcher = g.state !== 'menu' && g.shownLead < 0.98;
  const catcherX = g.dogX - 70 - g.shownLead * 300;
  if (showCatcher) drawCatcher(ctx, catcherX, g.catcherPhase, g.state === 'playing' || g.state === 'caught');

  drawDog(ctx, g);

  if (showCatcher) {
    const drop = g.state === 'caught' || g.state === 'over' ? Math.min(1, g.caughtTime / 0.35) : 0;
    drawNet(ctx, catcherX, g.catcherPhase, drop, g.dogX, g.dog.y);
  }

  for (const p of g.particles) {
    const a = Math.max(0, p.life / p.max);
    const x = p.x + off;
    ctx.globalAlpha = p.kind === 'dust' ? a * 0.6 : a;
    if (p.kind === 'text') {
      ctx.font = `900 ${p.size}px ui-rounded, 'SF Pro Rounded', system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#3b2414';
      ctx.strokeText(p.text ?? '', x, p.y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text ?? '', x, p.y);
    } else {
      const s = p.kind === 'dust' ? p.size * (1.6 - a * 0.6) : p.size;
      ellipse(ctx, x, p.y, s, s, p.color);
    }
  }
  ctx.globalAlpha = 1;
}

// --- Background --------------------------------------------------------------

function drawSky(ctx: CanvasRenderingContext2D, w: number, topPad: number): void {
  const sky = ctx.createLinearGradient(0, -topPad, 0, GROUND);
  sky.addColorStop(0, '#5fb8f2');
  sky.addColorStop(1, '#d4efff');
  ctx.fillStyle = sky;
  ctx.fillRect(0, -topPad, w, GROUND + topPad);

  // Sun with a soft glow.
  const sx = w - 140;
  const glow = ctx.createRadialGradient(sx, 90, 20, sx, 90, 110);
  glow.addColorStop(0, 'rgba(255, 244, 180, 0.9)');
  glow.addColorStop(1, 'rgba(255, 244, 180, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 110, -20, 220, 220);
  ellipse(ctx, sx, 90, 38, 38, '#fff1a8');
}

function drawClouds(ctx: CanvasRenderingContext2D, s: number, w: number): void {
  const tile = 420;
  for (let i = Math.floor(s / tile) - 1; i <= Math.floor((s + w) / tile) + 1; i++) {
    if (hash(i, 1) > 0.7) continue;
    const x = i * tile - s + hash(i, 2) * 200;
    const y = 50 + hash(i, 3) * 130;
    const k = 0.7 + hash(i, 4) * 0.6;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.ellipse(x, y, 46 * k, 22 * k, 0, 0, TAU);
    ctx.ellipse(x + 34 * k, y + 6 * k, 36 * k, 18 * k, 0, 0, TAU);
    ctx.ellipse(x - 34 * k, y + 8 * k, 30 * k, 15 * k, 0, 0, TAU);
    ctx.ellipse(x + 6 * k, y - 16 * k, 28 * k, 20 * k, 0, 0, TAU);
    ctx.fill();
  }
}

function drawHills(ctx: CanvasRenderingContext2D, s: number, w: number, base: number, color: string, f: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, GROUND);
  for (let x = 0; x <= w + 20; x += 20) {
    const u = x + s;
    ctx.lineTo(x, base + Math.sin(u * f) * 26 + Math.sin(u * f * 2.7 + 1) * 12);
  }
  ctx.lineTo(w + 20, GROUND);
  ctx.closePath();
  ctx.fill();
}

const WALLS = ['#f7d6a0', '#f4b3a6', '#a8d8f0', '#c9e4a6', '#e3c6f0', '#fff1b8'];
const ROOFS = ['#c0504d', '#6b4f9e', '#3d6fb6', '#8a5a3b', '#2f7d6d'];

function drawHouses(ctx: CanvasRenderingContext2D, s: number, w: number): void {
  const tile = 250;
  const base = 428;
  for (let i = Math.floor(s / tile) - 1; i <= Math.floor((s + w) / tile) + 1; i++) {
    const x0 = i * tile - s;
    if (hash(i, 5) < 0.78) {
      const hw = 150 + hash(i, 6) * 60;
      const hh = 85 + hash(i, 7) * 45;
      const x = x0 + (tile - hw) / 2;
      const top = base - hh;
      const wall = WALLS[Math.floor(hash(i, 8) * WALLS.length)];
      const roof = ROOFS[Math.floor(hash(i, 9) * ROOFS.length)];

      if (hash(i, 10) < 0.5) {
        ctx.fillStyle = '#8c5a46';
        ctx.fillRect(x + hw * 0.7, top - 52, 18, 40); // chimney
      }
      ctx.fillStyle = wall;
      ctx.fillRect(x, top, hw, hh);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.06)';
      ctx.fillRect(x, top, hw, 10);
      // Roof
      ctx.fillStyle = roof;
      ctx.beginPath();
      ctx.moveTo(x - 14, top + 4);
      ctx.lineTo(x + hw / 2, top - 58);
      ctx.lineTo(x + hw + 14, top + 4);
      ctx.closePath();
      ctx.fill();
      // Door
      const doorX = x + hw * (hash(i, 11) < 0.5 ? 0.2 : 0.62);
      ctx.fillStyle = roof;
      rr(ctx, doorX, base - 46, 28, 46, 6);
      ctx.fill();
      ellipse(ctx, doorX + 21, base - 22, 2.5, 2.5, '#ffd166');
      // Windows
      const winX = doorX < x + hw / 2 ? x + hw * 0.55 : x + hw * 0.14;
      for (const wx of [winX, winX + 40]) {
        if (wx + 30 > x + hw - 6) continue;
        ctx.fillStyle = '#fff';
        ctx.fillRect(wx - 3, top + 24, 36, 34);
        ctx.fillStyle = '#9fd6f5';
        ctx.fillRect(wx, top + 27, 30, 28);
        ctx.fillStyle = '#fff';
        ctx.fillRect(wx + 14, top + 27, 2, 28);
        ctx.fillRect(wx, top + 40, 30, 2);
      }
    } else {
      // Tree
      const x = x0 + tile / 2;
      ctx.fillStyle = '#8a5a3b';
      rr(ctx, x - 8, base - 70, 16, 70, 5);
      ctx.fill();
      ctx.fillStyle = '#4fae5a';
      ctx.beginPath();
      ctx.ellipse(x, base - 100, 46, 40, 0, 0, TAU);
      ctx.ellipse(x - 30, base - 76, 30, 26, 0, 0, TAU);
      ctx.ellipse(x + 30, base - 78, 30, 26, 0, 0, TAU);
      ctx.fill();
    }
  }
}

function drawStreet(ctx: CanvasRenderingContext2D, s: number, w: number): void {
  // Lawn
  ctx.fillStyle = '#7ccf5b';
  ctx.fillRect(0, 426, w, 28);
  ctx.fillStyle = '#69b94b';
  ctx.fillRect(0, 446, w, 8);
  // Sidewalk with slab seams
  ctx.fillStyle = '#e8e1d3';
  ctx.fillRect(0, 454, w, 48);
  ctx.fillStyle = '#cfc5b3';
  const seam = 90;
  for (let x = -(s % seam); x < w; x += seam) ctx.fillRect(x, 454, 3, 48);
  // Curb and road
  ctx.fillStyle = '#b9b0a0';
  ctx.fillRect(0, 502, w, 8);
  ctx.fillStyle = '#5b5f6b';
  ctx.fillRect(0, 510, w, WORLD_H - 510);
  ctx.fillStyle = '#f4f1e6';
  const dash = 140;
  for (let x = -(s % dash); x < w; x += dash) ctx.fillRect(x, 524, 70, 5);
}

// --- Obstacles and pickups ---------------------------------------------------

function drawObstacle(ctx: CanvasRenderingContext2D, o: Obstacle, x: number): void {
  const G = GROUND;
  const { w, h } = o;
  // Contact shadow
  ellipse(ctx, x + w / 2, G, w * 0.6, 5, 'rgba(0, 0, 0, 0.15)');

  switch (o.kind) {
    case 'cone': {
      ctx.fillStyle = '#e8641c';
      rr(ctx, x, G - 7, w, 7, 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x + 6, G - 6);
      ctx.lineTo(x + w / 2 - 3, G - h);
      ctx.lineTo(x + w / 2 + 3, G - h);
      ctx.lineTo(x + w - 6, G - 6);
      ctx.closePath();
      ctx.fillStyle = '#ff7a2f';
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = '#fff';
      ctx.fillRect(x, G - h * 0.62, w, 7);
      ctx.fillRect(x, G - h * 0.35, w, 7);
      ctx.restore();
      break;
    }
    case 'hydrant': {
      ctx.fillStyle = '#b8262b';
      rr(ctx, x + 2, G - 9, w - 4, 9, 2);
      ctx.fill();
      ctx.fillStyle = '#e23b3b';
      rr(ctx, x + 6, G - h + 14, w - 12, h - 22, 3);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + w / 2, G - h + 15, w / 2 - 6, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#b8262b';
      ctx.fillRect(x + w / 2 - 3, G - h, 6, 5);
      rr(ctx, x, G - h + 22, w, 9, 3); // side nozzles
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(x + 9, G - h + 16, 4, h - 28);
      break;
    }
    case 'bin': {
      ctx.fillStyle = '#4f9d69';
      ctx.beginPath();
      ctx.moveTo(x + 4, G - h + 10);
      ctx.lineTo(x + w - 4, G - h + 10);
      ctx.lineTo(x + w - 8, G);
      ctx.lineTo(x + 8, G);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#3f8257';
      for (let i = 1; i < 4; i++) ctx.fillRect(x + (w * i) / 4 - 1.5, G - h + 16, 3, h - 22);
      rr(ctx, x, G - h + 2, w, 10, 4);
      ctx.fill();
      rr(ctx, x + w / 2 - 8, G - h - 3, 16, 6, 3);
      ctx.fill();
      break;
    }
    case 'fence': {
      const n = 5;
      const pw = 14;
      const gap = (w - n * pw) / (n - 1);
      ctx.fillStyle = '#d9d2c5';
      ctx.fillRect(x, G - h + 20, w, 9);
      ctx.fillRect(x, G - 22, w, 9);
      for (let i = 0; i < n; i++) {
        const px = x + i * (pw + gap);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(px, G);
        ctx.lineTo(px, G - h + 10);
        ctx.lineTo(px + pw / 2, G - h);
        ctx.lineTo(px + pw, G - h + 10);
        ctx.lineTo(px + pw, G);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e4ddd0';
        ctx.fillRect(px + pw - 3, G - h + 10, 3, h - 10);
      }
      break;
    }
  }
}

function drawBone(ctx: CanvasRenderingContext2D, b: Bone, x: number, t: number): void {
  const y = b.y + Math.sin(t * 4 + b.phase) * 4;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(t * 2 + b.phase) * 0.25);
  ctx.fillStyle = '#c9b48a';
  drawBoneShape(ctx, 1.5);
  ctx.fillStyle = '#fffaf0';
  drawBoneShape(ctx, 0);
  ctx.restore();
}

function drawBoneShape(ctx: CanvasRenderingContext2D, grow: number): void {
  ctx.beginPath();
  ctx.rect(-14 - grow, -4.5 - grow, 28 + grow * 2, 9 + grow * 2);
  for (const sx of [-14, 14]) {
    for (const sy of [-5, 5]) {
      ctx.moveTo(sx + 6.5 + grow, sy);
      ctx.arc(sx, sy, 6.5 + grow, 0, TAU);
    }
  }
  ctx.fill();
}

// --- The dog -----------------------------------------------------------------

const FUR = '#d9954f';
const FUR_DARK = '#a8692f';
const CREAM = '#f6dcb2';
const NOSE = '#2b1d14';

function drawDog(ctx: CanvasRenderingContext2D, g: Game): void {
  const d = g.dog;
  const caught = g.state === 'caught' || g.state === 'over';
  const running = d.grounded && g.speed > 0 && !caught;

  ctx.save();
  ctx.translate(g.dogX, d.y);
  ellipse(ctx, 0, GROUND - d.y, 34, 6, 'rgba(0, 0, 0, 0.15)'); // shadow stays on the ground
  if (d.invulnerable > 0 && Math.floor(d.invulnerable * 12) % 2 === 0) ctx.globalAlpha = 0.45;

  const sq = d.squash;
  ctx.scale(1 + sq * 0.12, 1 - sq * 0.12);
  if (!d.grounded) ctx.rotate(Math.max(-0.25, Math.min(0.3, d.vy / 2600)));
  const bob = running ? -Math.abs(Math.sin(d.phase)) * 4 : 0;
  ctx.translate(0, bob);

  const p = d.phase;
  const legAngle = (front: boolean, offset: number): number => {
    if (!d.grounded) return front ? -1.0 : 1.0;
    if (!running) return 0;
    return Math.sin(p + offset) * 0.8;
  };
  const leg = (hx: number, angle: number, color: string): void => {
    ctx.save();
    ctx.translate(hx, -30);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    rr(ctx, -4.5, -4, 9, 30, 4.5);
    ctx.fill();
    ellipse(ctx, 1.5, 26, 6, 4, color);
    ctx.restore();
  };

  // Far legs (darker), behind the body
  leg(20, legAngle(true, 0.7), FUR_DARK);
  leg(-20, legAngle(false, Math.PI + 0.7), FUR_DARK);

  // Tail, wagging
  ctx.save();
  ctx.translate(-30, -40);
  ctx.rotate(-0.5 + Math.sin(g.time * 18) * 0.35);
  ctx.strokeStyle = FUR;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-14, -6, -18, -22);
  ctx.stroke();
  ctx.restore();

  // Body
  ellipse(ctx, 0, -36, 34, 17, FUR);
  ellipse(ctx, 4, -27, 22, 8, CREAM);
  ellipse(ctx, -10, -44, 11, 7, FUR_DARK, -0.2);

  // Near legs
  leg(22, legAngle(true, 0), FUR);
  leg(-18, legAngle(false, Math.PI), FUR);

  // Collar and tag
  ctx.save();
  ctx.translate(26, -46);
  ctx.rotate(-0.5);
  ctx.fillStyle = '#e63946';
  rr(ctx, -5, -12, 9, 26, 4);
  ctx.fill();
  ctx.restore();
  ellipse(ctx, 30, -34, 4, 4, '#ffd166');

  // Head
  ctx.save();
  ctx.translate(38, -56);
  ctx.rotate(running ? Math.sin(p * 2) * 0.05 : 0);
  ellipse(ctx, -9, -6, 7, 12, FUR_DARK, 0.4); // far ear
  ellipse(ctx, 0, 0, 17, 16, FUR);
  if (running) ellipse(ctx, 15, 14, 5, 7, '#ff7a8a'); // tongue out
  ellipse(ctx, 15, 6, 13, 9, CREAM);
  ellipse(ctx, 27, 3, 5, 4, NOSE);
  if (g.state === 'caught' || g.state === 'over' || d.invulnerable > 0.8) {
    // Squeezed-shut eyes
    ctx.strokeStyle = NOSE;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(3, -7);
    ctx.lineTo(9, -4);
    ctx.lineTo(3, -1);
    ctx.stroke();
  } else {
    ellipse(ctx, 6, -5, 3.6, 3.6, NOSE);
    ellipse(ctx, 7.2, -6.4, 1.2, 1.2, '#fff');
  }
  // Near ear: flops up in the air
  ctx.save();
  ctx.translate(-6, -12);
  ctx.rotate(0.3 + (d.grounded ? Math.sin(p * 2) * 0.15 : -0.9));
  ellipse(ctx, -3, 10, 7, 14, FUR_DARK);
  ctx.restore();
  ctx.restore();

  ctx.restore();
}

// --- The dog catcher ---------------------------------------------------------

const UNIFORM = '#3a7d44';
const UNIFORM_DARK = '#24502c';
const SKIN = '#f1c27d';

function drawCatcher(ctx: CanvasRenderingContext2D, x: number, phase: number, moving: boolean): void {
  const G = GROUND;
  const swing = moving ? Math.sin(phase) * 0.6 : 0;
  const bob = moving ? -Math.abs(Math.sin(phase)) * 4 : 0;
  ctx.save();
  ctx.translate(x, G + bob);
  ellipse(ctx, 0, -bob, 26, 5, 'rgba(0, 0, 0, 0.15)');

  const limb = (px: number, py: number, angle: number, len: number, width: number, color: string, end: string): void => {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    rr(ctx, -width / 2, -width / 2, width, len + width / 2, width / 2);
    ctx.fill();
    ellipse(ctx, 3, len, width * 0.75, width * 0.5, end);
    ctx.restore();
  };

  limb(0, -48, -swing, 44, 12, '#2f3e46', '#1d2529'); // back leg
  limb(-4, -84, swing * 0.8, 30, 10, UNIFORM_DARK, SKIN); // back arm
  rr(ctx, -15, -94, 30, 50, 10); // body
  ctx.fillStyle = UNIFORM;
  ctx.fill();
  ctx.fillStyle = '#1d2529';
  ctx.fillRect(-15, -52, 30, 5); // belt
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(4, -84, 7, 7); // badge
  limb(0, -48, swing, 44, 12, '#3a4a52', '#1d2529'); // front leg

  // Head and cap
  ellipse(ctx, 2, -106, 13, 13, SKIN);
  ctx.fillStyle = UNIFORM_DARK;
  ctx.beginPath();
  ctx.arc(2, -108, 13.5, Math.PI, 0);
  ctx.fill();
  rr(ctx, 6, -110, 16, 5, 2.5); // brim
  ctx.fill();
  ellipse(ctx, 9, -103, 2, 2, NOSE);
  ctx.restore();
}

/** The catcher's net, drawn after the dog so it can land over it. */
function drawNet(ctx: CanvasRenderingContext2D, x: number, phase: number, drop: number, dogX: number, dogY: number): void {
  const G = GROUND;
  const hand = { x: x + 26, y: G - 76 };
  const idle = { x: x + 70, y: G - 128 + Math.sin(phase * 0.5) * 6 };
  const target = { x: dogX + 6, y: dogY - 40 };
  const e = drop * drop * (3 - 2 * drop);
  const hx = idle.x + (target.x - idle.x) * e;
  const hy = idle.y + (target.y - idle.y) * e;
  const rx = 22 + 14 * e;
  const ry = 26 + 10 * e;

  // Front arm reaching for the pole
  ctx.strokeStyle = UNIFORM;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 4, G - 86);
  ctx.lineTo(hand.x, hand.y);
  ctx.stroke();
  ellipse(ctx, hand.x, hand.y, 6, 6, SKIN);

  // Pole
  ctx.strokeStyle = '#7a5230';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(hand.x - 14, hand.y + 8);
  ctx.lineTo(hx - rx * 0.7, hy + ry * 0.7);
  ctx.stroke();

  // Hoop with mesh
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(hx, hy, rx, ry, -0.5, 0, TAU);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = -60; i <= 60; i += 10) {
    ctx.moveTo(hx + i - 60, hy - 60);
    ctx.lineTo(hx + i + 60, hy + 60);
    ctx.moveTo(hx + i + 60, hy - 60);
    ctx.lineTo(hx + i - 60, hy + 60);
  }
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#555b66';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(hx, hy, rx, ry, -0.5, 0, TAU);
  ctx.stroke();
}

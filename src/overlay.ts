/**
 * Flat things drawn over the 3D view: the speech bubbles over the grown-ups,
 * the plant disguise timer, the red "caught" flash and the joystick.
 */
import type { Game } from './game';
import type { ScreenPoint } from './render3d';

const TAU = Math.PI * 2;
const INK = '#3b2414';

export interface OverlayView {
  dpr: number;
  width: number;
  height: number;
  stick: { x0: number; y0: number; x: number; y: number } | null;
}

export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  game: Game,
  v: OverlayView,
  project: (x: number, h: number, y: number) => ScreenPoint,
): void {
  ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
  ctx.clearRect(0, 0, v.width, v.height);
  if (game.state === 'menu') return;

  for (const w of game.watchers) {
    const caught = game.state === 'caught' && game.catcher === w;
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
    } else continue;
    const p = project(w.x, 2.15, w.y);
    const r = p.tile * 0.36;
    const y = p.y + (caught ? Math.sin(game.time * 20) * p.tile * 0.03 : 0);
    disc(ctx, p.x, y, r, fill, p.tile);
    if (!caught && w.suspicion > 0) {
      ctx.strokeStyle = '#ef4b4b';
      ctx.lineWidth = p.tile * 0.08;
      ctx.beginPath();
      ctx.arc(p.x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * w.suspicion);
      ctx.stroke();
    }
    label(ctx, text, p.x, y + r * 0.05, r * 1.4, caught ? '#ffffff' : INK);
  }

  // Ran into a laser.
  if (game.state === 'caught' && game.zapped) {
    const p = project(game.dog.x, 1.5, game.dog.y);
    const r = p.tile * 0.5;
    const y = p.y + Math.sin(game.time * 20) * p.tile * 0.03;
    disc(ctx, p.x, y, r, '#ef4b4b', p.tile);
    label(ctx, 'Zap!', p.x, y + r * 0.05, r * 0.75, '#ffffff');
  }

  const dog = game.dog;
  if (dog.hasPlant && !dog.hidden && dog.disguise > 0 && dog.disguise < 1) {
    const p = project(dog.x, 1.9, dog.y);
    const r = p.tile * 0.24;
    disc(ctx, p.x, p.y, r, '#ffffff', p.tile);
    ctx.strokeStyle = '#3fa34d';
    ctx.lineWidth = p.tile * 0.1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.62, -Math.PI / 2, -Math.PI / 2 + TAU * dog.disguise);
    ctx.stroke();
  }

  if (game.state === 'caught') {
    const a = Math.max(0, 0.28 * (1 - game.stateTime / 0.6));
    ctx.fillStyle = `rgba(239, 75, 75, ${a})`;
    ctx.fillRect(0, 0, v.width, v.height);
  }

  if (v.stick && game.state === 'playing') {
    const s = v.stick;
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
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, tile: number): void {
  ctx.fillStyle = fill;
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2, tile * 0.045);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.stroke();
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string): void {
  ctx.fillStyle = color;
  ctx.font = `900 ${Math.round(size)}px ui-rounded, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

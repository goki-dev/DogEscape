import './style.css';
import { Sound } from './audio';
import { Game, MIN_VIEW_W, WORLD_H } from './game';
import { render } from './render';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// --- Saved settings (localStorage can throw in Safari private mode) ----------
function load(key: string): string | null {
  try {
    return localStorage.getItem(`dog-escape:${key}`);
  } catch {
    return null;
  }
}
function save(key: string, value: string): void {
  try {
    localStorage.setItem(`dog-escape:${key}`, value);
  } catch {
    // Not saved; the game still works.
  }
}

// --- Setup -------------------------------------------------------------------
const canvas = $<HTMLCanvasElement>('game');
const ctx = canvas.getContext('2d')!;
const sound = new Sound();
sound.muted = load('muted') === '1';
let best = Number(load('best')) || 0;

const game = new Game(sound, showOver);
if (import.meta.env.DEV) Object.assign(window, { game }); // for console debugging

// --- Screens -----------------------------------------------------------------
type Screen = 'menu' | 'pause' | 'over';
const screens: Record<Screen, HTMLElement> = { menu: $('menu'), pause: $('pause'), over: $('over') };
const hud = $('hud');

function show(name: Screen | null): void {
  for (const [key, el] of Object.entries(screens)) el.classList.toggle('hidden', key !== name);
  hud.classList.toggle('hidden', name === 'menu' || name === 'over');
  // A focused button would also "click" when Space is pressed to jump.
  (document.activeElement as HTMLElement | null)?.blur();
}

function updateBestLine(): void {
  $('best-line').textContent = best > 0 ? `Best: ${best}` : '';
}

function startRun(): void {
  sound.unlock();
  game.start();
  show(null);
}

function pause(): void {
  if (game.state !== 'playing') return;
  game.pause();
  show('pause');
}

function resume(): void {
  sound.unlock();
  game.resume();
  show(null);
}

function toMenu(): void {
  game.toMenu();
  updateBestLine();
  show('menu');
}

function showOver(): void {
  const score = game.score;
  const isBest = score > best;
  if (isBest) {
    best = score;
    save('best', String(best));
  }
  $('over-score').textContent = String(score);
  $('over-detail').textContent = `${game.meters} m run · ${game.bones} 🦴`;
  const bestEl = $('over-best');
  bestEl.textContent = isBest ? 'New best!' : `Best: ${best}`;
  bestEl.classList.toggle('new', isBest);
  show('over');
}

$('btn-play').addEventListener('click', startRun);
$('btn-again').addEventListener('click', startRun);
$('btn-menu').addEventListener('click', toMenu);
$('btn-pause').addEventListener('click', pause);
$('btn-resume').addEventListener('click', resume);
$('btn-quit').addEventListener('click', toMenu);

const soundBtn = $('btn-sound');
const paintSound = () => (soundBtn.textContent = sound.muted ? '🔇' : '🔊');
soundBtn.addEventListener('click', () => {
  sound.muted = !sound.muted;
  save('muted', sound.muted ? '1' : '0');
  sound.unlock();
  paintSound();
});
paintSound();
updateBestLine();

// --- Input -------------------------------------------------------------------
canvas.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  sound.unlock();
  game.press();
});

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const jumpKey = e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW';
  if (jumpKey || e.code === 'Enter') e.preventDefault();

  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (game.state === 'playing') pause();
    else if (game.state === 'paused') resume();
    return;
  }
  if (jumpKey && game.state === 'playing') {
    sound.unlock();
    game.press();
  } else if ((jumpKey || e.code === 'Enter') && (game.state === 'menu' || game.state === 'over')) {
    startRun();
  } else if ((jumpKey || e.code === 'Enter') && game.state === 'paused') {
    resume();
  }
});

// iPad Safari ignores user-scalable=no: block pinch and double-tap zoom directly.
const block = (e: Event) => e.preventDefault();
document.addEventListener('gesturestart', block, { passive: false });
document.addEventListener('gesturechange', block, { passive: false });
canvas.addEventListener('touchstart', block, { passive: false });
canvas.addEventListener('touchmove', block, { passive: false });
document.addEventListener('dblclick', block);
canvas.addEventListener('contextmenu', block);

// Pause when the app goes to the background.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause();
    sound.suspend();
  }
});

// --- Sizing ------------------------------------------------------------------
let dpr = 1;
let unit = 1; // CSS pixels per world unit
let viewW = MIN_VIEW_W;
let topPad = 0;

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  // Fit the world's height, but never show less than MIN_VIEW_W across
  // (in portrait the extra room becomes sky).
  unit = Math.min(h / WORLD_H, w / MIN_VIEW_W);
  viewW = w / unit;
  topPad = h / unit - WORLD_H;
  game.setView(viewW);
}
window.addEventListener('resize', resize);
// iPad rotation sometimes reports the old size on the first event.
window.addEventListener('orientationchange', () => setTimeout(resize, 250));
resize();

// --- HUD ---------------------------------------------------------------------
const metersEl = $('meters');
const bonesEl = $('bones');
const leadEl = $('lead-fill');
let shown = '';

function updateHud(): void {
  const lead = Math.round(game.shownLead * 100);
  const key = `${game.meters}|${game.bones}|${lead}`;
  if (key === shown) return;
  shown = key;
  metersEl.textContent = `${game.meters} m`;
  bonesEl.textContent = `🦴 ${game.bones}`;
  leadEl.style.width = `${Math.max(4, lead)}%`;
  leadEl.classList.toggle('danger', lead < 35);
}

// --- Loop --------------------------------------------------------------------
let last = performance.now();
function frame(now: number): void {
  // Clamp so a hitch (or a return from the background) can't skip through obstacles.
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  game.update(dt);
  ctx.setTransform(dpr * unit, 0, 0, dpr * unit, 0, topPad * dpr * unit);
  render(ctx, game, viewW, topPad);
  updateHud();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Offline support is a bonus; the game works without it.
    });
  });
}

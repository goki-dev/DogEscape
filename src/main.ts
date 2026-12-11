import './style.css';
import { Sound } from './audio';
import { Game } from './game';
import { LEVELS, type LevelDef } from './levels';
import { levelDef, levelReady, rememberLevel } from './levelgen';
import { drawOverlay } from './overlay';
import { render, type View } from './render';
import { Scene3D } from './render3d';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// --- Saved progress (localStorage can throw in Safari private mode) -----------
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
// The 3D view, drawn underneath; the flat 2D view if WebGL isn't available.
let scene3d: Scene3D | null = null;
try {
  scene3d = new Scene3D($<HTMLCanvasElement>('scene'));
  scene3d.setPortraits($<HTMLCanvasElement>('busted-face'), $<HTMLCanvasElement>('won-face'));
} catch (err) {
  console.warn('No WebGL, using the flat view', err);
  $('scene').remove();
}
const sound = new Sound();
sound.muted = load('muted') === '1';
/** Highest level the player may pick (0-based). */
let unlocked = Math.max(0, Number(load('unlocked')) || 0);

// Endless levels (after the hand-made ones) are made in a background worker, one level ahead.
const asked = new Set<number>();
/** A level the player asked for that the worker is still making. */
let waiting: number | null = null;
let worker: Worker | null = null;
try {
  worker = new Worker(new URL('./genworker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<{ index: number; def: LevelDef }>) => {
    rememberLevel(e.data.index, e.data.def);
    if (waiting === e.data.index) {
      waiting = null;
      play(e.data.index);
    }
  };
} catch {
  // No workers: levels are made when they're needed instead.
}
function prepare(index: number): void {
  if (!worker || levelReady(index) || asked.has(index)) return;
  asked.add(index);
  worker.postMessage(index);
}
prepare(unlocked);

const game = new Game(sound, { won: onWon, caught: onCaught, restarted: onRestarted });
if (import.meta.env.DEV) Object.assign(window, { game }); // for console debugging

// --- Screens -----------------------------------------------------------------
type Screen = 'menu' | 'levels' | 'pause' | 'won';
const screens: Record<Screen, HTMLElement> = { menu: $('menu'), levels: $('levels'), pause: $('pause'), won: $('won') };
const hud = $('hud');
let levelsReturn: Screen = 'menu';

function show(name: Screen | null): void {
  for (const [key, el] of Object.entries(screens)) el.classList.toggle('hidden', key !== name);
  hud.classList.toggle('hidden', name === 'menu' || name === 'levels');
  (document.activeElement as HTMLElement | null)?.blur();
  stopStick();
}

function play(index: number): void {
  sound.unlock();
  // Still being made in the background: wait for it rather than freeze the page making it here.
  if (worker && asked.has(index) && !levelReady(index)) {
    waiting = index;
    for (const id of ['btn-next', 'btn-play']) {
      const b = $<HTMLButtonElement>(id);
      b.dataset.text ??= b.textContent ?? '';
      b.textContent = 'Building a house…';
      b.disabled = true;
    }
    return;
  }
  for (const id of ['btn-next', 'btn-play']) {
    const b = $<HTMLButtonElement>(id);
    if (b.dataset.text !== undefined) b.textContent = b.dataset.text;
    delete b.dataset.text;
    b.disabled = false;
  }
  game.load(index, levelDef(index));
  show(null);
  prepare(index + 1);
}

function onRestarted(): void {
  const def = game.def;
  $('level-num').textContent = `Level ${game.levelIndex + 1}`;
  $('level-title').textContent = def.name;
  const hint = $('hint');
  hint.textContent = def.hint ?? '';
  hint.classList.toggle('hidden', !def.hint);
  $('busted').classList.add('hidden');
}

function onCaught(): void {
  const el = $('busted');
  // The catcher's face, when it was a watcher (and there's a 3D view to film it in).
  $('busted-face').classList.toggle('hidden', !scene3d || !game.catcher);
  el.classList.remove('hidden');
  // Restart the pop animation.
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  stopStick();
}

function onWon(): void {
  const last = game.levelIndex === LEVELS.length - 1;
  if (game.levelIndex + 1 > unlocked) {
    unlocked = game.levelIndex + 1;
    save('unlocked', String(unlocked));
  }
  $('won-face').classList.toggle('hidden', !scene3d);
  $('won-title').textContent = last ? 'You made it to the park!' : 'Good dog!';
  $('won-detail').textContent = last
    ? `All ${LEVELS.length} levels done! Now the surprise houses begin: a new one every time.`
    : `Level ${game.levelIndex + 1} done.`;
  $('btn-next').textContent = last ? 'Keep going' : 'Next level';
  stopStick();
  setTimeout(() => {
    if (game.state === 'won') show('won');
  }, 700);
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
  show('menu');
}

function openLevels(from: Screen): void {
  levelsReturn = from;
  disarmReset();
  const grid = $('level-grid');
  grid.replaceChildren();
  LEVELS.forEach((def, i) => {
    const b = document.createElement('button');
    b.className = 'level-btn';
    b.textContent = String(i + 1);
    b.title = def.name;
    b.disabled = i > unlocked;
    if (i <= unlocked) b.addEventListener('click', () => play(i));
    else b.setAttribute('aria-label', `Level ${i + 1} (locked)`);
    grid.appendChild(b);
  });
  // Past the hand-made levels: carry on with the endless surprise houses.
  if (unlocked >= LEVELS.length) {
    const b = document.createElement('button');
    b.className = 'level-btn endless';
    b.textContent = `∞ ${unlocked + 1}`;
    b.title = 'Endless surprise houses';
    b.setAttribute('aria-label', `Endless, level ${unlocked + 1}`);
    b.addEventListener('click', () => play(unlocked));
    grid.appendChild(b);
  }
  show('levels');
}

$('btn-play').addEventListener('click', () => play(unlocked));
$('btn-levels').addEventListener('click', () => openLevels('menu'));
$('btn-levels-back').addEventListener('click', () => show(levelsReturn));

// Start over (on the level list): forget every finished level.
// Asks for a second tap to make sure.
const RESET_TEXT = 'Start over from level 1';
const resetBtns = [$<HTMLButtonElement>('btn-reset')];
let resetTimer = 0;
function disarmReset(): void {
  clearTimeout(resetTimer);
  for (const b of resetBtns) {
    b.classList.remove('armed');
    b.textContent = RESET_TEXT;
  }
}
for (const b of resetBtns) {
  b.addEventListener('click', () => {
    if (!b.classList.contains('armed')) {
      disarmReset();
      b.classList.add('armed');
      b.textContent = 'Tap again to start over';
      resetTimer = window.setTimeout(disarmReset, 3000);
      return;
    }
    disarmReset();
    unlocked = 0;
    save('unlocked', '0');
    openLevels(levelsReturn);
  });
}
$('btn-pause').addEventListener('click', pause);
// The restart button opens the pause menu, which has "Restart level" under Resume.
$('btn-restart').addEventListener('click', () => {
  sound.unlock();
  pause();
});
$('btn-pause-restart').addEventListener('click', () => {
  resume();
  game.restart();
});
$('btn-resume').addEventListener('click', resume);
$('btn-pause-levels').addEventListener('click', () => openLevels('pause'));
$('btn-quit').addEventListener('click', toMenu);
$('btn-next').addEventListener('click', () => play(game.levelIndex + 1));
$('btn-won-levels').addEventListener('click', () => openLevels('won'));

const soundBtn = $('btn-sound');
const paintSound = () => (soundBtn.textContent = sound.muted ? '🔇' : '🔊');
soundBtn.addEventListener('click', () => {
  sound.muted = !sound.muted;
  save('muted', sound.muted ? '1' : '0');
  sound.unlock();
  paintSound();
});
paintSound();

// --- Input: drag anywhere for a floating joystick, or arrow keys / WASD ---------
const STICK_RADIUS = 60; // CSS pixels for full speed
let stick: View['stick'] = null;
let stickId: number | null = null;

function stopStick(): void {
  stick = null;
  stickId = null;
  updateMove();
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button > 0 || game.state !== 'playing') return;
  sound.unlock();
  stickId = e.pointerId;
  stick = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
  updateMove();
});

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stickId || !stick) return;
  let dx = e.clientX - stick.x0;
  let dy = e.clientY - stick.y0;
  const d = Math.hypot(dx, dy);
  if (d > STICK_RADIUS) {
    // Drag the base along so reversing direction feels instant.
    const over = d - STICK_RADIUS;
    stick.x0 += (dx / d) * over;
    stick.y0 += (dy / d) * over;
    dx = e.clientX - stick.x0;
    dy = e.clientY - stick.y0;
  }
  stick.x = e.clientX;
  stick.y = e.clientY;
  updateMove();
});

const endStick = (e: PointerEvent) => {
  if (e.pointerId === stickId) stopStick();
};
canvas.addEventListener('pointerup', endStick);
canvas.addEventListener('pointercancel', endStick);

const keys = new Set<string>();
const MOVE_KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, -1],
  KeyW: [0, -1],
  ArrowDown: [0, 1],
  KeyS: [0, 1],
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
};

function updateMove(): void {
  let x = 0;
  let y = 0;
  for (const k of keys) {
    const m = MOVE_KEYS[k];
    if (m) {
      x += m[0];
      y += m[1];
    }
  }
  if (stick) {
    const dx = stick.x - stick.x0;
    const dy = stick.y - stick.y0;
    const d = Math.hypot(dx, dy);
    if (d > 8) {
      // Past a small dead zone, ramp quickly to full speed.
      const s = Math.min(1, 0.35 + (d / STICK_RADIUS) * 0.65);
      x += (dx / d) * s;
      y += (dy / d) * s;
    }
  }
  game.setMove(x, y);
}

window.addEventListener('keydown', (e) => {
  if (MOVE_KEYS[e.code]) {
    e.preventDefault();
    keys.add(e.code);
    sound.unlock();
    updateMove();
    return;
  }
  if (e.repeat) return;
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (game.state === 'playing') pause();
    else if (game.state === 'paused') resume();
  } else if (e.code === 'KeyR' && (game.state === 'playing' || game.state === 'caught')) {
    game.restart();
  } else if (e.code === 'Enter' || e.code === 'Space') {
    e.preventDefault();
    if (game.state === 'menu' && screens.menu.offsetParent !== null) play(unlocked);
    else if (game.state === 'paused') resume();
    else if (game.state === 'won' && !screens.won.classList.contains('hidden')) $('btn-next').click();
  }
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  updateMove();
});
window.addEventListener('blur', () => {
  keys.clear();
  stopStick();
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
const pauseBtn = $('btn-pause');
const view: View = { dpr: 1, width: 0, height: 0, ox: 0, oy: 0, tile: 32, stick: null };

function resize(): void {
  view.width = window.innerWidth;
  view.height = window.innerHeight;
  view.dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(view.width * view.dpr);
  canvas.height = Math.round(view.height * view.dpr);
}
window.addEventListener('resize', resize);
// iPad rotation sometimes reports the old size on the first event.
window.addEventListener('orientationchange', () => setTimeout(resize, 250));
resize();

/** Fit the level between the top bar and the hint line. */
function layout(): void {
  const lvl = game.level;
  // Below the top buttons (which sit inside the iPad's safe area).
  const top = Math.max(90, pauseBtn.getBoundingClientRect().bottom + 12);
  const bottom = 84;
  const side = 12;
  // The outer walls may run a little off the edges: more room for the rooms.
  const cols = lvl.cols - 0.7;
  const rows = lvl.rows - 0.7;
  view.tile = Math.max(8, Math.min((view.width - side * 2) / cols, (view.height - top - bottom) / rows));
  view.ox = (view.width - lvl.cols * view.tile) / 2;
  view.oy = top + (view.height - top - bottom - lvl.rows * view.tile) / 2;
}

// --- Loop --------------------------------------------------------------------
let last = performance.now();
function frame(now: number): void {
  // Clamp so a hitch (or a return from the background) can't skip through walls.
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.05));
  last = now;

  game.update(dt);
  view.stick = stick;
  if (scene3d) {
    const top = Math.max(90, pauseBtn.getBoundingClientRect().bottom + 12);
    scene3d.render(game, { width: view.width, height: view.height, dpr: view.dpr, top, bottom: 84, side: 12 }, dt);
    drawOverlay(ctx, game, view, (x, h, y) => scene3d!.project(x, h, y));
  } else {
    layout();
    render(ctx, game, view);
  }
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

// Dev shortcut: ?level=3 jumps straight into level 3.
if (import.meta.env.DEV) {
  const n = Number(new URLSearchParams(location.search).get('level'));
  if (n >= 1) play(n - 1);
}

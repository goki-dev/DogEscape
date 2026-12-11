// Checks every level can be beaten (see src/solver.ts), and that some endless levels can be made.
// Run: npm run check
import { solve, startSeenAt, type State } from '../src/solver';
import { LEVELS } from '../src/levels';
import { levelDef } from '../src/levelgen';

let failed = false;
LEVELS.forEach((def, i) => {
  const usesPlant = def.map.some((row) => row.includes('p'));
  const win = solve(def, true);
  if (win && process.env.SHOW === String(i + 1)) {
    const path: string[] = [];
    for (let s: State | null = win; s; s = s.prev) path.unshift(`(${s.c},${s.r})${s.crates.length ? ' M' + s.crates.join(' ') : ''}`);
    console.log(path.join('\n'));
  }
  const line = `${String(i + 1).padStart(2)}. ${def.name.padEnd(18)} `;
  if (!win) {
    failed = true;
    console.log(line + 'NOT BEATABLE');
    return;
  }
  const seenAt = startSeenAt(def);
  if (seenAt !== null) {
    failed = true;
    console.log(line + `START NOT SAFE (seen after ${seenAt.toFixed(1)} s)`);
    return;
  }
  let note = `beatable in ${win.t.toFixed(1)} s`;
  if (usesPlant) note += solve(def, false) ? ' (also without the plant)' : ' (needs the plant)';
  console.log(line + note);
});
// Endless levels test themselves as they're made; check a handful come out real, not the fallback.
for (let i = LEVELS.length; i < LEVELS.length + 8; i++) {
  const t0 = performance.now();
  const def = levelDef(i);
  const ms = performance.now() - t0;
  const fallback = def.name.endsWith(' again');
  if (fallback) failed = true;
  console.log(`${String(i + 1).padStart(2)}. ${def.name.padEnd(22)} ${fallback ? 'FELL BACK TO A HAND-MADE LEVEL' : `made in ${ms.toFixed(0)} ms`}`);
}
process.exit(failed ? 1 : 0);

# Dog Escape

Sneak out of the house and get to the park! A top-down stealth puzzle game for the browser,
made for **Safari on iPad** and sized for small kids (big tiles, big buttons, a forgiving spot timer).
It also works on desktop and phones.
TypeScript and Three.js (a 3D toy-style view, with the old flat 2D view as a fallback when WebGL is missing), built with Vite.

## How to play

- **Drag anywhere** to move (a joystick appears under your finger). Keyboard: arrow keys or WASD.
- Reach the **green door** to finish the level.
- Stay out of the yellow **view cones**. If someone sees you for a moment, you're caught and the level restarts.
- **Cabinets**: walk in and nobody can see you.
- **Plant disguise**: pick up the little flowering plant under the golden light (the dog gets a flower crown), then stand still to turn into a pot plant.
  Watchers ignore you even when you're right in front of them, until you move.
- **Toys and travel boxes** lie about the floor. They do nothing, but they bounce, roll and squeak when anyone walks into them.
- **Box stacks** hide you from the grown-ups. Run into one and it topples over into loose boxes, so it can't hide you any more.
- **Lasers**: touch a red beam and you're zapped. Lean on a **metal crate** to push it one tile, and push it into the beam to block it.
  Once a crate blocks a laser, the beam holds it there.
- **Locked doors**: a wooden door in a doorway opens when you step on the **yellow floor button**.
  A grey **metal exit door** (with a red lamp) opens when you press the **red button on the striped post**.
  Once a door is open it stays open, even if you get caught.
- **Start over from level 1** (main menu or Levels) forgets your progress (tap it twice).
- Outside, the time of day moves on every 5 levels: morning (butterflies, birds), afternoon
  (dragonflies, crows), evening (lamps on, a sleeping cat, an owl, the moon in the pond), then round again.
  From level 16 it sometimes rains.
- **R** restarts the level, **P** / **Esc** pauses.

## Levels

There are 20 hand-made levels, easiest first, in [src/levels.ts](src/levels.ts): a tile map plus a list of watchers.
The legend is at the top of that file.
Watchers can stand still, look around, spin, or walk back and forth along a path.
Add `SHOW=12` to `npm run check` to print a winning route for level 12.

`npm run check` proves every level can be beaten (crate pushes, toppled box stacks and lasers included). It searches through space and time against the
real watcher code, and says which levels need the plant disguise. It also checks that standing
still on the start spot is always safe, so players have time to look around and plan.
The solver itself is [src/solver.ts](src/solver.ts).

After level 20 the levels never end: each one is a random house from [src/levelgen.ts](src/levelgen.ts),
with watchers, lasers and box stacks picked at random. Every level is a little harder: a third room from
level 25, more rooms with two traps, and grown-ups who walk, turn and spin faster (up to 1.6 times as fast).
The same level number always makes the same house. Before a house is played, the game runs the solver on it,
so every one can be beaten. The next house is made in a background worker while you play the current one.

## Develop

```sh
npm install
npm run dev     # add ?level=3 to the URL to jump straight to a level
npm run check   # every level can be beaten
npm run build
```

`npm run dev` also prints a network address, so you can open the game on an iPad on the same Wi-Fi.

## Deploy

Pushing to `main` builds the game and publishes it with GitHub Pages (see `.github/workflows/deploy.yml`).
On iPad, **Share → Add to Home Screen** installs it to play full screen.

## Icons

`npm run icons` regenerates the app icons in `public/icons/`.

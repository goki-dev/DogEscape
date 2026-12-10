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
- **Plant disguise**: pick up the little plant, then stand still to turn into a pot plant.
  Watchers ignore you even when you're right in front of them, until you move.
- **R** restarts the level, **P** / **Esc** pauses.

## Levels

Levels live in [src/levels.ts](src/levels.ts): a tile map plus a list of watchers. The legend is at the top of that file.
Watchers can stand still, look around, spin, or walk back and forth along a path.

`npm run check` proves every level can be beaten. It searches through space and time against the
real watcher code, and says which levels need the plant disguise. It also checks that standing
still on the start spot is always safe, so players have time to look around and plan.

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

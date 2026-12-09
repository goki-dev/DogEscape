# Dog Escape

The gate was left open! Run through town, jump over everything and stay ahead of the dog catcher.

A browser game made for **Safari on iPad** (it also works on desktop and phones).
Plain TypeScript and a 2D canvas, built with Vite.

## Controls

- **Tap** anywhere to jump. Tap again in the air to double jump.
- Keyboard: **Space** / **↑** to jump, **P** / **Esc** to pause.

Hitting something lets the catcher get closer. Run cleanly to pull away again. Bones are worth 10 points each.

## Develop

```sh
npm install
npm run dev
```

`npm run dev` also prints a network address, so you can open the game on an iPad on the same Wi-Fi.

## Deploy

Pushing to `main` builds the game and publishes it with GitHub Pages (see `.github/workflows/deploy.yml`).
In the repository settings, set **Pages → Source** to **GitHub Actions**.

On iPad, **Share → Add to Home Screen** installs it to play full screen.

## Icons

`npm run icons` regenerates the app icons in `public/icons/`.

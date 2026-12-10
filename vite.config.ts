import { defineConfig } from 'vite';

// Relative base so the build works at https://<user>.github.io/<repo>/
// regardless of the repository name.
export default defineConfig({
  base: './',
  // Three.js makes one ~600 kB file (160 kB gzipped); fine for a game.
  build: { chunkSizeWarningLimit: 800 },
});

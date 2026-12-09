import { defineConfig } from 'vite';

// Relative base so the build works at https://<user>.github.io/<repo>/
// regardless of the repository name.
export default defineConfig({
  base: './',
});

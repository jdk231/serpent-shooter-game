import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths so the build works from any folder (e.g. GitHub Pages /repo-name/).
  base: './',
  server: { host: true },
  build: {
    target: 'es2020',
    // Phaser is one big chunk; that's expected.
    chunkSizeWarningLimit: 2000,
  },
});

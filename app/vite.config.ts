import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base means the production build works from any folder,
  // including the repository sub-path used by GitHub Pages project sites.
  base: './',
  server: { host: '0.0.0.0', port: 5173 },
  preview: { host: '0.0.0.0', port: 4173 },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsDir: 'bundle',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
  },
});

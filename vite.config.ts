import { defineConfig } from 'vite';

// Three.js is loaded from a CDN at runtime via the import map in index.html so
// it stays out of the app bundle (spec: bundle < 1 MB gzipped, Three.js
// CDN-excluded). It is a dev dependency only for TypeScript types and to let
// Vite's dev server resolve the bare specifier; we externalize it everywhere.
export default defineConfig({
  build: {
    target: 'es2022',
    rollupOptions: {
      external: (id) => id === 'three' || id.startsWith('three/examples/'),
    },
  },
  optimizeDeps: { exclude: ['three'] },
  // Dev server: keep bare 'three' + 'three/addons/*' un-prebundled so the
  // browser resolves them via the import map (CDN), matching the build.
  resolve: { dedupe: ['three'] },
});

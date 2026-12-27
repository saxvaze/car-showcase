import { defineConfig } from 'vite';

// Hot reload is off on purpose: the game keeps a lot of state on the GPU, and a reload in the middle
// of a screenshot run (or a drive) would throw it away.
export default defineConfig({
  server: { hmr: false },
  // Served as it is: bundling it on demand would load a second copy whenever a new add-on is imported.
  optimizeDeps: { exclude: ['three'] },
  build: { target: 'es2023', chunkSizeWarningLimit: 3000 },
});

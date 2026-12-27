import { defineConfig } from 'vitest/config';

// Hot reload is off on purpose: the game keeps a lot of state on the GPU, and a reload in the middle
// of a screenshot run (or a drive) would throw it away.
export default defineConfig({
  server: { hmr: false },
  // Served as it is: bundling it on demand would load a second copy whenever a new add-on is imported.
  optimizeDeps: { exclude: ['three'] },
  // Some tests drive through the city for half an hour of its time; on a busy machine that takes a while.
  test: { testTimeout: 60000 },
  build: { target: 'es2023', chunkSizeWarningLimit: 3000 },
});

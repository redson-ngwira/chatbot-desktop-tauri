import { defineConfig } from 'vite';

// Tauri loads the built static assets from dist/. The dev server is only used
// by `tauri dev`; no Next.js Route Handlers are involved in either mode.
export default defineConfig({
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
  },
});

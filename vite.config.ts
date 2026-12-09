import { defineConfig } from 'vite';

// Tauri loads the built static assets from dist/. The dev server is only used
// by `tauri dev`; no Next.js Route Handlers are involved in either mode.
export default defineConfig({
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    watch: {
      // The repo root otherwise makes Vite watch cargo's target/
      // (tens of thousands of files) and exhaust inotify watches
      // (ENOSPC) before HMR starts. Rust changes are rebuilt and
      // relaunched by `tauri dev` itself, not by Vite.
      ignored: ['**/target/**', '**/src-tauri/**', '**/dist/**', '**/.git/**'],
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
  },
});

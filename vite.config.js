import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const backend = 'http://127.0.0.1:5199';

export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: {
    port: 5173,
    strictPort: true,
    watch: { ignored: ['**/data/**', '**/server/**', '**/src-tauri/**'] },
    proxy: {
      '/api': backend,
      '/video': backend,
      '/foto.jpg': backend,
      '/medios': backend,
      '/ws': { target: backend, ws: true },
    },
  },
});

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    // face-api (tfjs) memang besar (~1.3 MB) tapi sudah dipisah & hanya dimuat di halaman kamera
    chunkSizeWarningLimit: 1500,
  },
  server: {
    // Mode dev: `bun run dev:server` (API :3000) + `bun run dev` (Vite :5173)
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: false },
    },
  },
});

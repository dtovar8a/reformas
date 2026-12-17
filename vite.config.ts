/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { serviceWorker } from './scripts/serviceWorker.mjs';

// base relativa: la web funciona igual en https://usuario.github.io/repositorio/ que en local.
export default defineConfig({
  base: './',
  // El service worker (aplicación instalable y sin conexión) se genera al compilar.
  plugins: [react(), serviceWorker()],
  // En IPv4: con «localhost», Node escucha solo en IPv6 (::1) y algunos navegadores y proxies van a
  // 127.0.0.1 y no conectan. Así funcionan http://localhost:5173 y http://127.0.0.1:5173.
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1' },
  build: {
    // Three.js (vista 3D) y pdf.js ya van en fragmentos aparte que se cargan solo cuando hacen falta.
    chunkSizeWarningLimit: 700,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});

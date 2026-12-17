/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base relativa: la web funciona igual en https://usuario.github.io/repositorio/ que en local.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    // Three.js (vista 3D) y pdf.js ya van en fragmentos aparte que se cargan solo cuando hacen falta.
    chunkSizeWarningLimit: 700,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});

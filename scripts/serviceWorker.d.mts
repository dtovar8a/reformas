import type { Plugin } from 'vite';

/** Genera dist/sw.js al compilar (aplicación instalable y sin conexión). */
export declare function serviceWorker(): Plugin;

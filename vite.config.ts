import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    // Dynamic-import capable browsers are the floor. No module
    // preload polyfill: lazy worlds and panels still load, the
    // polyfill only cost bytes on every first visit.
    target: 'es2020',
    modulePreload: { polyfill: false },
    reportCompressedSize: false,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});

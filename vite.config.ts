/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the app under /vitrine/: the Pages workflow sets VITRINE_BASE.
// Local dev, preview and e2e stay at the root.
export default defineConfig({
  base: process.env.VITRINE_BASE ?? '/',
  plugins: [react()],
  server: { host: '127.0.0.1', port: 4871, strictPort: true },
  preview: { host: '127.0.0.1', port: 4871, strictPort: true },
  test: { include: ['tests/unit/**/*.test.ts', 'src/**/*.test.ts'], environment: 'node' },
});

import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'node22', outDir: 'dist-server',
    lib: { entry: 'server/index.ts', formats: ['es'], fileName: () => 'index.js' },
    rollupOptions: { external: ['zod', 'node:http', 'node:crypto'] },
    minify: false,
  },
});

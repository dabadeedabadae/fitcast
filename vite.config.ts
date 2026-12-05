import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './',
  server: { port: 5174, strictPort: true, host: '127.0.0.1' },
  build: {
    outDir: 'dist',
    sourcemap: true,
    target: 'es2022',
    rollupOptions: { input: { index: path.resolve(here, 'index.html'), garment: path.resolve(here, 'garment.html'), body: path.resolve(here, 'body.html'), importedBody: path.resolve(here, 'imported-body/viewer/index.html') } },
  },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  worker: { format: 'es' },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});

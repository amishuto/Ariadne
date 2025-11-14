import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

const root = resolve(__dirname, 'src');
const projectRoot = resolve(__dirname, '..', '..');

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@ui': resolve(projectRoot, 'src/ui')
    }
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      input: {
        background: resolve(root, 'background/index.ts'),
        content: resolve(root, 'content/index.ts'),
        popup: resolve(root, 'popup/index.html'),
        options: resolve(root, 'options/index.html'),
        worker: resolve(root, 'workers/engine.worker.ts')
      },
      output: {
        entryFileNames: 'src/[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]'
      }
    }
  }
});

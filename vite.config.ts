import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

const src = resolve(__dirname, 'src');

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      input: {
        'src/popup/index': resolve(src, 'popup/index.html'),
        'src/options/index': resolve(src, 'options/index.html'),
        'src/offscreen/offscreen': resolve(src, 'offscreen/offscreen.html'),
        'src/background/index': resolve(src, 'background/index.ts'),
        'src/content/index': resolve(src, 'content/index.ts')
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]'
      }
    }
  }
});

import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    emptyOutDir: true,
    rollupOptions: {
      input: 'src/content/index.ts',
      output: {
        entryFileNames: 'content.js',
        format: 'iife',
      },
    },
  },
});

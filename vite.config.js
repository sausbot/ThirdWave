import { defineConfig } from 'vite';

export default defineConfig({
  root: 'client',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    // During development, forward API calls to the Express server.
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});

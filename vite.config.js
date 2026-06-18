import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  base: '/mentor/',
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: './index.html'
    }
  },
  server: {
    port: 5173,
    open: true,
    // Proxy /mentor/api calls to Express during development
    proxy: {
      '/mentor/api': {
        target: 'http://localhost:5001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/mentor/, ''),
      }
    }
  }
});

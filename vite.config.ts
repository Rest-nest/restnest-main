import path from 'path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  server: {
    proxy: {
      '/api/hostaway': {
        target: 'https://api.hostaway.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/hostaway/, ''),
        secure: true,
      },
    },
  },
});

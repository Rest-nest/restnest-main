import path from 'path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const worker = Boolean(env.VITE_RESTNEST_API_ORIGIN?.trim());
  return {
    base: '/',
    plugins: [react()],
    resolve: {
      // Resolve the Worker data adapters only for a configured Worker deployment.
      extensions: [
        ...(worker ? ['.worker.ts', '.worker.tsx'] : []),
        '.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json',
      ],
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
  };
});

import {existsSync} from 'node:fs';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const disableHmr = process.env.DISABLE_HMR === 'true' || Boolean(process.env.CONTROL_PLANE_PORT);

export default defineConfig(({command}) => ({
  base: command === 'build' ? './' : '/',
  define: {
    'import.meta.env.FLOW_STANDARD_ONLY': JSON.stringify(!existsSync('public/assets/aistudio/f2l-case-scrambles_32dbcfff.json')),
  },
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    hmr: disableHmr ? false : undefined,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/')) return 'vendor-three';
          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/scheduler/')
          ) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/lucide-react/')) return 'vendor-icons';
        },
      },
    },
  },
}));

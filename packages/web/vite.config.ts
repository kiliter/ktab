import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootPkgPath = path.resolve(__dirname, '../../package.json');
const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, 'utf8')) as {
  version?: string;
};
const appVersion = String(
  process.env.KTAB_VERSION || rootPkg.version || '1.2.8'
)
  .trim()
  .replace(/^[vV]/, '');

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __KTAB_APP_VERSION__: JSON.stringify(appVersion),
  },
  server: {
    port: 5178,
    strictPort: false,
    host: true,
    proxy: {
      '/api': {
        target: process.env.KTAB_DEV_API_TARGET || 'http://127.0.0.1:8090',
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: 5178,
    strictPort: false,
    host: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('/node_modules/react/') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }
          if (id.includes('/node_modules/@dnd-kit/')) {
            return 'dnd';
          }
          if (id.includes('/node_modules/pocketbase/')) {
            return 'pocketbase';
          }
        },
      },
    },
  },
});

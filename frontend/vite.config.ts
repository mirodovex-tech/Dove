import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The API is a separate server (backend/, port 3000). During development this
// server forwards API requests to it, so the browser only ever talks to this
// origin and nothing needs to know the backend's address.
const apiTarget = process.env.API_TARGET ?? 'http://127.0.0.1:3000';

const proxy = {
  '/api': { target: apiTarget, changeOrigin: true },
  '/docs': { target: apiTarget, changeOrigin: true },
  '/openapi.json': { target: apiTarget, changeOrigin: true },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // `@/` points at the source root, matching the convention the Swishy
  // components are generated against. Without this their internal imports
  // (`@/lib/swishy-motion`, `@/components/...`) cannot resolve.
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    target: ['es2020', 'chrome80', 'safari14'],
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    // The sandbox preview is served under a generated hostname.
    allowedHosts: true,
    proxy,
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts: true,
    proxy,
  },
});

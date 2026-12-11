import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

// The API the dev server proxies to. In a Sevalla deployment the backend and
// the built SPA share one origin, so the proxy only matters for `npm run dev`.
const API_TARGET = process.env.API_TARGET ?? 'http://127.0.0.1:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
    // changeOrigin is deliberately left off: the backend checks the Origin
    // header against the Host when a request carries the auth cookie, and
    // rewriting Host to the upstream would make the honest browser look like
    // a cross-site attacker.
    proxy: {
      '/api': { target: API_TARGET },
      '/health': { target: API_TARGET },
      '/docs': { target: API_TARGET },
      '/openapi.json': { target: API_TARGET },
    },
  },
});

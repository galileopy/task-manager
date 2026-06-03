import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev: proxy the API so the SPA can call /api/v1/* with no CORS, exactly as it
// will in production (where Nest serves the build from the same origin).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:10000', changeOrigin: true },
    },
  },
});

import { defineConfig, loadEnv } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { normalizeBasePath } from './src/shared/config/basePath.ts';
// Test-server reachability only. DatasetHub health and collection status are separate APIs.
const connectivity: Plugin = {
  name: 'studio-preview-connectivity',
  configurePreviewServer(server) {
    server.middlewares.use('/__studio/health', (request, response, next) => {
      if (request.url !== '/' && request.url !== '') return next();
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
      }
      const body = JSON.stringify({ service: 'EquipmentAIStudio preview', status: 'ok', serverTime: new Date().toISOString() });
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(request.method === 'HEAD' ? undefined : body);
    });
  },
};
export default defineConfig(({mode}) => ({
  plugins: [react(), tailwindcss(), connectivity],
  base: normalizeBasePath(loadEnv(mode, process.cwd(), '').VITE_BASE_PATH || '/'),
  server: { port: 5173, allowedHosts: loadEnv(mode, process.cwd(), '').VITE_PREVIEW_HOST ? [loadEnv(mode, process.cwd(), '').VITE_PREVIEW_HOST] : [] },
}));

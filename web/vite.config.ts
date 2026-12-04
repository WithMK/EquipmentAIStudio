import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import studioConfig from '../config/studio.json' with { type: 'json' };
import { productImagesPlugin } from './server/productImages.ts';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { hubLifecyclePlugin } from './server/hubLifecycle.ts';
import { normalizeBasePath } from './src/shared/config/basePath.ts';
export default defineConfig(({mode}) => ({
  plugins: [react(), tailwindcss(), productImagesPlugin(resolve(fileURLToPath(new URL('../', import.meta.url)), loadEnv(mode, process.cwd(), '').STUDIO_IMAGE_ROOT || studioConfig.productImagesRoot)), hubLifecyclePlugin(loadEnv(mode, process.cwd(), '').HUB_EXE_PATH || process.env.HUB_EXE_PATH || '')],
  base: normalizeBasePath(loadEnv(mode, process.cwd(), '').VITE_BASE_PATH || '/'),
  server: { port: 5173, allowedHosts: loadEnv(mode, process.cwd(), '').VITE_PREVIEW_HOST ? [loadEnv(mode, process.cwd(), '').VITE_PREVIEW_HOST] : [], proxy: {'/api/hub': 'http://127.0.0.1:5180'} },
  preview: { proxy: {'/api/hub': 'http://127.0.0.1:5180'} },
}));

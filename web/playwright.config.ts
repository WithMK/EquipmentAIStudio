import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { originalBytes } from './e2e/imageFixture';
import { defineConfig } from '@playwright/test';
const base = process.env.VITE_BASE_PATH || '/';
const imageRoot=mkdtempSync(join(tmpdir(),'studio-browser-images-'));
mkdirSync(join(imageRoot,'10B224','CSI'),{recursive:true});
writeFileSync(join(imageRoot,'10B224','CSI','csi001.tif'),originalBytes);
process.once('exit',()=>rmSync(imageRoot,{recursive:true,force:true}));
export default defineConfig({
 testDir: './e2e',
 use: { launchOptions: { executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }, baseURL: `http://127.0.0.1:4175${base}`, screenshot:'only-on-failure' },
 projects: [
  { name:'desktop-1920', use:{viewport:{width:1920,height:1080}} },
  { name:'desktop-1440', use:{viewport:{width:1440,height:900}} },
 ],
 webServer: { env:{STUDIO_IMAGE_ROOT:imageRoot}, command:'npm run preview -- --host 127.0.0.1 --port 4175', url:`http://127.0.0.1:4175${base}`, reuseExistingServer:false },
});

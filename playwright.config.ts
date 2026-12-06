import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir:'./tests',testMatch:'*.spec.ts',workers:1,fullyParallel:false,timeout:65_000,retries:0,
  use:{baseURL:'http://127.0.0.1:3410',headless:true,launchOptions:{executablePath:process.env.CHROMIUM_PATH || undefined},trace:'retain-on-failure',video:process.env.RECORD_DEMO === '1' ? {mode:'on',size:{width:1280,height:720}} : 'off'},
  webServer:{command:'node scripts/test-server.mjs',url:'http://127.0.0.1:3410/api/health',timeout:30_000,reuseExistingServer:false,gracefulShutdown:{signal:'SIGTERM',timeout:5_000}},
});

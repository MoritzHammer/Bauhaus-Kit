import { defineConfig } from '@playwright/test';

const PORT = process.env.TEST_PORT || '4181';
export default defineConfig({
  testDir: '.',
  use: { baseURL: `http://127.0.0.1:${PORT}`, locale: 'de-DE', launchOptions: { executablePath: process.env.CHROME_BIN || undefined } },
  webServer: { command: 'node server.mjs', url: `http://127.0.0.1:${PORT}/`, reuseExistingServer: false, env: { PORT } },
});

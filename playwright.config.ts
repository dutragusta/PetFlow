import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45000,
  workers: 2,
  use: {
    baseURL: 'http://localhost:8787',
    headless: true,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run server',
    url: 'http://localhost:8787/api/health',
    timeout: 20000,
    reuseExistingServer: false,
  },
})

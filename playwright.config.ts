import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30000,
  expect: { timeout: 5000 },
  workers: 2,
  retries: 0,
  use: {
    channel: 'chromium',
    locale: 'en-US',
    colorScheme: 'light',
    baseURL: 'http://127.0.0.1:5497',
    viewport: { width: 1366, height: 850 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 5497 --strictPort',
    url: 'http://127.0.0.1:5497',
  },
})

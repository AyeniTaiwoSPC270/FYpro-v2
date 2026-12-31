import process from 'node:process'
import { defineConfig, devices } from '@playwright/test'
import { PORT } from './e2e/settings.js'

// Whole journeys in a real browser: `npm run e2e`. See e2e/README.md.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.js',
  globalTeardown: './e2e/finish.js',
  outputDir: 'node_modules/.cache/e2e-results',
  fullyParallel: true,
  workers: 4,
  forbidOnly: !!process.env.CI,
  timeout: 45000,
  expect: { timeout: 10000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    actionTimeout: 10000,
    baseURL: `http://localhost:${PORT}`,
    ...devices['Pixel 7'], // most students are on a phone
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
  },
  webServer: { command: 'node e2e/server/start.js', url: `http://localhost:${PORT}/`, timeout: 120000, reuseExistingServer: false, stdout: 'ignore', stderr: 'pipe' },
})

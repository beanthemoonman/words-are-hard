import { defineConfig, devices } from '@playwright/test'

const externalBaseURL = process.env.PLAYWRIGHT_BASE_URL

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: externalBaseURL || 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: externalBaseURL
    ? undefined
    : {
        command:
          "cd .. && go run ./cmd/fixturedb -out data/fixture.db && exec go run ./cmd/server -addr 127.0.0.1:4173 -db 'file:data/fixture.db?mode=ro&immutable=1' -rate-burst 1000",
        url: 'http://127.0.0.1:4173/healthz',
        reuseExistingServer: false,
        timeout: 120_000,
      },
})

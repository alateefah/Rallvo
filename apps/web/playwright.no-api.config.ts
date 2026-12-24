import { defineConfig, devices } from '@playwright/test';

// The build with no API configured: the contact section shows the mailto line instead of a form.
// Needs no database or API. Override the port with PLAYWRIGHT_PORT if 3100 is taken.
const port = Number(process.env.PLAYWRIGHT_PORT || 3100);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: './e2e',
  testMatch: 'landing-no-api.spec.ts',
  fullyParallel: true,
  use: { baseURL, trace: 'on-first-retry' },
  webServer: {
    command: `pnpm exec next dev --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ORGANIZER_APP_ENABLED: 'false',
      NEXT_PUBLIC_ORGANIZER_APP_ENABLED: 'false',
      NEXT_PUBLIC_API_URL: '',
      NEXT_PUBLIC_SITE_ENV: 'local',
      NEXT_PUBLIC_SENTRY_DSN: '',
    },
  },
  projects: [
    {
      name: 'mobile',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        isMobile: true,
      },
    },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
});

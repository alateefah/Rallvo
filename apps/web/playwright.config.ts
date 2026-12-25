import { defineConfig, devices } from '@playwright/test';

// Override when port 3000 is taken, e.g. PLAYWRIGHT_PORT=3100 pnpm test:e2e.
// `localhost`, not 127.0.0.1: the API's Origin check compares against FRONTEND_URL exactly.
const port = Number(process.env.PLAYWRIGHT_PORT || 3000);
const apiPort = Number(process.env.PLAYWRIGHT_API_PORT || 3001);
const baseURL = `http://localhost:${port}`;
const apiURL = `http://localhost:${apiPort}`;

// Needs the local services up (`pnpm db:up`: PostgreSQL with migrations applied, and Mailpit) and
// the API's database settings in apps/api/.env. Servers are always started fresh, never reused,
// because they must run with the settings below.
export default defineConfig({
  testDir: './e2e',
  testIgnore: ['**/landing-no-api.spec.ts'],
  fullyParallel: true,
  use: { baseURL, trace: 'on-first-retry' },
  webServer: [
    {
      // The API, with fake payments and email going to Mailpit. No Sentry DSN, so e2e runs never
      // report to Sentry.
      command: 'pnpm --filter @rallvo/api exec nest start',
      url: `${apiURL}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        PORT: String(apiPort),
        APP_ENV: 'local',
        ORGANIZER_APP_ENABLED: 'true',
        PAYMENTS_PROVIDER: 'fake',
        PUSH_PROVIDER: 'fake',
        STRIPE_PRICE_GROUP_PASS: 'price_local_fake',
        FRONTEND_URL: baseURL,
        WEB_URL: baseURL,
        EMAIL_PROVIDER: 'smtp',
        SMTP_URL: 'smtp://localhost:1025',
        EMAIL_FROM: 'Rallvo <noreply@example.test>',
        SENTRY_DSN: '',
        PAYMENTS_RECONCILE_ENABLED: 'false',
        CONTACT_CLEANUP_ENABLED: 'false',
      },
    },
    {
      command: `pnpm exec next dev --port ${port}`,
      url: baseURL,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ORGANIZER_APP_ENABLED: 'true',
        NEXT_PUBLIC_ORGANIZER_APP_ENABLED: 'true',
        NEXT_PUBLIC_API_URL: apiURL,
        NEXT_PUBLIC_SITE_ENV: 'local',
        NEXT_PUBLIC_SENTRY_DSN: '',
      },
    },
  ],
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

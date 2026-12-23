import { withSentryConfig } from '@sentry/nextjs/config';
import type { NextConfig } from 'next';
import { securityHeaders } from './lib/security-headers';
import { assertApiUrlConfigured } from './lib/organizer-app';
import { assertSiteEnvConsistent, getSiteEnv, isIndexable } from './lib/site-env';

assertSiteEnvConsistent();
assertApiUrlConfigured();
const siteEnv = getSiteEnv();
const indexable = isIndexable(siteEnv);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // @rallvo/shared ships TypeScript source; Next compiles it with the app.
  transpilePackages: ['@rallvo/shared'],
  // Resolved once here, where VERCEL_ENV is visible, then inlined into all three
  // runtimes, so browser errors are tagged staging/production like server ones.
  env: { NEXT_PUBLIC_SENTRY_ENVIRONMENT: siteEnv },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders({ indexable }) }];
  },
};

export default withSentryConfig(nextConfig, {
  org: 'rallvo',
  project: 'rallvo-web',
  // Uploads source maps for readable stack traces. Without the token (local
  // builds, CI) the build still succeeds and simply uploads nothing.
  authToken: process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,
  silent: !process.env.CI,
  telemetry: false,
});

import type { NextConfig } from 'next';
import { securityHeaders } from './lib/security-headers';
import { assertSiteEnvConsistent, isIndexable } from './lib/site-env';

assertSiteEnvConsistent();
const indexable = isIndexable();

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // @rallvo/shared ships TypeScript source; Next compiles it with the app.
  transpilePackages: ['@rallvo/shared'],
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders({ indexable }) }];
  },
};

export default nextConfig;

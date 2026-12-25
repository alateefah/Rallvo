import { buildManifest, manifestResponse } from '@/lib/manifest';

export function GET() {
  return manifestResponse(buildManifest({ startUrl: '/outings', scope: '/outings' }));
}

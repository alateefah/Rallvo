import { buildManifest, isOutingId, manifestResponse } from '@/lib/manifest';

export async function GET(_req: Request, { params }: { params: Promise<{ outingId: string }> }) {
  const { outingId } = await params;
  if (!isOutingId(outingId)) return new Response('Not found', { status: 404 });
  const path = `/g/${outingId}`;
  return manifestResponse(buildManifest({ startUrl: path, scope: path }));
}

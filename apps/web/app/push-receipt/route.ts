import { getApiUrl } from '@/lib/organizer-app';

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const noContent = () => new Response(null, { status: 204 });
const notAllowed = () => new Response(null, { status: 405, headers: { Allow: 'POST' } });

/** Forwards a device receipt from the service worker to the API. Always 204; never throws. */
export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const token =
      typeof body === 'object' && body !== null ? (body as { token?: unknown }).token : null;
    if (typeof token !== 'string' || !TOKEN.test(token)) return noContent();
    await fetch(`${getApiUrl()}/v1/push/receipts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // The receipt is best effort and its answer is ignored.
  }
  return noContent();
}

export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;

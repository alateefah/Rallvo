/**
 * Whether organizer pages can work on this request. The API only accepts the browser origin set in
 * its FRONTEND_URL, which matches NEXT_PUBLIC_APP_URL. So a Vercel preview served on its own
 * *.vercel.app address cannot sign in, but staging, which is itself a preview build on some Vercel
 * plans, can when it is reached on its configured address.
 */
export function organizerHostAllowed(
  requestHost: string | null | undefined,
  appUrl: string | undefined = process.env.NEXT_PUBLIC_APP_URL,
  vercelEnv: string | undefined = process.env.VERCEL_ENV,
): boolean {
  if (vercelEnv !== 'preview') return true;
  if (!appUrl || !requestHost) return false;
  try {
    return new URL(appUrl).host.toLowerCase() === requestHost.toLowerCase();
  } catch {
    return false;
  }
}

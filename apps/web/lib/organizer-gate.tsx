import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { preload } from 'react-dom';
import { SiteFooter } from '@/components/landing/site-footer';
import { SiteNav } from '@/components/landing/site-nav';
import { GALLERY_LINK } from '@/components/landing/home-styles';
import { homeFontVariables } from '@/lib/home-fonts';
import { organizerHostAllowed } from '@/lib/organizer-host';

/**
 * The checks every organizer-app layout shares (the organizer pages and the guest pages): the
 * ORGANIZER_APP_ENABLED flag (404 when off) and the host check. Returns the page on the home
 * fonts and cream, or the "isn't available on previews" screen. The calling layout must export
 * `dynamic = 'force-dynamic'`: the flag is read per request, because a build-time NEXT_PUBLIC_
 * value would be frozen into the bundle.
 */
export async function organizerGate(
  children: ReactNode,
  audience: 'organizer' | 'guest' = 'organizer',
): Promise<ReactNode> {
  if (process.env.ORGANIZER_APP_ENABLED !== 'true') notFound();

  preload('/fonts/sentient/Sentient-Light.woff2', {
    as: 'font',
    type: 'font/woff2',
    crossOrigin: 'anonymous',
  });
  const wrapper = `${homeFontVariables} font-home-sans min-h-screen bg-cream text-ink-soft`;

  // A preview on its own *.vercel.app address cannot sign in (the API only accepts the configured
  // app origin). Staging is a preview build on some Vercel plans, so it is allowed on its address.
  if (!organizerHostAllowed((await headers()).get('host'))) {
    return (
      <div className={`${wrapper} flex flex-col`}>
        <SiteNav tone="home" homeLinks />
        <main className="mx-auto flex w-full max-w-[640px] flex-1 flex-col gap-4 px-6 py-16">
          {audience === 'guest' ? (
            <>
              <h1 className="font-home-display text-3xl font-light text-ink">
                Invites don&apos;t work on previews
              </h1>
              <p>
                Open the invite link on the staging site, or ask the organizer for a link to it.
              </p>
            </>
          ) : (
            <>
              <h1 className="font-home-display text-3xl font-light text-ink">
                Sign-in isn&apos;t available on previews
              </h1>
              <p>
                Organizer sign-in works on the staging site. Continue there:{' '}
                <a className={GALLERY_LINK} href="https://staging.rallvo.com">
                  staging.rallvo.com
                </a>
              </p>
            </>
          )}
        </main>
        <SiteFooter tone="home" photoCredit={false} />
      </div>
    );
  }

  return <div className={`${wrapper} flex flex-col`}>{children}</div>;
}

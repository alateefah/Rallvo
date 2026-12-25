import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { preload } from 'react-dom';
import { SiteFooter } from '@/components/landing/site-footer';
import { SiteNav } from '@/components/landing/site-nav';
import { GALLERY_LINK } from '@/components/landing/home-styles';
import { homeFontVariables } from '@/lib/home-fonts';
import { organizerHostAllowed } from '@/lib/organizer-host';

// The flag is read per request: a build-time NEXT_PUBLIC_ value would be frozen into the bundle.
export const dynamic = 'force-dynamic';

export default async function OrganizerLayout({ children }: { children: React.ReactNode }) {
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
          <h1 className="font-home-display text-3xl font-light text-ink">
            Sign-in isn&apos;t available on previews
          </h1>
          <p>
            Organizer sign-in works on the staging site. Continue there:{' '}
            <a className={GALLERY_LINK} href="https://staging.rallvo.com">
              staging.rallvo.com
            </a>
          </p>
        </main>
        <SiteFooter tone="home" photoCredit={false} />
      </div>
    );
  }

  return <div className={`${wrapper} flex flex-col`}>{children}</div>;
}

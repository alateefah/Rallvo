import { SiteFooter } from '@/components/landing/site-footer';
import { SiteNav } from '@/components/landing/site-nav';
import { organizerGate } from '@/lib/organizer-gate';

// The flag is read per request: a build-time NEXT_PUBLIC_ value would be frozen into the bundle.
export const dynamic = 'force-dynamic';

export default async function GuestLayout({ children }: { children: React.ReactNode }) {
  return organizerGate(
    <>
      <SiteNav tone="home" homeLinks />
      <main className="mx-auto w-full max-w-[640px] flex-1">{children}</main>
      <SiteFooter tone="home" photoCredit={false} />
    </>,
    'guest',
  );
}

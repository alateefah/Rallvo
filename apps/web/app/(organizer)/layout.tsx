import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { Brand } from '@/components/brand';
import { organizerHostAllowed } from '@/lib/organizer-host';

// The flag is read per request: a build-time NEXT_PUBLIC_ value would be frozen into the bundle.
export const dynamic = 'force-dynamic';

export default async function OrganizerLayout({ children }: { children: React.ReactNode }) {
  if (process.env.ORGANIZER_APP_ENABLED !== 'true') notFound();

  // A preview on its own *.vercel.app address cannot sign in (the API only accepts the configured
  // app origin). Staging is a preview build on some Vercel plans, so it is allowed on its address.
  if (!organizerHostAllowed((await headers()).get('host'))) {
    return (
      <main className="mx-auto flex min-h-screen max-w-[640px] flex-col gap-4 px-6 py-16">
        <Brand />
        <h1 className="text-3xl font-bold">Sign-in isn&apos;t available on previews</h1>
        <p className="text-slate">
          Organizer sign-in works on the staging site. Continue there:{' '}
          <a className="font-bold underline" href="https://staging.rallvo.com">
            staging.rallvo.com
          </a>
        </p>
      </main>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line-soft px-5 py-4">
        <div className="mx-auto max-w-[640px]">
          <Brand />
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col">{children}</div>
    </div>
  );
}

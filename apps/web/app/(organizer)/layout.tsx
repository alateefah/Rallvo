import { organizerGate } from '@/lib/organizer-gate';

export const metadata = { manifest: '/manifest.webmanifest' };

// The flag is read per request: a build-time NEXT_PUBLIC_ value would be frozen into the bundle.
export const dynamic = 'force-dynamic';

export default async function OrganizerLayout({ children }: { children: React.ReactNode }) {
  return organizerGate(children);
}

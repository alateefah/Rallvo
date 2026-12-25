'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Brand } from '@/components/brand';
import { GALLERY_FOCUS, GALLERY_LINK } from '@/components/landing/home-styles';
import { apiFetch } from '@/lib/api';
import { useMe } from '@/lib/use-me';

/** The organizer header: same bar as the homepage, with My outings, the name and Sign out. */
export function OrganizerNav() {
  const router = useRouter();
  const pathname = usePathname();
  const { organizer } = useMe();

  async function signOut() {
    try {
      await apiFetch('/auth/sign-out', { method: 'POST' });
    } catch {
      // Leave anyway: the sign-in page will show the right state.
    }
    router.replace('/sign-in');
  }

  return (
    <div className="sticky top-0 z-40 border-b border-rule bg-cream text-ink">
      <nav
        aria-label="Organizer"
        className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 md:px-8"
      >
        <Link href="/" aria-label="Rallvo home" className={`shrink-0 ${GALLERY_FOCUS}`}>
          <Brand weight="medium" />
        </Link>
        <div className="ml-4 flex min-w-0 flex-1 items-center justify-end gap-3 text-sm md:gap-6">
          <Link
            href="/outings"
            aria-current={pathname === '/outings' ? 'page' : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap ${GALLERY_LINK}`}
          >
            My outings
          </Link>
          <span className="min-w-0 max-w-[40vw] flex-initial truncate text-muted">
            {organizer?.name ?? ''}
          </span>
          <button
            type="button"
            onClick={signOut}
            className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap ${GALLERY_LINK}`}
          >
            Sign out
          </button>
        </div>
      </nav>
    </div>
  );
}

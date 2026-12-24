'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { OutingResponse } from '@rallvo/shared';
import { Alert } from '@/components/ui/alert';
import { OutingStatusBadge } from '@/components/organizer/outing-status-badge';
import { textLink } from '@/components/organizer/page-bar';
import { apiFetch } from '@/lib/api';
import { formatRange, timeZoneLabel } from '@/lib/outing-format';
import { useApiData } from '@/lib/use-api-data';
import { useMe } from '@/lib/use-me';

const card = 'flex flex-col gap-1.5 rounded-2xl border border-line-soft bg-white p-4';

export default function OutingsPage() {
  const router = useRouter();
  const { organizer } = useMe();
  const { data: outings, error, loading } = useApiData<OutingResponse[]>('/outings');
  const now = new Date();

  async function signOut() {
    try {
      await apiFetch('/auth/sign-out', { method: 'POST' });
    } catch {
      // Leave anyway: the sign-in page will show the right state.
    }
    router.replace('/sign-in');
  }

  return (
    <div className="flex flex-col gap-3.5 px-5 py-4">
      <div className="flex min-h-11 items-center justify-end text-sm text-slate">
        {organizer && (
          <span>
            {organizer.name} ·{' '}
            <button type="button" onClick={signOut} className={`${textLink} text-ink`}>
              Sign out
            </button>
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[26px] font-bold">My outings</h1>
        <Link
          href="/outings/new"
          className="inline-flex min-h-11 items-center rounded-full bg-coral-ink px-4 text-[15px] font-bold text-white hover:bg-coral-deep"
        >
          New outing
        </Link>
      </div>

      {loading && <p className="text-slate">Loading your outings…</p>}
      {!!error && (
        <Alert role="alert" className="font-bold">
          We couldn&apos;t load your outings. Refresh the page to try again.
        </Alert>
      )}
      {outings && outings.length === 0 && (
        <p className="text-slate">You have no outings yet. Choose New outing to plan one.</p>
      )}
      {outings?.map((outing) => {
        const range = `${formatRange(outing.startsAt, outing.endsAt, outing.timeZone)} · ${timeZoneLabel(outing.timeZone)}`;
        const pastUnpaid =
          !outing.hasEntitlement && new Date(outing.startsAt).getTime() <= now.getTime();
        return (
          <Link key={outing.id} href={`/outings/${outing.id}`} className={`${card} no-underline`}>
            <span className="flex items-start justify-between gap-2">
              <span className="text-base font-bold">{outing.name}</span>
              <OutingStatusBadge outing={outing} now={now} className="shrink-0" />
            </span>
            <span className="text-sm text-slate">
              {pastUnpaid ? 'Not paid. Edit the dates to pay.' : range}
            </span>
          </Link>
        );
      })}
      <p className="text-[13px] leading-5 text-slate">
        Only you can see these outings. Inviting other adults comes once an outing is paid.
      </p>
    </div>
  );
}

'use client';

import Link from 'next/link';
import type { OutingResponse } from '@rallvo/shared';
import { GalleryButtonLink } from '@/components/organizer/gallery/gallery-button';
import { CARD_CLASS, TITLE_CLASS } from '@/components/organizer/gallery/gallery-classes';
import { Notice } from '@/components/organizer/gallery/notice';
import { OutingStatusBadge } from '@/components/organizer/outing-status-badge';
import { GALLERY_FOCUS } from '@/components/landing/home-styles';
import { formatRange, timeZoneLabel } from '@/lib/outing-format';
import { useApiData } from '@/lib/use-api-data';

export default function OutingsPage() {
  const { data: outings, error, loading } = useApiData<OutingResponse[]>('/outings');
  const now = new Date();

  return (
    <div className="flex flex-col gap-5 px-5 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={TITLE_CLASS}>My outings</h1>
        <GalleryButtonLink href="/outings/new" className="min-h-11">
          New outing
        </GalleryButtonLink>
      </div>

      {loading && <p className="text-slate">Loading your outings…</p>}
      {!!error && (
        <Notice role="alert" className="font-medium">
          We couldn&apos;t load your outings. Refresh the page to try again.
        </Notice>
      )}
      {outings && outings.length === 0 && (
        <p className="rounded-sm bg-sand p-6 font-home-display text-xl font-light text-ink">
          You have no outings yet. Choose New outing to plan one.
        </p>
      )}
      {outings && outings.length > 0 && (
        <div className={`${CARD_CLASS} flex flex-col`}>
          {outings.map((outing) => {
            // Unpaid and over: it can only be paid after its dates change.
            const pastUnpaid =
              !outing.hasEntitlement && new Date(outing.endsAt).getTime() <= now.getTime();
            return (
              <Link
                key={outing.id}
                href={`/outings/${outing.id}`}
                className={`flex flex-col gap-1.5 border-b border-rule p-4 no-underline last:border-b-0 ${GALLERY_FOCUS}`}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0 break-words font-home-display text-[22px] font-light leading-tight text-ink">
                    {outing.name}
                  </span>
                  <OutingStatusBadge outing={outing} now={now} className="shrink-0" />
                </span>
                <span className="text-sm text-muted">
                  {pastUnpaid ? (
                    'Not paid. Edit the dates to pay.'
                  ) : (
                    <>
                      <span className="font-home-mono text-ink">
                        {formatRange(outing.startsAt, outing.endsAt, outing.timeZone)}
                      </span>{' '}
                      <span>· {timeZoneLabel(outing.timeZone)}</span>
                    </>
                  )}
                </span>
              </Link>
            );
          })}
        </div>
      )}
      <p className="text-[13px] leading-5 text-slate">
        Only you can see these outings. Inviting other adults comes once an outing is paid.
      </p>
    </div>
  );
}

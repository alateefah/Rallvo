'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { OutingResponse } from '@rallvo/shared';
import { Notice } from '@/components/organizer/gallery/notice';
import { TITLE_CLASS } from '@/components/organizer/gallery/gallery-classes';
import { OutingForm } from '@/components/organizer/outing-form';
import { PageBar, textLink } from '@/components/organizer/page-bar';
import { isHeldForReview } from '@/lib/outing-state';
import { useApiData } from '@/lib/use-api-data';

export default function EditOutingPage() {
  const { id } = useParams<{ id: string }>();
  const { data: outing, error, loading } = useApiData<OutingResponse>(`/outings/${id}`);

  const held = !!outing && isHeldForReview(outing);
  const paused = outing && (held || outing.hasOpenCheckout || outing.status === 'payment_pending');
  const over = outing && (outing.status === 'expired' || outing.status === 'completed');

  return (
    <>
      <PageBar />
      <div className="flex flex-col gap-4 px-5 py-6">
        <h1 className={TITLE_CLASS}>Edit outing</h1>
        {loading && <p className="text-slate">Loading…</p>}
        {!!error && (
          <Notice role="alert">
            We couldn&apos;t load this outing. Go back to My outings and try again.
          </Notice>
        )}
        {(paused || over) && (
          <>
            <Notice role="status">
              {over
                ? 'This outing has ended, so it can no longer be edited.'
                : held
                  ? "We're checking a payment for this outing, so it can't be edited right now. You don't need to do anything."
                  : "This outing can't be edited while a payment is in progress. Continue or cancel the checkout first."}
            </Notice>
            <Link href={`/outings/${outing.id}`} className={textLink}>
              Back to my outing
            </Link>
          </>
        )}
        {outing && !paused && !over && <OutingForm mode="edit" outing={outing} />}
      </div>
    </>
  );
}

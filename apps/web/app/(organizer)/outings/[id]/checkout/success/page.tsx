'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import type { OutingResponse } from '@rallvo/shared';
import { GalleryButtonLink } from '@/components/organizer/gallery/gallery-button';
import { CARD_CLASS } from '@/components/organizer/gallery/gallery-classes';
import { Notice } from '@/components/organizer/gallery/notice';
import { PageBar } from '@/components/organizer/page-bar';
import { ApiError } from '@/lib/api';
import { isEntitled, isHeldForReview } from '@/lib/outing-state';
import { useAuthedApi } from '@/lib/use-authed-api';

const POLL_MS = 2000;
const SLOW_POLL_MS = 10_000;
const SLOW_POLL_AFTER_MS = 5 * 60_000;
const SLOW_NOTE_AFTER_MS = 60_000;

const card = `flex flex-col gap-3 p-6 ${CARD_CLASS}`;
const title = 'font-home-display font-light text-[26px] leading-tight text-ink';
const body = 'text-[15px] leading-[22px] text-slate';

export default function CheckoutSuccessPage() {
  const { id } = useParams<{ id: string }>();
  const call = useAuthedApi();
  const [outing, setOuting] = useState<OutingResponse | null>(null);
  const [slow, setSlow] = useState(false);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();

    async function poll() {
      let done = false;
      try {
        const latest = await call<OutingResponse>(`/outings/${id}`);
        if (stopped) return;
        setOuting(latest);
        // Stop when the pass exists, a payment is held for checking, or the checkout is over
        // without a payment (the outing is a draft again).
        done =
          isEntitled(latest) ||
          isHeldForReview(latest) ||
          (latest.status === 'draft' && !latest.hasOpenCheckout);
      } catch (e) {
        if (stopped) return;
        if (e instanceof ApiError && e.status === 401) return; // useAuthedApi sends them to sign-in
        if (e instanceof ApiError && e.status === 404) return void setNotFound(true);
        // Any other failure: keep trying, the payment may still be on its way.
      }
      if (done) return;
      const elapsed = Date.now() - startedAt;
      if (elapsed >= SLOW_NOTE_AFTER_MS) setSlow(true);
      timer = setTimeout(poll, elapsed >= SLOW_POLL_AFTER_MS ? SLOW_POLL_MS : POLL_MS);
    }

    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [id, call]);

  const back = (
    <GalleryButtonLink href={`/outings/${id}`} variant="quiet" className="self-start">
      Back to my outing
    </GalleryButtonLink>
  );

  if (notFound) {
    return (
      <>
        <PageBar />
        <div className="flex flex-col gap-3.5 px-5 py-7">
          <Notice role="alert">We couldn&apos;t find this outing. Go back to My outings.</Notice>
        </div>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-3.5 px-5 py-7">
      {outing && isEntitled(outing) ? (
        <div className="flex flex-col gap-3 rounded-sm bg-teal-tint p-6" role="status">
          <h1 className={title}>Payment confirmed</h1>
          <p className="text-[15px] leading-[22px] text-teal-deep">
            {outing.name} is paid. Next: invite the adults in your group.
          </p>
          <GalleryButtonLink href={`/outings/${id}#group`} className="self-start">
            Go to my outing
          </GalleryButtonLink>
        </div>
      ) : outing && isHeldForReview(outing) ? (
        <div className="flex flex-col gap-3 p-6" role="status">
          <h1 className={title}>We&apos;re checking a payment for this outing.</h1>
          <p className={body}>
            You don&apos;t need to do anything right now. Your outing unlocks once we&apos;ve
            confirmed it.
          </p>
          {back}
        </div>
      ) : outing && outing.status === 'draft' && !outing.hasOpenCheckout ? (
        <div className={card} role="status">
          <h1 className={title}>Payment wasn&apos;t completed. You weren&apos;t charged.</h1>
          <p className={body}>You can pay whenever you&apos;re ready.</p>
          {back}
        </div>
      ) : (
        <>
          <div className={card}>
            <div className="flex items-center gap-2.5">
              <svg
                aria-hidden="true"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                className="shrink-0 text-teal motion-safe:animate-spin"
              >
                <path d="M21 12a9 9 0 1 1-3-6.7" />
              </svg>
              <h1 className={title}>Confirming your payment…</h1>
            </div>
            <p className={body}>
              Stripe is telling us it went through. This usually takes a few seconds. Your outing
              unlocks only once we&apos;ve confirmed it.
            </p>
          </div>
          {slow && (
            <p role="status" className="text-[13px] leading-5 text-slate">
              This is taking longer than usual. Refresh in a minute. Your outing unlocks once we
              confirm the payment.
            </p>
          )}
        </>
      )}
    </div>
  );
}

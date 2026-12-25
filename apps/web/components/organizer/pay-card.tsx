'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { GROUP_PASS, PRICE_TAX_NOTE, formatCad, type OutingResponse } from '@rallvo/shared';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { GALLERY_BUTTON_QUIET_ON_SAND } from '@/components/landing/home-styles';
import { Notice } from '@/components/organizer/gallery/notice';
import { ApiError } from '@/lib/api';
import { cancelCheckoutErrorMessage, checkoutErrorMessage } from '@/lib/outing-errors';
import { formatDay } from '@/lib/outing-format';
import { isEntitled, isHeldForReview } from '@/lib/outing-state';
import { redirectTo } from '@/lib/navigate';
import { useAuthedApi } from '@/lib/use-authed-api';

const SUPPORT = 'hello@rallvo.com';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const editLink = 'inline-flex min-h-11 items-center font-medium underline';

type Call = ReturnType<typeof useAuthedApi>;

/** Posts to checkout. One short retry when another request is still creating the session. */
async function startCheckout(call: Call, outingId: string): Promise<string> {
  const path = `/outings/${outingId}/checkout`;
  try {
    return (await call<{ url: string }>(path, { method: 'POST' })).url;
  } catch (error) {
    if (!(error instanceof ApiError && error.code === 'checkout_in_progress')) throw error;
    await sleep(1000);
    return (await call<{ url: string }>(path, { method: 'POST' })).url;
  }
}

export function PayCard({
  outing,
  onChanged,
}: {
  outing: OutingResponse;
  /** Called after the outing may have changed (checkout cancelled), so the page reloads it. */
  onChanged: () => void;
}) {
  const call = useAuthedApi();
  const [pending, setPending] = useState<'pay' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const price = formatCad(GROUP_PASS.amountMinor);
  // Pay stays open after the start; only an ended outing can't be paid for.
  const ended = new Date(outing.endsAt).getTime() <= Date.now();
  const startAhead = new Date(outing.startsAt).getTime() > Date.now();

  // Back from Stripe can restore this page from the back/forward cache with the button
  // still pending. Make it usable again.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setPending(null);
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  async function pay() {
    if (pending) return;
    setPending('pay');
    setError(null);
    try {
      redirectTo(await startCheckout(call, outing.id));
      // Stay in the pending state: the browser is leaving for Stripe.
    } catch (e) {
      setError(checkoutErrorMessage(e));
      setPending(null);
    }
  }

  async function cancelCheckout() {
    if (pending) return;
    setPending('cancel');
    setError(null);
    try {
      await call(`/outings/${outing.id}/checkout/cancel`, { method: 'POST' });
      onChanged();
    } catch (e) {
      setError(cancelCheckoutErrorMessage(e));
    }
    setPending(null);
  }

  if (isEntitled(outing)) {
    const nameEditable = outing.status !== 'active' && outing.status !== 'expired';
    return (
      <div className="rounded-sm bg-teal-tint p-6 text-teal-deep">
        <p className="text-lg font-medium">
          Paid · Group Pass active from {formatDay(outing.startsAt, outing.timeZone)}
        </p>
        <p className="mt-2 text-sm leading-5">
          Dates are locked because the pass covers them.{' '}
          {nameEditable
            ? 'You can still change the name, destination and venue contact.'
            : 'You can still change the destination and venue contact.'}
        </p>
      </div>
    );
  }

  if (isHeldForReview(outing)) {
    return (
      <div className="rounded-sm border border-rule p-6">
        <p className="text-lg font-medium text-ink">
          We&apos;re checking a payment for this outing.
        </p>
        <p className="mt-2 text-sm leading-5 text-slate">
          You don&apos;t need to do anything right now. If you have questions, email{' '}
          <a className={editLink} href={`mailto:${SUPPORT}`}>
            {SUPPORT}
          </a>
          .
        </p>
      </div>
    );
  }

  if (outing.hasOpenCheckout || outing.status === 'payment_pending') {
    return (
      <div className="flex flex-col gap-3 rounded-sm bg-sand p-6 text-ink">
        <p className="text-lg font-medium">Your checkout is open</p>
        {ended ? (
          <Notice>This outing has ended. Cancel checkout, then edit the dates to pay.</Notice>
        ) : (
          <>
            <p className="text-sm leading-[21px] text-slate">
              Finish paying on Stripe, or cancel the checkout to edit the outing again.
            </p>
            <GalleryButton onClick={pay} disabled={pending !== null}>
              {pending === 'pay' ? 'Opening Stripe…' : 'Continue to payment'}
            </GalleryButton>
          </>
        )}
        <GalleryButton
          variant="quiet"
          onClick={cancelCheckout}
          disabled={pending !== null}
          className={GALLERY_BUTTON_QUIET_ON_SAND}
        >
          {pending === 'cancel' ? 'Cancelling…' : 'Cancel checkout'}
        </GalleryButton>
        {error && (
          <Notice role="alert" id="pay-error">
            {error}
          </Notice>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-sm bg-sand p-6 text-ink">
      <p className="text-lg font-medium">{GROUP_PASS.name}</p>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-home-display text-5xl font-light text-ink">{price}</span>
        <span className="text-sm text-slate">{PRICE_TAX_NOTE}</span>
        <span className="text-sm text-slate">one time · whole group</span>
      </p>
      <p className="text-sm leading-[21px] text-slate">
        Covers this outing&apos;s dates. After paying you can invite adults and add children.
        {startAhead ? ' Coordination opens at the start time.' : null}
      </p>
      {ended ? (
        <Notice>
          This outing has ended. Edit the dates to pay.{' '}
          <Link className={editLink} href={`/outings/${outing.id}/edit`}>
            Edit dates
          </Link>
        </Notice>
      ) : (
        <GalleryButton
          onClick={pay}
          disabled={pending !== null}
          aria-describedby={error ? 'pay-error' : undefined}
        >
          {pending === 'pay' ? 'Opening Stripe…' : `Pay ${price} with Stripe`}
        </GalleryButton>
      )}
      {error && (
        <Notice role="alert" id="pay-error">
          {error}{' '}
          {error.includes('Edit the dates') && (
            <Link className={editLink} href={`/outings/${outing.id}/edit`}>
              Edit dates
            </Link>
          )}
        </Notice>
      )}
    </div>
  );
}

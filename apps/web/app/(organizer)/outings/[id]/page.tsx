'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { OutingResponse, OutingPaymentItem } from '@rallvo/shared';
import { Alert } from '@/components/ui/alert';
import { OutingStatusBadge } from '@/components/organizer/outing-status-badge';
import { PageBar, textLink } from '@/components/organizer/page-bar';
import { DeleteDraft } from '@/components/organizer/delete-draft';
import { PayCard } from '@/components/organizer/pay-card';
import { ApiError } from '@/lib/api';
import { isHeldForReview } from '@/lib/outing-state';
import {
  formatDateTime,
  formatDuration,
  formatPaymentTime,
  timeZoneLabel,
} from '@/lib/outing-format';
import { useApiData } from '@/lib/use-api-data';

const PAYMENT_LABEL: Record<OutingPaymentItem['status'], { text: string; className: string }> = {
  pending: { text: 'Checkout open', className: 'text-coral-deep' },
  paid: { text: 'Paid', className: 'text-teal-deep' },
  failed: { text: "Payment didn't go through", className: 'text-coral-deep' },
  expired: { text: 'Expired, not charged', className: 'text-slate' },
  partially_refunded: { text: 'Partly refunded', className: 'text-slate' },
  refunded: { text: 'Refunded', className: 'text-slate' },
};

export default function OutingPage() {
  const { id } = useParams<{ id: string }>();
  const { data: outing, error, loading, reload } = useApiData<OutingResponse>(`/outings/${id}`);

  const editable =
    outing &&
    !outing.hasOpenCheckout &&
    !isHeldForReview(outing) &&
    outing.status !== 'payment_pending' &&
    outing.status !== 'expired' &&
    outing.status !== 'completed';

  const notFound = error instanceof ApiError && error.status === 404;

  return (
    <>
      <PageBar>
        {editable && (
          <Link href={`/outings/${outing.id}/edit`} className={textLink}>
            Edit
          </Link>
        )}
      </PageBar>
      <div className="flex flex-col gap-4 px-5 py-6">
        {loading && <p className="text-slate">Loading…</p>}
        {!!error && (
          <Alert role="alert" className="font-bold">
            {notFound
              ? "We couldn't find this outing. Go back to My outings."
              : "We couldn't load this outing. Refresh the page to try again."}
          </Alert>
        )}
        {outing && (
          <>
            <OutingStatusBadge outing={outing} className="self-start" />
            <h1 className="text-[28px] font-bold leading-9">{outing.name}</h1>
            <div className="flex flex-col gap-2.5 rounded-2xl border border-line-soft bg-white p-4 text-[15px] leading-[22px]">
              <p>
                <strong>Starts</strong> {formatDateTime(outing.startsAt, outing.timeZone)}
              </p>
              <p>
                <strong>Ends</strong> {formatDateTime(outing.endsAt, outing.timeZone)}
              </p>
              <p className="text-slate">
                {timeZoneLabel(outing.timeZone)} · {formatDuration(outing.startsAt, outing.endsAt)}
              </p>
              {(outing.destination || outing.venueContact) && (
                <p className="text-slate">
                  {[outing.destination, outing.venueContact].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>

            <PayCard outing={outing} onChanged={reload} />
            <DeleteDraft outing={outing} />

            {outing.payments.length > 0 && (
              <div className="flex flex-col gap-2">
                <h2 className="text-base font-bold">Payment history</h2>
                {[...outing.payments].reverse().map((payment) => {
                  const label = PAYMENT_LABEL[payment.status];
                  return (
                    <div
                      key={payment.id}
                      className="flex justify-between gap-2 rounded-xl border border-line-soft bg-white px-3.5 py-3 text-sm"
                    >
                      <span>{formatPaymentTime(payment.createdAt, outing.timeZone)}</span>
                      <span className={`font-bold ${label.className}`}>{label.text}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

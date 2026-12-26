'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { OutingResponse, OutingPaymentItem } from '@rallvo/shared';
import { CoordinationDashboard } from '@/components/coordination/coordination-dashboard';
import { CARD_CLASS, TITLE_CLASS } from '@/components/organizer/gallery/gallery-classes';
import { Notice } from '@/components/organizer/gallery/notice';
import { EndOuting } from '@/components/organizer/end-outing';
import { ReportSection } from '@/components/organizer/report/report-section';
import { OutingStatusBadge } from '@/components/organizer/outing-status-badge';
import { PageBar, textLink } from '@/components/organizer/page-bar';
import { DeleteDraft } from '@/components/organizer/delete-draft';
import { GroupSection } from '@/components/organizer/group/group-section';
import { Fold } from '@/components/ui/fold';
import { PayCard } from '@/components/organizer/pay-card';
import { ApiError } from '@/lib/api';
import { isHeldForReview } from '@/lib/outing-state';
import {
  formatDateTime,
  formatDuration,
  formatPaymentTime,
  formatRange,
  timeZoneLabel,
} from '@/lib/outing-format';
import { useAuthedApi } from '@/lib/use-authed-api';
import { useApiData } from '@/lib/use-api-data';

const PAYMENT_LABEL: Record<OutingPaymentItem['status'], { text: string; className: string }> = {
  pending: { text: 'Checkout open', className: 'text-coral-deep' },
  paid: { text: 'Paid', className: 'text-teal-deep' },
  failed: { text: "Payment didn't go through", className: 'text-coral-deep' },
  expired: { text: 'Expired, not charged', className: 'text-slate' },
  partially_refunded: { text: 'Partly refunded', className: 'text-slate' },
  refunded: { text: 'Refunded', className: 'text-slate' },
};

function TimesCard({ outing }: { outing: OutingResponse }) {
  return (
    <div className={`${CARD_CLASS} flex flex-col gap-2.5 p-5 text-[15px] leading-[22px]`}>
      <p className="flex flex-wrap justify-between gap-x-3">
        <span className="text-muted">Starts</span>
        <span className="font-home-mono text-ink">
          {formatDateTime(outing.startsAt, outing.timeZone)}
        </span>
      </p>
      <p className="flex flex-wrap justify-between gap-x-3">
        <span className="text-muted">Ends</span>
        <span className="font-home-mono text-ink">
          {formatDateTime(outing.endsAt, outing.timeZone)}
        </span>
      </p>
      <p className="text-muted">
        {timeZoneLabel(outing.timeZone)} · {formatDuration(outing.startsAt, outing.endsAt)}
      </p>
      {(outing.destination || outing.venueContact) && (
        <p className="break-words text-slate">
          {[outing.destination, outing.venueContact].filter(Boolean).join(' · ')}
        </p>
      )}
    </div>
  );
}

function PaymentHistory({ outing }: { outing: OutingResponse }) {
  if (outing.payments.length === 0) return null;
  return (
    <div className="flex flex-col">
      <h2 className="text-base font-medium text-ink">Payment history</h2>
      {[...outing.payments].reverse().map((payment) => {
        const label = PAYMENT_LABEL[payment.status];
        return (
          <div
            key={payment.id}
            className="flex flex-wrap justify-between gap-x-3 border-b border-rule py-3 text-sm"
          >
            <span className="font-home-mono">
              {formatPaymentTime(payment.createdAt, outing.timeZone)}
            </span>
            <span className={`font-medium ${label.className}`}>{label.text}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function OutingPage() {
  const { id } = useParams<{ id: string }>();
  const call = useAuthedApi();
  const { data: outing, error, loading, reload } = useApiData<OutingResponse>(`/outings/${id}`);

  const [justEnded, setJustEnded] = useState(false);
  // Move focus to the ended notice once it shows: the End row is gone by then.
  useEffect(() => {
    if (justEnded) document.getElementById('ended-notice')?.focus();
  }, [justEnded]);

  const editable =
    outing &&
    !outing.hasOpenCheckout &&
    !isHeldForReview(outing) &&
    outing.status !== 'payment_pending' &&
    outing.status !== 'expired' &&
    outing.status !== 'completed';

  // Paid and not ended: the calmer layout. Everything else renders as before.
  const coordOpen = !!outing && outing.isPaid && ['scheduled', 'active'].includes(outing.status);

  // Group data is deleted once the report is: no board and no group section after that.
  const purged = outing?.reportState === 'deleted';
  // Once the outing is over the board follows the pass, not the payment: a refund removes
  // `isPaid` but the entitlement and the report stay until cleanup.
  const showBoard =
    !!outing &&
    !purged &&
    (['scheduled', 'active'].includes(outing.status)
      ? outing.isPaid
      : ['completed', 'expired'].includes(outing.status) && outing.hasEntitlement);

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
          <Notice role="alert" className="font-medium">
            {notFound
              ? "We couldn't find this outing. Go back to My outings."
              : "We couldn't load this outing. Refresh the page to try again."}
          </Notice>
        )}
        {outing && (
          <>
            <h1 className={`${TITLE_CLASS} break-words`}>{outing.name}</h1>
            {coordOpen && (
              <p className="font-home-mono text-[13px] text-slate">
                {formatRange(outing.startsAt, outing.endsAt, outing.timeZone)} ·{' '}
                {timeZoneLabel(outing.timeZone)}
              </p>
            )}
            <OutingStatusBadge outing={outing} className="self-start" />
            {justEnded && (
              <Notice
                id="ended-notice"
                tabIndex={-1}
                role="status"
                variant="success"
                className="font-medium"
              >
                This outing has ended. The group is closed.
              </Notice>
            )}
            <ReportSection outing={outing} />
            {coordOpen ? (
              <>
                <GroupSection outingId={outing.id} folded>
                  <CoordinationDashboard
                    call={call}
                    outingId={outing.id}
                    closing={{ endsAt: outing.endsAt, timeZone: outing.timeZone }}
                  />
                </GroupSection>
                <Fold title="Outing details" summary="Times, payment" headingLevel="h2">
                  <TimesCard outing={outing} />
                  <PayCard outing={outing} onChanged={reload} />
                  <PaymentHistory outing={outing} />
                  <EndOuting
                    outing={outing}
                    call={call}
                    onStale={() => void reload()}
                    onEnded={() => {
                      setJustEnded(true);
                      void reload();
                    }}
                  />
                </Fold>
              </>
            ) : (
              <>
                <TimesCard outing={outing} />

                <PayCard outing={outing} onChanged={reload} />
                <DeleteDraft outing={outing} />
                {showBoard && <CoordinationDashboard call={call} outingId={outing.id} />}
                {!purged && <GroupSection outingId={outing.id} />}
                <PaymentHistory outing={outing} />
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}

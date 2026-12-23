'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useAuthedApi } from '@/lib/use-authed-api';

export default function CheckoutCancelledPage() {
  const { id } = useParams<{ id: string }>();
  const call = useAuthedApi();
  // StrictMode runs effects twice in development; the cancel call must happen once.
  const called = useRef(false);

  useEffect(() => {
    if (called.current) return;
    called.current = true;
    // Returns the outing to a draft so it can be edited or paid again. If the payment went
    // through after all, the server leaves it alone and the outing page shows the real state.
    call(`/outings/${id}/checkout/cancel`, { method: 'POST' }).catch(() => undefined);
  }, [id, call]);

  return (
    <div className="flex flex-col gap-3.5 px-5 py-7">
      <div className="flex flex-col gap-2.5 rounded-2xl border border-line-soft bg-white p-[18px]">
        <h1 className="text-xl font-bold">Payment cancelled</h1>
        <p className="text-[15px] leading-[22px] text-slate">
          You weren&apos;t charged. Your outing is saved as a draft, and you can pay whenever
          you&apos;re ready.
        </p>
        <Link
          href={`/outings/${id}`}
          className="inline-flex min-h-11 items-center self-start rounded-full border border-line px-[18px] text-[15px] font-bold text-ink"
        >
          Back to my outing
        </Link>
      </div>
    </div>
  );
}

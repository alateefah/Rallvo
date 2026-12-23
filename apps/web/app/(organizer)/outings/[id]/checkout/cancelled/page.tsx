'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { OutingResponse } from '@rallvo/shared';
import { Button } from '@/components/ui/button';
import { isEntitled } from '@/lib/outing-state';
import { useAuthedApi } from '@/lib/use-authed-api';

type Result = 'loading' | 'draft' | 'entitled' | 'open';

const card = 'flex flex-col gap-2.5 rounded-2xl border border-line-soft bg-white p-[18px]';
const outlineLink =
  'inline-flex min-h-11 items-center self-start rounded-full border border-line px-[18px] text-[15px] font-bold text-ink';

export default function CheckoutCancelledPage() {
  const { id } = useParams<{ id: string }>();
  const call = useAuthedApi();
  const [result, setResult] = useState<Result>('loading');
  // StrictMode runs effects twice in development; the cancel call must happen once.
  const called = useRef(false);

  // Closes the checkout (back to a draft), then reads the real state: the copy is chosen from
  // the outing, never assumed.
  const closeCheckout = useCallback(async () => {
    setResult('loading');
    try {
      await call(`/outings/${id}/checkout/cancel`, { method: 'POST' });
    } catch {
      // Not fatal: the outing's real state below decides what to say.
    }
    try {
      // Read the outing even when the cancel failed: a draft is a draft however it got there.
      const outing = await call<OutingResponse>(`/outings/${id}`);
      if (isEntitled(outing)) setResult('entitled');
      else if (outing.status === 'draft' && !outing.hasOpenCheckout) setResult('draft');
      else setResult('open');
    } catch {
      setResult('open');
    }
  }, [id, call]);

  useEffect(() => {
    if (called.current) return;
    called.current = true;
    void closeCheckout();
  }, [closeCheckout]);

  const back = (
    <Link href={`/outings/${id}`} className={outlineLink}>
      Back to my outing
    </Link>
  );

  return (
    <div className="flex flex-col gap-3.5 px-5 py-7">
      {result === 'loading' ? (
        <div className={card} role="status">
          <h1 className="text-xl font-bold">Closing your checkout…</h1>
        </div>
      ) : result === 'entitled' ? (
        <div className={card} role="status">
          <h1 className="text-xl font-bold">Your payment went through.</h1>
          <p className="text-[15px] leading-[22px] text-slate">
            Your outing has its Group Pass. Nothing more to do here.
          </p>
          {back}
        </div>
      ) : result === 'open' ? (
        <div className={card} role="alert">
          <h1 className="text-xl font-bold">We couldn&apos;t close the checkout yet.</h1>
          <p className="text-[15px] leading-[22px] text-slate">
            Try again in a moment, or go back to your outing to see where it stands.
          </p>
          <Button type="button" onClick={() => void closeCheckout()}>
            Try again
          </Button>
          {back}
        </div>
      ) : (
        <div className={card}>
          <h1 className="text-xl font-bold">Payment cancelled</h1>
          <p className="text-[15px] leading-[22px] text-slate">
            You weren&apos;t charged. Your outing is saved as a draft, and you can pay whenever
            you&apos;re ready.
          </p>
          {back}
        </div>
      )}
    </div>
  );
}

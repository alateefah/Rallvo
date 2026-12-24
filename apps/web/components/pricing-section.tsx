import Link from 'next/link';
import { formatCad, GROUP_PASS, PRICE_TAX_NOTE } from '@rallvo/shared';

/** Pricing before sign-up opens: shows the price and takes no payment. */
export function PricingSection() {
  return (
    <section id="pricing" className="mx-auto max-w-3xl scroll-mt-6 px-5 pb-20 md:px-8 md:pb-28">
      <div className="rounded-3xl border border-line-soft bg-white p-7 md:p-10">
        <p className="eyebrow text-coral-ink">Pricing</p>
        <h2 className="mt-3 text-3xl font-bold tracking-tight">{GROUP_PASS.name}</h2>
        <p className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-5xl font-bold tracking-tight" data-testid="group-pass-price">
            {formatCad(GROUP_PASS.amountMinor)}
          </span>
          <span className="text-ink/75">{PRICE_TAX_NOTE}</span>
          <span className="text-ink/75">one time · per group</span>
        </p>
        <p className="mt-4 max-w-xl leading-7 text-ink/75">
          One adult pays; everyone they invite joins at no cost. One outing of up to{' '}
          {GROUP_PASS.maxDurationDays} days. No subscription.
        </p>
        <p className="mt-3 font-bold">Available when sign-up opens.</p>
        <Link
          href="/demo"
          className="mt-6 inline-flex min-h-12 items-center rounded-full bg-ink px-6 py-3 font-bold text-white"
        >
          Explore the demo →
        </Link>
      </div>
    </section>
  );
}

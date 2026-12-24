import Link from 'next/link';
import { formatCad, GROUP_PASS, PRICE_TAX_NOTE } from '@rallvo/shared';
import { HOME_BUTTON_ON_SAND } from './landing/home-styles';

const CELL = 'border-b border-ink/20 py-6 md:border-b-0 md:border-r md:px-8 md:py-6 last:border-0';

/** Pricing before sign-up opens: shows the price and takes no payment. */
export function PricingSection() {
  const figures: [string, string][] = [
    ['Who pays', '1 adult'],
    ['Guests', 'No cost'],
    ['Outing', `Up to ${GROUP_PASS.maxDurationDays} days`],
  ];
  return (
    <section id="pricing" className="scroll-mt-6 bg-sand py-16 text-ink md:py-24">
      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <h2 className="font-home-display text-2xl font-normal">{GROUP_PASS.name}</h2>
        <dl className="mt-8 border-t-[1.5px] border-ink md:grid md:grid-cols-[minmax(0,5fr)_repeat(3,minmax(0,2fr))]">
          <div className={`${CELL} md:pl-0`}>
            <dt className="sr-only">Price</dt>
            <dd>
              <span
                className="font-home-display text-[clamp(3.5rem,6vw,5.5rem)] leading-[0.95] tabular-nums text-coral-deep"
                data-testid="group-pass-price"
              >
                {formatCad(GROUP_PASS.amountMinor)}
              </span>
              <span className="mt-2 block text-sm text-slate">{PRICE_TAX_NOTE}</span>
              <span className="block text-sm text-slate">One time, per group</span>
            </dd>
          </div>
          {figures.map(([label, value]) => (
            <div key={label} className={CELL}>
              <dt className="text-sm font-medium text-slate">{label}</dt>
              <dd className="mt-2 font-home-display text-3xl text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-8 max-w-xl leading-7 text-slate">
          One adult pays; everyone they invite joins at no cost. One outing of up to{' '}
          {GROUP_PASS.maxDurationDays} days. No subscription.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4 border-t border-ink/20 pt-6">
          <p className="font-medium text-ink">Available when sign-up opens.</p>
          <Link href="/demo" className={`inline-flex items-center ${HOME_BUTTON_ON_SAND}`}>
            Explore the demo
          </Link>
        </div>
      </div>
    </section>
  );
}

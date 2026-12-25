import Link from 'next/link';
import { formatCad, GROUP_PASS, PRICE_TAX_NOTE } from '@rallvo/shared';
import { GALLERY_BUTTON_PRIMARY } from './landing/home-styles';

/** Pricing before sign-up opens: shows the price and takes no payment. */
export function PricingSection() {
  const figures: [string, string][] = [
    ['Paid', 'Once'],
    ['Covers', 'One group'],
    ['Outing length', `Up to ${GROUP_PASS.maxDurationDays} days`],
  ];
  return (
    <section id="pricing" className="scroll-mt-28 border-t border-rule bg-cream py-16 md:py-24">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 md:grid-cols-2 md:gap-16 md:px-8">
        <div>
          <h2 className="font-home-display text-2xl font-light text-ink">{GROUP_PASS.name}</h2>
          <p
            className="mt-6 font-home-display text-[clamp(3.5rem,7vw,6rem)] font-light leading-none tabular-nums text-ink"
            data-testid="group-pass-price"
          >
            {formatCad(GROUP_PASS.amountMinor)}
          </p>
          <p className="mt-3 text-sm text-muted">{PRICE_TAX_NOTE}</p>
        </div>
        <div>
          <dl className="grid border-t border-ink">
            {figures.map(([label, value]) => (
              <div
                key={label}
                className="flex items-baseline justify-between gap-6 border-b border-rule py-4"
              >
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="font-home-display text-xl font-light text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-8 max-w-xl leading-7 text-ink-soft">
            One adult pays; everyone they invite joins at no cost. One outing of up to{' '}
            {GROUP_PASS.maxDurationDays} days. No subscription.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4">
            <p className="font-medium text-ink">Available when sign-up opens.</p>
            <Link href="/demo" className={`inline-flex items-center ${GALLERY_BUTTON_PRIMARY}`}>
              Explore the demo
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

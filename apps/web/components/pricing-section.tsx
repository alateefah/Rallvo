import { formatCad, GROUP_PASS, PRICE_TAX_NOTE } from '@rallvo/shared';
import { ArrowIcon } from './icons';

const EARLY_ACCESS_MAILTO = 'mailto:hello@rallvo.com?subject=Rallvo%20early%20access';
const PARTNERSHIP_MAILTO = 'mailto:hello@rallvo.com?subject=Rallvo%20partnership';

function Check() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className="mt-0.5 h-[18px] w-[18px] shrink-0 text-teal"
    >
      <path
        d="M5 12l5 5 9-10"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Pricing while Rallvo is in early access. It shows the price but takes no
 * payment: both calls to action are email links.
 */
export function PricingSection() {
  const features = [
    `Covers one outing of up to ${GROUP_PASS.maxDurationDays} days`,
    'Every invited adult included; no one else pays',
    'No subscription and no automatic renewal',
    'Children never need a phone or an account',
  ];

  return (
    <section id="pricing" className="mx-auto max-w-7xl px-5 py-20 md:px-8 md:py-28">
      <div className="rounded-3xl border border-ink/10 bg-cream p-7 md:p-12">
        <p className="eyebrow text-coral-ink">Pricing</p>
        <h2 className="mt-3 text-4xl font-bold tracking-tight">One pass for the whole group.</h2>
        <p className="mt-3 max-w-xl text-lg leading-7 text-ink/75">
          One adult pays. Everyone they invite joins at no cost.
        </p>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1.1fr_.9fr]">
          <div className="flex flex-col gap-5 rounded-2xl border border-ink/10 bg-white p-7">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-xl font-bold">{GROUP_PASS.name}</h3>
              <span className="rounded-full bg-sand px-2.5 py-1 text-xs font-bold text-[#5C4310]">
                Early access
              </span>
            </div>
            <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-5xl font-bold tracking-tight" data-testid="group-pass-price">
                {formatCad(GROUP_PASS.amountMinor)}
              </span>
              <span className="text-ink/75">{PRICE_TAX_NOTE}</span>
              <span className="text-ink/75">one time · per group</span>
            </p>
            <ul className="flex flex-col gap-2.5 leading-6">
              {features.map((feature) => (
                <li key={feature} className="flex gap-2.5">
                  <Check />
                  {feature}
                </li>
              ))}
            </ul>
            <a
              href={EARLY_ACCESS_MAILTO}
              className="inline-flex min-h-11 items-center gap-2 self-start rounded-full bg-ink px-6 py-3 font-bold text-white"
            >
              Join early access <ArrowIcon className="h-5 w-5" aria-hidden="true" />
            </a>
            <p className="text-sm leading-5 text-ink/75">
              Not on sale yet. Rallvo is in early access, so no payment is taken.
            </p>
          </div>

          <div className="flex flex-col gap-4 rounded-2xl bg-ink p-7 text-white">
            <h3 className="text-xl font-bold">For resorts and attractions</h3>
            <p className="leading-6 text-white/85">
              Interested in offering Rallvo to the families who stay with you? We are looking for
              pilot partners.
            </p>
            <a
              href={PARTNERSHIP_MAILTO}
              className="mt-auto inline-flex min-h-11 items-center self-start rounded-full bg-white px-6 py-3 font-bold text-ink"
            >
              Talk about a partnership
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

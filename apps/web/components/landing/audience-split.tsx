import Link from 'next/link';
import { formatCad, GROUP_PASS } from '@rallvo/shared';

function Check({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className={`mt-0.5 h-[18px] w-[18px] shrink-0 ${className}`}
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

function Points({ items, checkClass }: { items: string[]; checkClass: string }) {
  return (
    <ul className="mt-6 flex flex-col gap-3 leading-6">
      {items.map((item) => (
        <li key={item} className="flex gap-2.5">
          <Check className={checkClass} />
          {item}
        </li>
      ))}
    </ul>
  );
}

export function AudienceSplit() {
  const familyPoints = [
    "Start an outing for your trip and invite the adults you're travelling with.",
    'Ask “Can someone watch Mia?” and see who said yes, and when.',
    'Every update says who shared it and how long ago. Old ones are marked out of date.',
    "Children don't need a phone or an account.",
    `One payment of ${formatCad(GROUP_PASS.amountMinor)} covers the whole group for up to ${GROUP_PASS.maxDurationDays} days.`,
  ];
  const resortPoints = [
    'Families who split up between pools, dining and activities stay coordinated in one place.',
    "Works alongside your kids' club, lifeguards and staff procedures, never instead of them.",
    'Nothing to install or hand out: guests use their own phones.',
    "We're choosing a few pilot partners. Start with one property.",
  ];

  return (
    <section className="mx-auto max-w-7xl px-5 py-20 md:px-8 md:py-28">
      <div className="grid gap-5 md:grid-cols-2">
        <div id="families" className="flex scroll-mt-6 flex-col rounded-3xl bg-sand p-7 md:p-10">
          <p className="eyebrow text-coral-deep">For families</p>
          <h2 className="mt-4 text-3xl font-bold leading-tight tracking-tight">
            Everyone on the trip knows who has the kids.
          </h2>
          <Points items={familyPoints} checkClass="text-coral-deep" />
          <Link
            href="/demo"
            className="mt-8 inline-flex min-h-12 items-center self-start rounded-full bg-ink px-6 py-3 font-bold text-white"
          >
            Explore the demo →
          </Link>
        </div>

        <div
          id="partners"
          className="flex scroll-mt-6 flex-col rounded-3xl bg-ink p-7 text-white md:p-10"
        >
          <p className="eyebrow text-coral-light">For resorts &amp; attractions</p>
          <h2 className="mt-4 text-3xl font-bold leading-tight tracking-tight">
            A calmer day for families, and for your staff.
          </h2>
          <Points items={resortPoints} checkClass="text-coral-light" />
          <Link
            href="#contact"
            className="mt-8 inline-flex min-h-12 items-center self-start rounded-full bg-white px-6 py-3 font-bold text-ink"
          >
            Talk to us about a pilot →
          </Link>
        </div>
      </div>
    </section>
  );
}

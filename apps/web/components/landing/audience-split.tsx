import Link from 'next/link';
import { HOME_BUTTON_PRIMARY, HOME_BUTTON_SECONDARY } from './home-styles';
import { formatCad, GROUP_PASS } from '@rallvo/shared';

const H2 =
  'font-home-display font-normal text-cream text-[clamp(2rem,3.5vw+0.5rem,3.5rem)] leading-[1.1]';

function Points({ items }: { items: string[] }) {
  return (
    <ul className="mt-8 border-t border-sage leading-7 text-mint-ink">
      {items.map((item) => (
        <li key={item} className="border-b border-ink-rule py-4">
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
    <section className="border-t border-ink-rule bg-ink-2 font-home-sans">
      <div className="mx-auto grid max-w-7xl gap-16 px-5 py-20 md:grid-cols-2 md:gap-12 md:px-8 md:py-28">
        <div id="families" className="flex scroll-mt-6 flex-col">
          <h2 className={H2}>For families</h2>
          <p className="mt-4 text-lg text-cream">Everyone on the trip knows who has the kids</p>
          <Points items={familyPoints} />
          <Link
            href="/demo"
            className={`mt-8 inline-flex items-center self-start ${HOME_BUTTON_PRIMARY}`}
          >
            Explore the demo
          </Link>
        </div>

        <div id="partners" className="flex scroll-mt-6 flex-col">
          <h2 className={H2}>For resorts &amp; attractions</h2>
          <p className="mt-4 text-lg text-cream">A calmer day for families, and for your staff</p>
          <Points items={resortPoints} />
          <Link
            href="#contact"
            className={`mt-8 inline-flex items-center self-start ${HOME_BUTTON_SECONDARY}`}
          >
            Talk to us about a pilot
          </Link>
        </div>
      </div>
    </section>
  );
}

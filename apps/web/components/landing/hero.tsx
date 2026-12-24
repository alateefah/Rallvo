import Link from 'next/link';
import { DaySheet } from '@/components/landing/day-sheet';
import { HOME_BUTTON_PRIMARY, HOME_LINK } from '@/components/landing/home-styles';

export function Hero() {
  return (
    <section>
      <div className="mx-auto max-w-7xl px-5 pb-12 pt-12 md:px-8 md:pb-16 md:pt-16">
        <div className="grid items-end gap-8 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:gap-12">
          <h1 className="font-home-display text-[clamp(3rem,5.6vw+0.5rem,5.75rem)] font-normal leading-[1.02] text-cream">
            Who has the kids, and since when
          </h1>
          <div>
            <p className="text-lg text-mint-ink">
              Adults on your trip share who has each child, and when, without giving children
              another device.
            </p>
            <p className="mt-2 text-lg text-mint-ink">
              Built for families on a trip, and for the resorts and attractions that host them.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link
                href="/demo"
                className={`inline-flex items-center justify-center ${HOME_BUTTON_PRIMARY}`}
              >
                Explore the demo
              </Link>
              <Link href="#contact" className={HOME_LINK}>
                Resorts: talk to us
              </Link>
            </div>
          </div>
        </div>
        <div className="mt-10 md:mt-14">
          <DaySheet />
        </div>
      </div>
    </section>
  );
}

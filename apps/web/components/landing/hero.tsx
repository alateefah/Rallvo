import Image from 'next/image';
import Link from 'next/link';
import { GALLERY_BUTTON_PRIMARY, GALLERY_LINK } from '@/components/landing/home-styles';
import { OutingCard } from '@/components/landing/outing-card';

export function Hero() {
  return (
    <section className="bg-cream text-ink">
      <div className="mx-auto max-w-7xl px-5 pb-12 pt-12 md:px-8 md:pb-16 md:pt-16 xl:pb-52">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-12">
          <div>
            <h1 className="font-home-display text-[clamp(2.75rem,4.6vw+0.75rem,5rem)] font-light leading-[1.04] text-ink">
              Who has the kids, and since when
            </h1>
            <p className="mt-6 max-w-[34ch] text-lg text-ink-soft">
              Adults on your trip share who has each child, and when, without giving children
              another device.
            </p>
            <p className="mt-2 max-w-[34ch] text-lg text-ink-soft">
              Built for families on a trip, and for the resorts and attractions that host them.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link
                href="/demo"
                className={`inline-flex items-center justify-center ${GALLERY_BUTTON_PRIMARY}`}
              >
                Explore the demo
              </Link>
              <Link href="#contact" className={GALLERY_LINK}>
                Resorts: talk to us
              </Link>
            </div>
          </div>
          <div className="relative max-w-[520px] lg:max-w-none xl:ml-auto xl:w-[74%]">
            <div
              aria-hidden="true"
              data-testid="hero-print"
              className="rounded-sm bg-card p-4 pb-10 shadow-lift"
            >
              <div className="relative aspect-[4/5]">
                <Image
                  src="/images/pool.jpg"
                  alt=""
                  fill
                  priority
                  unoptimized
                  sizes="(min-width: 768px) 40vw, 100vw"
                  className="object-cover"
                  style={{ filter: 'sepia(0.22) saturate(0.85) contrast(0.95)' }}
                />
              </div>
            </div>
            <OutingCard />
          </div>
        </div>
      </div>
    </section>
  );
}

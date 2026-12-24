import Link from 'next/link';
import { PinIcon } from '@/components/icons';

export function Hero() {
  return (
    <section className="hero-grid border-y border-ink/5">
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-16 md:px-8 md:py-24 lg:grid-cols-[1.05fr_.95fr]">
        <div className="fade-up max-w-2xl">
          <p className="eyebrow mb-5 text-coral-ink">Stay close. Stay in the moment.</p>
          <h1 className="text-5xl font-bold leading-[0.98] tracking-[-0.055em] md:text-7xl">
            Better experiences,
            <br />
            <span className="text-teal">together.</span>
          </h1>
          <p className="mt-7 max-w-xl text-lg leading-8 text-ink/75 md:text-xl">
            Rallvo helps travelling families know who is with a child and what has been shared,
            without giving children another device.{' '}
            <strong className="font-bold text-ink">
              Built for families on a trip, and for the resorts and attractions that host them.
            </strong>
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/demo"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-coral-ink px-6 py-3.5 font-bold text-white shadow-soft transition hover:-translate-y-0.5"
            >
              Explore the demo →
            </Link>
            <Link
              href="#contact"
              className="inline-flex min-h-12 items-center justify-center rounded-full border border-line px-6 py-3.5 font-bold"
            >
              Resorts: talk to us
            </Link>
          </div>
        </div>

        <div className="fade-up-delay relative mx-auto w-full max-w-lg" aria-hidden="true">
          <div className="absolute -left-5 top-12 h-24 w-24 rounded-full bg-sand/80" />
          <div className="absolute -right-3 bottom-10 h-20 w-20 rounded-[2rem] bg-sky" />
          <div className="relative overflow-hidden rounded-[2rem] border border-ink/10 bg-white p-4 shadow-soft">
            <div className="rounded-[1.4rem] bg-ink p-5 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-white/75">Demo outing</p>
                  <p className="mt-1 font-bold">Palm Cove • Saturday</p>
                </div>
                <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs">5 people</span>
              </div>
              <div className="mt-5 rounded-2xl bg-white p-4 text-ink">
                <div className="flex items-center gap-3">
                  <div className="grid h-11 w-11 place-items-center rounded-full bg-sand text-lg">
                    E
                  </div>
                  <div>
                    <p className="font-bold">Ellie</p>
                    <p className="text-sm text-ink/75">With Aunt Maya</p>
                  </div>
                  <span className="ml-auto rounded-full bg-teal-tint px-2.5 py-1 text-xs font-bold text-teal-deep">
                    Confirmed
                  </span>
                </div>
                <div className="mt-4 flex items-center gap-2 border-t border-ink/10 pt-3 text-xs text-ink/75">
                  <PinIcon className="h-4 w-4 text-coral-ink" /> Pool deck • 2 min ago
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 p-2 pt-4 text-center">
              {['Maya', 'Theo', 'Ellie'].map((name, i) => (
                <div key={name} className="rounded-xl bg-cream px-2 py-3">
                  <div
                    className={`mx-auto h-9 w-9 rounded-full ${i === 1 ? 'bg-coral/25' : 'bg-sky'}`}
                  />
                  <p className="mt-2 text-xs font-bold">{name}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

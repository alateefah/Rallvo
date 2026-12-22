import Link from 'next/link';
import { ArrowIcon, PinIcon, UsersIcon } from '@/components/icons';
import { Brand } from '@/components/brand';
import { PricingSection } from '@/components/pricing-section';

const faqs = [
  [
    'Does Rallvo track children?',
    'No. Rallvo is built around voluntary updates from trusted adults. It does not collect device locations or require children to have accounts or phones.',
  ],
  [
    'Can Rallvo replace an adult or venue staff?',
    'No. Rallvo supports communication only. It does not replace adult supervision, emergency response, or venue safety procedures.',
  ],
  [
    'Who can participate?',
    'The initial concept is designed for travelling families and trusted adults in a private, temporary group.',
  ],
  [
    'How could hotels and attractions use Rallvo?',
    'Future partnerships could help properties offer coordinated, clearly labelled guest experiences that complement their existing family services and safety processes.',
  ],
];

export default function HomePage() {
  return (
    <main>
      <nav className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 md:px-8">
        <Link href="/" aria-label="Rallvo home">
          <Brand />
        </Link>
        <div className="hidden items-center gap-8 text-sm font-semibold md:flex">
          <Link href="#how">How it works</Link>
          <Link href="#families">For families</Link>
          <Link href="#partners">For partners</Link>
          <Link href="#pricing">Pricing</Link>
        </div>
        <Link
          href="/demo"
          className="rounded-full bg-ink px-4 py-2.5 text-sm font-bold text-white transition hover:bg-teal md:px-5"
        >
          Try the demo
        </Link>
      </nav>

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
              without giving children another device.
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/demo"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-coral-ink px-6 py-3.5 font-bold text-white shadow-soft transition hover:-translate-y-0.5"
              >
                Explore the demo <ArrowIcon className="h-5 w-5" />
              </Link>
              <Link
                href="#partners"
                className="inline-flex items-center justify-center rounded-full border border-ink/20 px-6 py-3.5 font-bold"
              >
                Partner with Rallvo
              </Link>
            </div>
          </div>

          <div className="fade-up-delay relative mx-auto w-full max-w-lg">
            <div className="absolute -left-5 top-12 h-24 w-24 rounded-full bg-sand/80" />
            <div className="absolute -right-3 bottom-10 h-20 w-20 rounded-[2rem] bg-sky" />
            <div className="relative overflow-hidden rounded-[2rem] border border-ink/10 bg-white p-4 shadow-soft">
              <div className="rounded-[1.4rem] bg-ink p-5 text-white">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-white/60">Demo outing</p>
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
                    <span className="ml-auto rounded-full bg-teal/10 px-2.5 py-1 text-xs font-bold text-teal">
                      Confirmed
                    </span>
                  </div>
                  <div className="mt-4 flex items-center gap-2 border-t border-ink/10 pt-3 text-xs text-ink/75">
                    <PinIcon className="h-4 w-4 text-coral" /> Pool deck • 2 min ago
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

      <section id="problem" className="mx-auto max-w-7xl px-5 py-20 md:px-8 md:py-28">
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <p className="eyebrow text-coral-ink">The coordination gap</p>
            <h2 className="mt-4 max-w-lg text-4xl font-bold leading-tight tracking-tight md:text-5xl">
              A busy group should feel easy to move through.
            </h2>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            {[
              [
                'Text threads multiply',
                'Updates get buried across different chats and family members.',
              ],
              [
                'Details become uncertain',
                'Who saw which child, where, and at what time is hard to remember.',
              ],
              [
                'Children get extra devices',
                'Tracking options can introduce accounts and devices for the youngest travellers.',
              ],
              [
                'Peace of mind gets noisy',
                'Families need clear, voluntary information—not constant surveillance.',
              ],
            ].map(([title, copy]) => (
              <div key={title} className="rounded-2xl border border-ink/10 bg-white p-6">
                <h3 className="font-bold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-ink/75">{copy}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="bg-ink text-white">
        <div className="mx-auto max-w-7xl px-5 py-20 md:px-8 md:py-28">
          <p className="eyebrow text-coral-light">How Rallvo works</p>
          <h2 className="mt-4 max-w-xl text-4xl font-bold tracking-tight md:text-5xl">
            Simple updates. Shared context.
          </h2>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {[
              [
                '01',
                'Create a temporary outing',
                'Bring the trusted adults and children in your travelling group into one shared view.',
              ],
              [
                '02',
                'Share a clear update',
                'Adults confirm accompaniment, report a last known location, or respond to a request.',
              ],
              [
                '03',
                'Keep the moment moving',
                'The group sees timestamped context and can distinguish confirmation, sighting, and unknown.',
              ],
            ].map(([number, title, copy]) => (
              <div key={number} className="rounded-3xl border border-white/10 bg-white/[0.055] p-7">
                <span className="text-sm font-bold text-coral-light">{number}</span>
                <h3 className="mt-8 text-xl font-bold">{title}</h3>
                <p className="mt-3 leading-7 text-white/65">{copy}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-20 md:px-8 md:py-28">
        <div className="overflow-hidden rounded-[2rem] bg-sand">
          <div className="grid items-center md:grid-cols-2">
            <div className="p-8 md:p-12">
              <p className="eyebrow text-coral-deep">Interactive preview</p>
              <h2 className="mt-4 text-4xl font-bold tracking-tight">
                See the group view in action.
              </h2>
              <p className="mt-5 max-w-md leading-7 text-ink/70">
                Try the fictional family demo. Request updates, report a location, and confirm
                accompaniment—all with simulated client-side state.
              </p>
              <Link
                href="/demo"
                className="mt-7 inline-flex items-center gap-2 rounded-full bg-ink px-5 py-3 font-bold text-white"
              >
                Open the demo <ArrowIcon className="h-5 w-5" />
              </Link>
            </div>
            <div className="min-h-72 bg-[radial-gradient(circle_at_70%_30%,#fff_0,#fff_2%,#ddefea_2%,#ddefea_38%,#bcdad3_39%,#bcdad3_55%,#ef7658_56%,#ef7658_57%,#f1e8d5_58%)] p-8">
              <div className="mx-auto max-w-xs rounded-3xl border border-ink/10 bg-white p-5 shadow-soft">
                <p className="text-xs font-bold text-ink/75">Fictional outing</p>
                <div className="mt-4 space-y-3">
                  {['Ellie', 'Theo', 'Mia'].map((name, i) => (
                    <div key={name} className="flex items-center gap-3 rounded-xl bg-cream p-3">
                      <span className="grid h-8 w-8 place-items-center rounded-full bg-sky text-xs font-bold">
                        {name[0]}
                      </span>
                      <span className="text-sm font-bold">{name}</span>
                      <span
                        className={`ml-auto h-2.5 w-2.5 rounded-full ${i === 0 ? 'bg-teal' : i === 1 ? 'bg-coral' : 'bg-ink/20'}`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="families" className="mx-auto max-w-7xl px-5 pb-20 md:px-8 md:pb-28">
        <div className="grid gap-12 lg:grid-cols-[.8fr_1.2fr]">
          <div>
            <p className="eyebrow text-coral-ink">For families</p>
            <h2 className="mt-4 text-4xl font-bold tracking-tight">
              Make coordination feel lighter.
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-ink/10 p-6">
              <UsersIcon className="h-7 w-7 text-teal" />
              <h3 className="mt-5 font-bold">A shared group view</h3>
              <p className="mt-2 text-sm leading-6 text-ink/75">
                Everyone understands the same current context.
              </p>
            </div>
            <div className="rounded-2xl border border-ink/10 p-6">
              <PinIcon className="h-7 w-7 text-teal" />
              <h3 className="mt-5 font-bold">Clear location states</h3>
              <p className="mt-2 text-sm leading-6 text-ink/75">
                Separate confirmed accompaniment from a last sighting.
              </p>
            </div>
            <div className="rounded-2xl border border-ink/10 p-6">
              <ArrowIcon className="h-7 w-7 text-teal" />
              <h3 className="mt-5 font-bold">No child devices</h3>
              <p className="mt-2 text-sm leading-6 text-ink/75">
                Adults provide updates; children do not need accounts or phones.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="partners" className="border-y border-ink/10 bg-[#F5F7F2]">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 md:px-8 md:py-28 lg:grid-cols-2">
          <div>
            <p className="eyebrow text-coral-ink">For resorts & attractions</p>
            <h2 className="mt-4 max-w-lg text-4xl font-bold tracking-tight md:text-5xl">
              Add a clearer layer of guest coordination.
            </h2>
          </div>
          <div className="space-y-5">
            <p className="text-lg leading-8 text-ink/70">
              Rallvo is designed for hospitality and leisure experiences where families move between
              pools, dining, activities, and nearby spaces.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                'Support family-facing services',
                'Complement existing safety processes',
                'Explore group-led experiences',
                'Build responsible partnerships',
              ].map((item) => (
                <div
                  key={item}
                  className="flex items-center gap-3 rounded-xl bg-white px-4 py-3 text-sm font-bold"
                >
                  <span className="h-2 w-2 rounded-full bg-coral" /> {item}
                </div>
              ))}
            </div>
            <a
              href="mailto:hello@rallvo.com?subject=Rallvo%20partnership"
              className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-3 font-bold text-white"
            >
              Talk about a partnership <ArrowIcon className="h-5 w-5" />
            </a>
          </div>
        </div>
      </section>

      <PricingSection />

      <section className="mx-auto max-w-7xl px-5 pb-20 md:px-8 md:pb-28">
        <div className="rounded-[2rem] bg-coral px-7 py-12 text-ink md:px-12 md:py-16">
          <div className="flex flex-col justify-between gap-8 md:flex-row md:items-end">
            <div>
              <p className="eyebrow text-ink">Early access</p>
              <h2 className="mt-4 max-w-xl text-4xl font-bold tracking-tight md:text-5xl">
                Help shape a more connected trip.
              </h2>
            </div>
            <a
              href="mailto:hello@rallvo.com?subject=Rallvo%20early%20access"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 font-bold text-ink"
            >
              Join early access <ArrowIcon className="h-5 w-5" />
            </a>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 pb-20 md:px-8 md:pb-28">
        <div className="grid gap-10 lg:grid-cols-[.55fr_1.45fr]">
          <div>
            <p className="eyebrow text-coral-ink">FAQ</p>
            <h2 className="mt-4 text-4xl font-bold">Questions, answered.</h2>
          </div>
          <div className="divide-y divide-ink/10 border-y border-ink/10">
            {faqs.map(([question, answer]) => (
              <details key={question} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold">
                  {question}
                  <span
                    className="text-coral-ink transition group-open:rotate-45"
                    aria-hidden="true"
                  >
                    +
                  </span>
                </summary>
                <p className="max-w-2xl pt-3 leading-7 text-ink/75">{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <footer className="bg-ink text-white">
        <div className="mx-auto max-w-7xl px-5 py-12 md:px-8">
          <div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
            <div>
              <Brand inverse />
              <p className="mt-4 text-sm text-white/55">Better experiences, together.</p>
            </div>
            <div className="text-sm text-white/65">
              <p>Business enquiries</p>
              <a className="mt-1 block font-bold text-white" href="mailto:hello@rallvo.com">
                hello@rallvo.com
              </a>
            </div>
          </div>
          <div className="mt-10 border-t border-white/10 pt-6 text-xs text-white/70">
            © {new Date().getFullYear()} Rallvo. All rights reserved.
          </div>
        </div>
      </footer>
    </main>
  );
}

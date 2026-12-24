import { ContactForm } from '@/components/contact-form';

export function ContactSection({ apiUrl }: { apiUrl: string | null }) {
  return (
    <section id="contact" className="scroll-mt-6 bg-ink text-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 md:px-8 md:py-28 lg:grid-cols-2">
        <div>
          <p className="eyebrow text-coral-light">For resorts &amp; attractions</p>
          <h2 className="mt-4 max-w-lg text-4xl font-bold tracking-tight md:text-5xl">
            Bring Rallvo to your guests.
          </h2>
          <p className="mt-5 max-w-md text-lg leading-8 text-white/85">
            Tell us about your property and we&apos;ll set up a short call about a pilot.
          </p>
          <p className="mt-4 text-white/85">
            Families with a question? Email{' '}
            <a href="mailto:hello@rallvo.com" className="font-bold text-white underline">
              hello@rallvo.com
            </a>
            .
          </p>
        </div>
        <div className="rounded-3xl bg-white p-6 text-ink md:p-8">
          {apiUrl ? (
            <ContactForm apiUrl={apiUrl} />
          ) : (
            <p className="leading-7">
              Tell us about your property at{' '}
              <a href="mailto:hello@rallvo.com" className="font-bold underline">
                hello@rallvo.com
              </a>{' '}
              and we&apos;ll set up a short call about a pilot.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

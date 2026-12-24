import { ContactForm } from '@/components/contact-form';
import { HOME_LINK } from '@/components/landing/home-styles';

export function ContactSection({ apiUrl }: { apiUrl: string | null }) {
  return (
    <section id="contact" className="scroll-mt-6 border-t border-ink-rule bg-ink text-cream">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 md:px-8 md:py-28 lg:grid-cols-2">
        <div>
          <h2 className="max-w-lg font-home-display text-4xl font-normal text-cream md:text-5xl">
            Bring Rallvo to your guests
          </h2>
          <p className="mt-5 max-w-md text-lg leading-8 text-mint-ink">
            Tell us about your property and we&apos;ll set up a short call about a pilot.
          </p>
          <p className="mt-4 text-mint-ink">
            Families with a question? Email{' '}
            <a href="mailto:hello@rallvo.com" className={HOME_LINK}>
              hello@rallvo.com
            </a>
            .
          </p>
        </div>
        <div>
          {apiUrl ? (
            <ContactForm apiUrl={apiUrl} />
          ) : (
            <p className="leading-7 text-mint-ink">
              Tell us about your property at{' '}
              <a href="mailto:hello@rallvo.com" className={HOME_LINK}>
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

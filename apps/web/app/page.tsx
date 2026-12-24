import { AudienceSplit } from '@/components/landing/audience-split';
import { ContactSection } from '@/components/landing/contact-section';
import { Hero } from '@/components/landing/hero';
import { HowItWorks } from '@/components/landing/how-it-works';
import { Questions } from '@/components/landing/questions';
import { SiteFooter } from '@/components/landing/site-footer';
import { SiteNav } from '@/components/landing/site-nav';
import { PricingSection } from '@/components/pricing-section';
import { getContactApiUrl } from '@/lib/contact-api';

export default function HomePage() {
  return (
    <>
      <SiteNav />
      <main>
        <Hero />
        <AudienceSplit />
        <HowItWorks />
        <PricingSection />
        <ContactSection apiUrl={getContactApiUrl()} />
        <Questions />
      </main>
      <SiteFooter />
    </>
  );
}

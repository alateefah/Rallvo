import type { Metadata, Viewport } from 'next';
import { preload } from 'react-dom';
import { AudienceSplit } from '@/components/landing/audience-split';
import { ContactSection } from '@/components/landing/contact-section';
import { Hero } from '@/components/landing/hero';
import { HowItWorks } from '@/components/landing/how-it-works';
import { Questions } from '@/components/landing/questions';
import { SiteFooter } from '@/components/landing/site-footer';
import { SiteNav } from '@/components/landing/site-nav';
import { PricingSection } from '@/components/pricing-section';
import { getContactApiUrl } from '@/lib/contact-api';
import { homeFontVariables } from '@/lib/home-fonts';

const title = 'Rallvo: who has the kids, and since when';
const description =
  'Families on a trip share which adult has each child, and when. Built for travelling families and the resorts that host them.';

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  openGraph: { title, description, url: '/', siteName: 'Rallvo', type: 'website' },
  twitter: { card: 'summary_large_image', title, description },
};

export const viewport: Viewport = { themeColor: '#FBFAF6' };

export default function HomePage() {
  preload('/fonts/sentient/Sentient-Light.woff2', {
    as: 'font',
    type: 'font/woff2',
    crossOrigin: 'anonymous',
  });
  return (
    <div
      data-testid="home"
      className={`${homeFontVariables} font-home-sans bg-cream text-ink-soft`}
    >
      <SiteNav tone="home" />
      <main>
        <Hero />
        <AudienceSplit />
        <HowItWorks />
        <PricingSection />
        <ContactSection apiUrl={getContactApiUrl()} />
        <Questions />
      </main>
      <SiteFooter tone="home" />
    </div>
  );
}

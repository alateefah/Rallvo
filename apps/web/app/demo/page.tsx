import type { Metadata, Viewport } from 'next';
import { preload } from 'react-dom';
import { DemoPlayer } from '@/components/demo-player';
import { SiteFooter } from '@/components/landing/site-footer';
import { SiteNav } from '@/components/landing/site-nav';
import { homeFontVariables } from '@/lib/home-fonts';

export const metadata: Metadata = {
  title: 'How Rallvo works',
  description:
    'Three short, fictional stories: asking someone to watch a child, finding out where a child is, and sharing a cab home.',
};

export const viewport: Viewport = { themeColor: '#FBFAF6' };

export default function DemoPage() {
  preload('/fonts/sentient/Sentient-Light.woff2', {
    as: 'font',
    type: 'font/woff2',
    crossOrigin: 'anonymous',
  });
  return (
    <div
      data-testid="demo"
      className={`${homeFontVariables} font-home-sans flex min-h-screen flex-col bg-cream text-ink-soft`}
    >
      <SiteNav tone="home" current="demo" />
      <main className="mx-auto w-full max-w-[1160px] flex-1 px-5 md:px-8">
        <DemoPlayer />
      </main>
      <SiteFooter tone="home" photoCredit={false} />
    </div>
  );
}

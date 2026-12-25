import type { Metadata, Viewport } from 'next';
import { preload } from 'react-dom';
import { DemoPlayer } from '@/components/demo-player';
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
      className={`${homeFontVariables} font-home-sans min-h-screen bg-cream text-ink-soft`}
    >
      <SiteNav tone="home" current="demo" />
      <main className="mx-auto max-w-[1160px] px-5 md:px-8">
        <DemoPlayer />
      </main>
    </div>
  );
}

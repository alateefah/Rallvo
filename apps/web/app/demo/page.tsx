import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { preload } from 'react-dom';
import { Brand } from '@/components/brand';
import { DemoPlayer } from '@/components/demo-player';
import { GALLERY_FOCUS, GALLERY_LINK } from '@/components/landing/home-styles';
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
      <div className="border-b border-rule bg-cream text-ink">
        <nav className="mx-auto flex max-w-[1160px] items-center justify-between px-5 py-5 md:px-8">
          <Link href="/" aria-label="Rallvo home" className={GALLERY_FOCUS}>
            <Brand weight="medium" />
          </Link>
          <Link href="/" className={`inline-flex min-h-11 items-center text-sm ${GALLERY_LINK}`}>
            Back to Rallvo
          </Link>
        </nav>
      </div>
      <main className="mx-auto max-w-[1160px] px-5 md:px-8">
        <DemoPlayer />
      </main>
    </div>
  );
}

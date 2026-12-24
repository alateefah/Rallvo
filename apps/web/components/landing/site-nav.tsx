import Link from 'next/link';
import { Brand } from '@/components/brand';
import { GALLERY_BUTTON_QUIET, GALLERY_FOCUS } from './home-styles';
import type { SiteTone } from './site-footer';

const NAV_LINK = `font-medium text-ink-soft transition-colors hover:text-ink motion-reduce:transition-none ${GALLERY_FOCUS}`;

export function SiteNav({ tone = 'default' }: { tone?: SiteTone }) {
  if (tone === 'home') {
    return (
      <div className="border-b border-rule bg-cream text-ink">
        <nav
          aria-label="Site"
          className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 md:px-8"
        >
          <Link href="/" aria-label="Rallvo home" className={GALLERY_FOCUS}>
            <Brand weight="medium" />
          </Link>
          <div className="hidden items-center gap-8 text-sm md:flex">
            <Link href="#how" className={NAV_LINK}>
              How it works
            </Link>
            <Link href="#families" className={NAV_LINK}>
              Families
            </Link>
            <Link href="#partners" className={NAV_LINK}>
              Resorts &amp; attractions
            </Link>
            <Link href="#pricing" className={NAV_LINK}>
              Pricing
            </Link>
          </div>
          <Link href="/demo" className={`inline-flex items-center text-sm ${GALLERY_BUTTON_QUIET}`}>
            Try the demo
          </Link>
        </nav>
      </div>
    );
  }
  return (
    <nav
      aria-label="Site"
      className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 md:px-8"
    >
      <Link href="/" aria-label="Rallvo home">
        <Brand />
      </Link>
      <div className="hidden items-center gap-8 text-sm font-semibold md:flex">
        <Link href="#how">How it works</Link>
        <Link href="#families">Families</Link>
        <Link href="#partners">Resorts &amp; attractions</Link>
        <Link href="#pricing">Pricing</Link>
      </div>
      <Link
        href="/demo"
        className="inline-flex min-h-11 items-center rounded-full bg-ink px-4 py-2.5 text-sm font-bold text-white transition hover:bg-teal md:px-5"
      >
        Try the demo
      </Link>
    </nav>
  );
}

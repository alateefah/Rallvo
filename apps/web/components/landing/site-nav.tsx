import Link from 'next/link';
import { Brand } from '@/components/brand';
import { GALLERY_BUTTON_PRIMARY, GALLERY_BUTTON_QUIET, GALLERY_FOCUS } from './home-styles';
import type { SiteTone } from './site-footer';

const NAV_LINK = `font-medium text-ink-soft transition-colors hover:text-ink motion-reduce:transition-none ${GALLERY_FOCUS}`;

const HOME_SECTIONS = [
  { id: 'how', label: 'How it works' },
  { id: 'families', label: 'Families' },
  { id: 'partners', label: 'Resorts & attractions' },
  { id: 'pricing', label: 'Pricing' },
] as const;

/**
 * `current="demo"` is the same home nav on `/demo`: section links go back to the homepage and
 * "Try the demo" is shown as the current page. `homeLinks` points the section links at the
 * homepage without marking anything current (the organizer sign-in screens).
 */
export function SiteNav({
  tone = 'default',
  current,
  homeLinks = false,
}: {
  tone?: SiteTone;
  current?: 'demo';
  homeLinks?: boolean;
}) {
  if (tone === 'home') {
    const onDemo = current === 'demo';
    const sectionHref = (id: string) => (onDemo || homeLinks ? `/#${id}` : `#${id}`);
    return (
      <div className="sticky top-0 z-40 border-b border-rule bg-cream text-ink">
        <nav
          aria-label="Site"
          className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 md:px-8"
        >
          <Link href="/" aria-label="Rallvo home" className={GALLERY_FOCUS}>
            <Brand weight="medium" />
          </Link>
          <div className="hidden items-center gap-8 text-sm md:flex">
            {HOME_SECTIONS.map(({ id, label }) => (
              <Link key={id} href={sectionHref(id)} className={NAV_LINK}>
                {label}
              </Link>
            ))}
          </div>
          <Link
            href="/demo"
            aria-current={onDemo ? 'page' : undefined}
            className={`inline-flex items-center text-sm ${onDemo ? GALLERY_BUTTON_PRIMARY : GALLERY_BUTTON_QUIET}`}
          >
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

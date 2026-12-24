import Link from 'next/link';
import { Brand } from '@/components/brand';
import { HOME_FOCUS } from './home-styles';

export type SiteTone = 'default' | 'dark';

const LINK = 'inline-flex min-h-11 items-center font-semibold text-white';

const DARK_LINK = `inline-flex min-h-11 items-center font-medium text-mint-ink ${HOME_FOCUS}`;

export function SiteFooter({ tone = 'default' }: { tone?: SiteTone }) {
  if (tone === 'dark') {
    return (
      <footer className="border-t border-ink-rule bg-ink text-cream">
        <div className="mx-auto max-w-7xl px-5 py-12 md:px-8">
          <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
            <Link href="/" aria-label="Rallvo home" className={HOME_FOCUS}>
              <Brand inverse />
            </Link>
            <div className="flex flex-wrap gap-x-6 text-sm">
              <Link href="/privacy" className={DARK_LINK}>
                Privacy
              </Link>
              <Link href="/terms" className={DARK_LINK}>
                Terms
              </Link>
              <a href="mailto:hello@rallvo.com" className={DARK_LINK}>
                hello@rallvo.com
              </a>
            </div>
          </div>
          <div className="mt-10 border-t border-ink-rule pt-6 text-xs text-sage">
            © {new Date().getFullYear()} Rallvo. All rights reserved.
          </div>
        </div>
      </footer>
    );
  }
  return (
    <footer className="bg-ink text-white">
      <div className="mx-auto max-w-7xl px-5 py-12 md:px-8">
        <div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
          <div>
            <Link href="/" aria-label="Rallvo home">
              <Brand inverse />
            </Link>
            <p className="mt-4 text-sm text-white/75">Better experiences, together.</p>
          </div>
          <div className="flex flex-wrap gap-x-6 text-sm">
            <Link href="/privacy" className={LINK}>
              Privacy
            </Link>
            <Link href="/terms" className={LINK}>
              Terms
            </Link>
            <a href="mailto:hello@rallvo.com" className={LINK}>
              hello@rallvo.com
            </a>
          </div>
        </div>
        <div className="mt-10 border-t border-white/10 pt-6 text-xs text-white/75">
          © {new Date().getFullYear()} Rallvo. All rights reserved.
        </div>
      </div>
    </footer>
  );
}

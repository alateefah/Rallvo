import Link from 'next/link';
import { Brand } from '@/components/brand';

const LINK = 'inline-flex min-h-11 items-center font-semibold text-white';

export function SiteFooter() {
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

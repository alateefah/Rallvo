import Link from 'next/link';
import { Brand } from '@/components/brand';
import { GALLERY_FOCUS, GALLERY_LINK } from './home-styles';
import { PHOTO_CREDIT } from './photo-credit';

export type SiteTone = 'default' | 'home';

const LINK = 'inline-flex min-h-11 items-center font-semibold text-white';

const FOOTER_LINK = `inline-flex min-h-11 items-center text-sm ${GALLERY_LINK}`;

const CREDIT_LINK = `text-muted underline decoration-coral-ink underline-offset-4 ${GALLERY_FOCUS}`;

export function SiteFooter({
  tone = 'default',
  photoCredit = true,
}: {
  tone?: SiteTone;
  photoCredit?: boolean;
}) {
  if (tone === 'home') {
    return (
      <footer className="border-t border-rule bg-cream text-ink">
        <div className="mx-auto max-w-7xl px-5 py-12 md:px-8">
          <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
            <Link href="/" aria-label="Rallvo home" className={GALLERY_FOCUS}>
              <Brand weight="medium" />
            </Link>
            <div className="flex flex-wrap gap-x-6">
              <Link href="/privacy" className={FOOTER_LINK}>
                Privacy
              </Link>
              <Link href="/terms" className={FOOTER_LINK}>
                Terms
              </Link>
              <a href="mailto:hello@rallvo.com" className={FOOTER_LINK}>
                hello@rallvo.com
              </a>
            </div>
          </div>
          <div className="mt-10 flex flex-wrap justify-between gap-x-8 gap-y-3 border-t border-rule pt-6 text-xs text-muted">
            <p>© {new Date().getFullYear()} Rallvo. All rights reserved.</p>
            {photoCredit && (
              <p>
                Pool photograph:{' '}
                <a href={PHOTO_CREDIT.fileUrl} className={CREDIT_LINK}>
                  {`\u201C${PHOTO_CREDIT.title}\u201D`}
                </a>{' '}
                by {PHOTO_CREDIT.author},{' '}
                <a href={PHOTO_CREDIT.licenceUrl} className={CREDIT_LINK}>
                  {PHOTO_CREDIT.licence}
                </a>
                , resized and colour-treated, via Wikimedia Commons
              </p>
            )}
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

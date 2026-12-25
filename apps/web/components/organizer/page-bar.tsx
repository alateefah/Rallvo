import Link from 'next/link';
import { GALLERY_LINK } from '@/components/landing/home-styles';

export const textLink = `inline-flex min-h-11 items-center text-sm ${GALLERY_LINK}`;

/** "‹ My outings" on the left, an optional action on the right. */
export function PageBar({ children }: { children?: React.ReactNode }) {
  return (
    <nav className="flex items-center justify-between gap-2 border-b border-rule px-5">
      <Link href="/outings" className={textLink}>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          className="mr-1"
        >
          <path d="M10 3 5 8l5 5" />
        </svg>
        My outings
      </Link>
      {children}
    </nav>
  );
}

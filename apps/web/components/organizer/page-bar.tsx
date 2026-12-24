import Link from 'next/link';

export const textLink = 'inline-flex min-h-11 items-center text-sm font-bold underline';

/** "← My outings" on the left, an optional action on the right. */
export function PageBar({ children }: { children?: React.ReactNode }) {
  return (
    <nav className="flex items-center justify-between gap-2 border-b border-line-soft px-5">
      <Link href="/outings" className={textLink}>
        ← My outings
      </Link>
      {children}
    </nav>
  );
}

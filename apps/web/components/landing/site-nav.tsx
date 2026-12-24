import Link from 'next/link';
import { Brand } from '@/components/brand';

export function SiteNav() {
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

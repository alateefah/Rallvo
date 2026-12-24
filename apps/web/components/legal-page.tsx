import type { ReactNode } from 'react';
import Link from 'next/link';
import { Brand } from '@/components/brand';
import { LEGAL } from '@/lib/legal';

export interface LegalSection {
  id: string;
  heading: string;
  body: ReactNode;
}

export function LegalPage({
  eyebrow,
  title,
  sections,
}: {
  eyebrow: string;
  title: string;
  sections: LegalSection[];
}) {
  return (
    <main className="min-h-screen bg-cream">
      <div className="mx-auto max-w-[680px] px-5 py-6 md:px-0">
        <nav aria-label="Site" className="flex items-center justify-between">
          <Link href="/" aria-label="Rallvo home">
            <Brand />
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-teal underline-offset-4 hover:underline"
          >
            ← Back to home
          </Link>
        </nav>

        <header className="mt-12">
          <p className="eyebrow mb-4 text-coral-ink">{eyebrow}</p>
          <h1 className="text-4xl font-bold leading-tight tracking-[-0.04em] md:text-[40px]">
            {title}
          </h1>
          {LEGAL.lastUpdated && (
            <p className="mt-4 text-sm text-ink/75">Last updated {LEGAL.lastUpdated}</p>
          )}
        </header>

        <nav
          aria-label="On this page"
          className="mt-10 rounded-2xl border border-ink/10 bg-white p-5"
        >
          <p className="text-sm font-bold">On this page</p>
          <ul className="mt-3 text-sm">
            {sections.map((section) => (
              <li key={section.id} className="flex">
                <a
                  className="inline-flex min-h-11 items-center text-teal underline-offset-4 hover:underline"
                  href={`#${section.id}`}
                >
                  {section.heading}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-10 space-y-10">
          {sections.map((section) => (
            <section key={section.id} id={section.id} className="scroll-mt-8">
              <h2 className="text-2xl font-bold tracking-tight">{section.heading}</h2>
              <div className="mt-3 space-y-3 leading-7 text-ink/80">{section.body}</div>
            </section>
          ))}
        </div>

        {/* Minimal footer until the shared footer lands with the new homepage. */}
        <footer className="mt-16 flex flex-wrap gap-x-6 border-t border-ink/10 py-6 text-sm">
          <Link href="/privacy" className="inline-flex min-h-11 items-center font-semibold">
            Privacy
          </Link>
          <Link href="/terms" className="inline-flex min-h-11 items-center font-semibold">
            Terms
          </Link>
          <a
            href="mailto:hello@rallvo.com"
            className="inline-flex min-h-11 items-center font-semibold"
          >
            hello@rallvo.com
          </a>
        </footer>
      </div>
    </main>
  );
}

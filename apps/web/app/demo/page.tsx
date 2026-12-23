import type { Metadata } from 'next';
import Link from 'next/link';
import { Brand } from '@/components/brand';
import { DemoPlayer } from '@/components/demo-player';

export const metadata: Metadata = {
  title: 'How Rallvo works',
  description:
    'Three short, fictional stories: asking someone to watch a child, finding out where a child is, and sharing a cab home.',
};

export default function DemoPage() {
  return (
    <main className="min-h-screen bg-cream">
      <nav className="border-b border-ink/10 bg-white/80 px-4 py-4 md:px-8">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <Link href="/" aria-label="Rallvo home">
            <Brand />
          </Link>
          <Link href="/" className="text-sm font-bold text-ink/70">
            Back to Rallvo
          </Link>
        </div>
      </nav>
      <DemoPlayer />
    </main>
  );
}

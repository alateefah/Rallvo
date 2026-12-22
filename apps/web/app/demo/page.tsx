import type { Metadata } from 'next';
import Link from 'next/link';
import { Brand } from '@/components/brand';
import { DemoDashboard } from '@/components/demo-dashboard';

export const metadata: Metadata = {
  title: 'Interactive Demonstration',
  description: 'Explore a fictional, client-side Rallvo family coordination demonstration.',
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
      <DemoDashboard />
    </main>
  );
}

import type { Tone } from '@/lib/demo/engine';

/** Badge colours by tone (DESIGN.md §5). The report-age tag uses the same pair as its row's badge. */
export const BADGE: Record<Tone, string> = {
  with: 'bg-teal-tint text-teal-deep',
  seen: 'bg-coral-tint text-coral-deep',
  none: 'bg-mist text-slate',
  stale: 'text-stale',
};

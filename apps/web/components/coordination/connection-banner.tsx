import { formatClock } from '@/lib/whereabouts';

interface ConnectionBannerProps {
  offline: boolean;
  connected: boolean;
  lastUpdated: number | null;
}

/** "You're offline. Last updated 10:02." right away, or the Phase 3 "No connection." line. */
export function ConnectionBanner({ offline, connected, lastUpdated }: ConnectionBannerProps) {
  if (!offline && connected) return null;
  const updated = lastUpdated !== null ? `Last updated ${formatClock(lastUpdated)}.` : '';
  return (
    <p role="status" className="text-sm font-medium text-coral-deep">
      {offline ? "You're offline." : 'No connection.'} {updated}
    </p>
  );
}

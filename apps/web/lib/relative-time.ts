function minutesSince(iso: string, now: Date | number): number {
  const nowMs = typeof now === 'number' ? now : now.getTime();
  return Math.floor((nowMs - new Date(iso).getTime()) / 60_000);
}

/** "just now", "2 min ago", "3 h ago", "2 days ago". */
export function formatAgo(iso: string, now: Date | number = Date.now()): string {
  const minutes = minutesSince(iso, now);
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  }
  return formatHours(minutes);
}

function formatHours(minutes: number): string {
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.floor(minutes / 60)} h ago`;
}

/** "asked just now", "asked 2 min ago", "asked 3 h ago". */
export function formatAsked(iso: string, now: Date | number = Date.now()): string {
  return `asked ${formatHours(minutesSince(iso, now))}`;
}

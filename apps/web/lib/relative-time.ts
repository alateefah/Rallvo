/** "asked just now", "asked 2 min ago", "asked 3 h ago". */
export function formatAsked(iso: string, now: Date | number = Date.now()): string {
  const nowMs = typeof now === 'number' ? now : now.getTime();
  const minutes = Math.floor((nowMs - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'asked just now';
  if (minutes < 60) return `asked ${minutes} min ago`;
  return `asked ${Math.floor(minutes / 60)} h ago`;
}

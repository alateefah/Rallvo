import { CLOSING_BANNER_MINUTES } from '@rallvo/shared';
import { Notice } from '@/components/organizer/gallery/notice';
import { formatTime } from '@/lib/outing-format';

interface ClosingBannerProps {
  endsAt: string;
  timeZone: string;
  /** Server time in ms (the board's clock). */
  now: number;
}

/** True in the last CLOSING_BANNER_MINUTES before the end, and not after it. */
export function isClosingSoon(endsAt: string, now: number): boolean {
  const left = new Date(endsAt).getTime() - now;
  return left > 0 && left <= CLOSING_BANNER_MINUTES * 60_000;
}

/** The warning above "Right now" in the last 30 minutes. The time is in the outing's time zone. */
export function ClosingBanner({ endsAt, timeZone, now }: ClosingBannerProps) {
  if (!isClosingSoon(endsAt, now)) return null;
  return (
    <Notice role="note" className="font-medium">
      This outing closes at {formatTime(endsAt, timeZone)}. After that, Rallvo closes the group. If
      a child is missing, tell a lifeguard, venue or security staff, or call 911 now.
    </Notice>
  );
}

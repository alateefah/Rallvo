import type { PersonStatus } from '@rallvo/shared';
import { BADGE } from '@/components/demo/demo-badges';
import { personBadge } from '@/lib/activity-words';
import { formatClock } from '@/lib/whereabouts';

const BADGE_BASE = 'inline-block rounded px-2 py-1 font-home-sans text-xs font-medium';

/** One card per current participant, for groups with no children. */
export function PeopleList({
  people,
  viewerId,
  postedAt = null,
}: {
  people: PersonStatus[];
  viewerId: string;
  /** When the current update was posted, shown on the poster's card. */
  postedAt?: string | null;
}) {
  if (people.length === 0) return null;
  return (
    <ul aria-label="People" className="flex flex-col gap-2">
      {people.map((p) => {
        const badge = personBadge(p);
        const mist = badge.tone === 'mist';
        return (
          <li
            key={p.participant.participantId}
            className="flex flex-col gap-1 rounded border border-rule bg-card p-4"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="break-words text-[15px] font-medium text-ink">
                {p.participant.participantId === viewerId ? 'You' : p.participant.displayName}
              </span>
              <span
                className={`${BADGE_BASE} ${mist ? 'bg-mist italic text-slate' : BADGE[badge.tone as 'with' | 'none']}`}
              >
                {badge.text}
              </span>
            </div>
            {p.state === 'posted' && postedAt && (
              <p className="break-words text-sm text-muted">{formatClock(Date.parse(postedAt))}</p>
            )}
            {p.reply && (
              <p className="break-words text-sm text-muted">
                {formatClock(Date.parse(p.reply.at))}
                {p.reply.late && ' · Sent late'}
              </p>
            )}
            {p.reply?.note && (
              <q className="block break-words text-sm text-ink-soft">{p.reply.note}</q>
            )}
          </li>
        );
      })}
    </ul>
  );
}

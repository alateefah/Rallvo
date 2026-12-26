import type { ActivityEntry } from '@rallvo/shared';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { Notice } from '@/components/organizer/gallery/notice';
import { activityText, lateSuffix } from '@/lib/activity-words';
import type { UseActivity } from '@/lib/use-coordination';
import { formatClock } from '@/lib/whereabouts';

interface ActivityListProps extends Pick<UseActivity, 'cursor' | 'loading' | 'error' | 'loadMore'> {
  entries: ActivityEntry[];
  viewerId: string;
}

/** Everything shared in the group, newest first. */
export function ActivityList({
  entries,
  viewerId,
  cursor,
  loading,
  error,
  loadMore,
}: ActivityListProps) {
  return (
    <div className="flex flex-col gap-3">
      {entries.length === 0 ? (
        <p className="text-sm text-muted">Nothing shared yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-rule rounded border border-rule bg-card">
          {entries.map((e) => {
            const words = activityText(e, viewerId);
            const late = lateSuffix(e);
            return (
              <li key={e.id} className="flex gap-3 px-3 py-3">
                <time dateTime={e.at} className="w-16 shrink-0 font-home-mono text-xs text-muted">
                  {formatClock(Date.parse(e.at))}
                </time>
                <div className="min-w-0 flex-1 text-sm text-ink">
                  <p className="break-words">
                    {words.text}
                    {late && <span className="text-muted">{` · ${late}`}</span>}
                  </p>
                  {words.quote && (
                    <q className="mt-0.5 block break-words text-muted">{words.quote}</q>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {error && <Notice role="alert">Not loaded. Try again.</Notice>}
      {cursor !== null && (
        <GalleryButton
          variant="quiet"
          className="min-h-11 self-start px-4 text-sm"
          disabled={loading}
          onClick={() => void loadMore()}
        >
          Show earlier
        </GalleryButton>
      )}
    </div>
  );
}

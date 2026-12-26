'use client';

import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import type { UseOutbox } from '@/lib/use-outbox';

/** What is waiting to be sent, and why something left the list without being sent. */
export function OutboxList({ outbox }: { outbox: UseOutbox }) {
  const { items, notices } = outbox;
  if (items.length === 0 && notices.length === 0) return null;
  return (
    <div role="status" className="flex flex-col gap-2 rounded border border-rule bg-sand p-4">
      {items.length > 0 && (
        <>
          <h3 className="text-base font-medium text-ink">Waiting to send ({items.length})</h3>
          <ul className="flex flex-col gap-1">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words text-sm text-ink">{item.label}</span>
                <GalleryButton
                  variant="quiet"
                  className="min-h-11 px-4 text-sm"
                  aria-label={`Cancel: ${item.label}`}
                  onClick={() => outbox.cancel(item.id)}
                >
                  Cancel
                </GalleryButton>
              </li>
            ))}
          </ul>
        </>
      )}
      {notices.map((n) => (
        <div key={n.id} className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 break-words text-sm text-ink">
            <span className="font-medium">{n.label}</span>
            {' · '}
            {n.message}
          </p>
          <GalleryButton
            variant="quiet"
            className="min-h-11 px-4 text-sm"
            aria-label={`Dismiss: ${n.label}`}
            onClick={() => outbox.dismissNotice(n.id)}
          >
            Dismiss
          </GalleryButton>
        </div>
      ))}
    </div>
  );
}

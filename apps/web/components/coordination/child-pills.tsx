'use client';

import type { ChildStatus } from '@rallvo/shared';
import { GALLERY_FOCUS } from '@/components/landing/home-styles';
import { pillDot, pillStatus } from '@/lib/coordination';

interface ChildPillsProps {
  items: ChildStatus[];
  selectedId: string;
  viewerId: string;
  now: number;
  onSelect: (id: string) => void;
}

/** One pill per child: the name, a short status and a colour dot. The selected one is ink. */
export function ChildPills({ items, selectedId, viewerId, now, onSelect }: ChildPillsProps) {
  return (
    <div role="group" aria-label="Children" className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1">
      {items.map((c) => {
        const selected = c.id === selectedId;
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={selected}
            data-testid={`pill-${c.id}`}
            onClick={() => onSelect(c.id)}
            className={`flex min-h-12 shrink-0 flex-col items-start justify-center rounded px-4 py-1 text-left ${GALLERY_FOCUS} ${
              selected ? 'bg-ink text-cream' : 'border border-line bg-card text-ink'
            }`}
          >
            <span className="font-home-display text-lg font-light leading-tight">{c.name}</span>
            <span
              className={`flex items-center gap-1.5 text-xs ${selected ? 'text-on-ink' : 'text-muted'}`}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${c.openAlertId ? 'bg-coral-ink' : pillDot(c, now)} ${selected ? 'ring-1 ring-cream' : ''}`}
              />
              {c.openAlertId ? 'Urgent alert' : pillStatus(c, viewerId, now)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

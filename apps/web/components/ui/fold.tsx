'use client';

import { useId, useState } from 'react';
import { GALLERY_FOCUS } from '@/components/landing/home-styles';

interface FoldProps {
  title: string;
  /** Muted text on the right of the row. */
  summary?: React.ReactNode;
  defaultOpen?: boolean;
  /** `h2` on the guest page, `h3` under the organizer's page sections. */
  headingLevel?: 'h2' | 'h3';
  /** Puts an id (and tabIndex -1) on the heading so focus can be moved to it. */
  headingId?: string;
  children: React.ReactNode;
}

export function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 12"
      className={`h-3 w-3 shrink-0 transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path d="M4 1.5 8.5 6 4 10.5" />
    </svg>
  );
}

/**
 * A full-width row that opens its content in place. The content is mounted only while open, so
 * a form inside keeps what was typed for as long as the fold stays open.
 */
export function Fold({
  title,
  summary,
  defaultOpen = false,
  headingLevel = 'h2',
  headingId,
  children,
}: FoldProps) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  const Heading = headingLevel;
  return (
    <div className="border-b border-rule">
      <Heading id={headingId} tabIndex={headingId ? -1 : undefined} className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className={`flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left ${GALLERY_FOCUS}`}
        >
          <span className="text-base font-medium text-ink">{title}</span>
          <span className="flex min-w-0 items-center gap-2 text-sm font-normal text-muted">
            {summary && <span className="min-w-0 break-words text-right">{summary}</span>}
            <Chevron open={open} />
          </span>
        </button>
      </Heading>
      {open && (
        <div id={panelId} className="flex flex-col gap-4 pb-4 pt-1">
          {children}
        </div>
      )}
    </div>
  );
}

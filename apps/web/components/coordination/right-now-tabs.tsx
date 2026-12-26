'use client';

import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { GALLERY_FOCUS } from '@/components/landing/home-styles';

export type RightNowTab = 'now' | 'activity';
const TABS: { id: RightNowTab; label: string }[] = [
  { id: 'now', label: 'Now' },
  { id: 'activity', label: 'Activity' },
];

interface RightNowTabsProps {
  tab: RightNowTab;
  onTab: (tab: RightNowTab) => void;
  now: ReactNode;
  /** Mounted only while its tab is selected. */
  activity: ReactNode;
}

/** The Now | Activity switch. Now stays mounted (open rows survive a visit to Activity). */
export function RightNowTabs({ tab, onTab, now, activity }: RightNowTabsProps) {
  const base = useId();
  const refs = useRef<Record<RightNowTab, HTMLButtonElement | null>>({
    now: null,
    activity: null,
  });
  const ids = (t: RightNowTab) => ({ tab: `${base}-tab-${t}`, panel: `${base}-panel-${t}` });

  function onKeyDown(e: KeyboardEvent) {
    const i = TABS.findIndex((t) => t.id === tab);
    const next =
      e.key === 'ArrowRight'
        ? (i + 1) % TABS.length
        : e.key === 'ArrowLeft'
          ? (i - 1 + TABS.length) % TABS.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? TABS.length - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    const target = TABS[next]?.id;
    if (!target) return;
    onTab(target);
    refs.current[target]?.focus();
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        role="tablist"
        aria-label="Right now"
        onKeyDown={onKeyDown}
        className="grid grid-cols-2 gap-1 rounded border border-line bg-sand p-1"
      >
        {TABS.map((t) => {
          const selected = t.id === tab;
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[t.id] = el;
              }}
              type="button"
              role="tab"
              id={ids(t.id).tab}
              aria-selected={selected}
              aria-controls={ids(t.id).panel}
              tabIndex={selected ? 0 : -1}
              onClick={() => onTab(t.id)}
              className={`min-h-11 rounded px-4 text-[15px] font-medium ${GALLERY_FOCUS} ${
                selected ? 'bg-ink text-cream' : 'text-ink'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={ids('now').panel}
        aria-labelledby={ids('now').tab}
        hidden={tab !== 'now'}
        className={tab === 'now' ? 'flex flex-col gap-4' : undefined}
      >
        {now}
      </div>
      <div
        role="tabpanel"
        id={ids('activity').panel}
        aria-labelledby={ids('activity').tab}
        hidden={tab !== 'activity'}
      >
        {tab === 'activity' && activity}
      </div>
    </div>
  );
}

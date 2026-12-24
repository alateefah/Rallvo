import type { TimelineEntry } from '@/lib/demo/engine';

export function ActivityPanel({ timeline }: { timeline: TimelineEntry[] }) {
  return (
    <aside
      data-testid="activity"
      className="rounded-sm bg-ink p-6 text-on-ink min-[481px]:p-7 lg:self-start"
    >
      <h2 className="border-b border-on-ink/35 pb-3 font-home-display text-2xl font-light text-cream">
        Activity
      </h2>
      <ol data-testid="timeline">
        {timeline.map((item) =>
          item.clock === '' ? (
            // Divider between two moments of the same outing.
            <li
              key={item.id}
              className="border-t border-on-ink/35 py-3 font-home-sans text-[0.8125rem] font-medium text-coral-light"
            >
              {item.text}
            </li>
          ) : (
            <li
              key={item.id}
              className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-2 border-b border-on-ink/[0.18] py-3 last:border-b-0"
            >
              <span
                data-testid="activity-clock"
                className="font-home-mono text-[0.8125rem] text-on-ink"
              >
                {item.clock}
              </span>
              <div>
                <p className="text-sm text-on-ink">{item.text}</p>
                {item.quote && <p className="mt-1 text-sm text-on-ink-soft">“{item.quote}”</p>}
              </div>
            </li>
          ),
        )}
      </ol>
    </aside>
  );
}

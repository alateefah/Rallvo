import { ClockIcon } from '@/components/icons';

export interface OutingRow {
  child: string;
  status: string;
  sharedBy: string;
  age: string;
  stale: boolean;
}

export const OUTING_ROWS: readonly OutingRow[] = [
  {
    child: 'Mia',
    status: 'With you, at the pool deck',
    sharedBy: 'Shared by you',
    age: '2 min ago',
    stale: false,
  },
  {
    child: 'Theo',
    status: 'With Aunt Maya, at the snack bar',
    sharedBy: 'Shared by Aunt Maya',
    age: '6 min ago',
    stale: false,
  },
  {
    child: 'Ellie',
    status: 'Was with Uncle Daniel, at the wave pool',
    sharedBy: 'Shared by Uncle Daniel',
    age: 'Out of date · 40 min ago',
    stale: true,
  },
];

const TAG_BASE = 'font-home-mono text-[0.8125rem] rounded px-2 py-1';
// Recent rows: tag on the right; below 400 px (and always for the long stale tag) it sits under the lines.
const TAG_BESIDE =
  'justify-self-end row-span-2 col-start-2 row-start-1 max-[399px]:row-span-1 max-[399px]:col-start-1 max-[399px]:row-start-3 max-[399px]:justify-self-start';
const TAG_STACKED = 'col-start-1 row-start-3 justify-self-start mt-1';
const TAG_RECENT = `text-teal-deep bg-teal-tint ${TAG_BESIDE}`;
const TAG_STALE = `text-stale inline-flex items-center gap-1 ${TAG_STACKED}`;

export function OutingCard() {
  return (
    <div className="relative -mt-24 mx-4 xl:absolute xl:-left-10 xl:-bottom-8 xl:mx-0 xl:mt-0 xl:w-[340px]">
      <div
        role="region"
        aria-label="Example outing (fictional)"
        className="rounded-sm bg-card p-6 shadow-card"
      >
        <div className="flex items-baseline justify-between gap-4 border-b border-ink pb-3">
          <span className="font-home-display text-[1.375rem] font-light text-ink">
            Palm Cove, Saturday
          </span>
          <span className="text-xs text-muted">5 adults in this outing</span>
        </div>
        <ul role="list">
          {OUTING_ROWS.map((row) => (
            <li
              key={row.child}
              className={`grid items-center gap-x-4 py-3 ${
                row.stale
                  ? 'grid-cols-1 mt-2 rounded border border-dashed border-stale-border bg-stale-tint px-3'
                  : 'grid-cols-[minmax(0,1fr)_auto] max-[399px]:grid-cols-1 border-b border-rule'
              }`}
            >
              <span className="font-home-display text-3xl font-light leading-tight text-ink">
                {row.child}
              </span>
              <div className="col-start-1 row-start-2">
                <p className={`text-sm ${row.stale ? 'text-stale' : 'text-ink-soft'}`}>
                  {row.status}
                </p>
                <p className="text-xs text-muted">{row.sharedBy}</p>
              </div>
              <span className={`${TAG_BASE} ${row.stale ? TAG_STALE : TAG_RECENT}`}>
                {row.stale && <ClockIcon aria-hidden="true" className="h-4 w-4" />}
                {row.age}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-3 text-xs text-muted">
        A fictional outing. Every line is what an adult shared, with its age.
      </p>
    </div>
  );
}

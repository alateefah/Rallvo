import { ClockIcon } from '@/components/icons';

export interface DaySheetRow {
  child: string;
  status: string;
  sharedBy: string;
  age: string;
  stale: boolean;
}

export const DAY_SHEET_ROWS: readonly DaySheetRow[] = [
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

const TAG_BASE =
  'justify-self-end font-home-mono text-sm rounded border border-ink-rule px-2 py-1 text-cream whitespace-nowrap row-span-2 col-start-2 row-start-1 md:row-span-1 md:col-start-auto md:row-start-auto max-[399px]:row-span-1 max-[399px]:col-start-1 max-[399px]:row-start-3 max-[399px]:justify-self-start';
const TAG_STALE =
  'border-dashed border-stale-dark-border text-stale-dark inline-flex items-center gap-1';

export function DaySheet() {
  return (
    <div role="region" aria-label="Example outing (fictional)">
      <div className="flex items-baseline justify-between gap-4 border-b-[1.5px] border-coral pb-3 text-sm font-medium text-sage">
        <span className="text-cream">Palm Cove, Saturday</span>
        <span>5 adults in this outing</span>
      </div>
      <ul role="list">
        {DAY_SHEET_ROWS.map((row) => (
          <li
            key={row.child}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-ink-rule py-4 max-[399px]:grid-cols-1 md:grid-cols-[minmax(0,4fr)_minmax(0,5fr)_minmax(0,3fr)]"
          >
            <span
              className={`font-home-display text-[clamp(2rem,3vw+0.5rem,3rem)] leading-tight ${
                row.stale ? 'text-sage' : 'text-cream'
              }`}
            >
              {row.child}
            </span>
            <div className="col-start-1 row-start-2 md:col-start-auto md:row-start-auto">
              <p className="text-mint-ink">{row.status}</p>
              <p className="text-sm text-sage">{row.sharedBy}</p>
            </div>
            <span className={row.stale ? `${TAG_BASE} ${TAG_STALE}` : TAG_BASE}>
              {row.stale && <ClockIcon aria-hidden="true" className="h-4 w-4" />}
              {row.age}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-sage">
        A fictional outing. Every line is what an adult shared, with its age.
      </p>
    </div>
  );
}

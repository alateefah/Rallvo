export interface OutingRow {
  child: string;
  status: string;
  sharedBy: string;
  age: string;
  /** An older update: shown in the neutral tone. */
  past: boolean;
}

export const OUTING_ROWS: readonly OutingRow[] = [
  {
    child: 'Mia',
    status: 'With you, at the pool deck',
    sharedBy: 'Shared by you',
    age: '2 min ago',
    past: false,
  },
  {
    child: 'Theo',
    status: 'With Aunt Maya, at the snack bar',
    sharedBy: 'Shared by Aunt Maya',
    age: '6 min ago',
    past: false,
  },
  {
    child: 'Ellie',
    status: 'Was with Uncle Daniel, at the wave pool',
    sharedBy: 'Shared by Uncle Daniel',
    age: '40 min ago',
    past: true,
  },
];

const TAG_BASE = 'font-home-mono text-[0.8125rem] rounded px-2 py-1';
// Tag on the right; below 400 px it sits under the lines.
const TAG_BESIDE =
  'justify-self-end row-span-2 col-start-2 row-start-1 max-[399px]:row-span-1 max-[399px]:col-start-1 max-[399px]:row-start-3 max-[399px]:justify-self-start';
const TAG_RECENT = `text-teal-deep bg-teal-tint ${TAG_BESIDE}`;
// An older update: the time only, in the neutral tone.
const TAG_PAST = `text-slate bg-mist ${TAG_BESIDE}`;

export function OutingCard() {
  return (
    <div className="relative -mt-24 mx-4 xl:absolute xl:-left-[170px] xl:top-1/3 xl:mx-0 xl:mt-0 xl:w-[340px]">
      <div
        role="region"
        aria-label="Example outing (fictional)"
        className="rounded-sm bg-card p-6 shadow-lift"
      >
        <div className="flex flex-col gap-1 border-b border-ink pb-3">
          <span className="font-home-display text-[1.375rem] font-light text-ink">
            Palm Cove, Saturday
          </span>
          <span className="text-xs text-muted">5 adults in this outing</span>
        </div>
        <ul role="list">
          {OUTING_ROWS.map((row) => (
            <li
              key={row.child}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-rule py-3 max-[399px]:grid-cols-1"
            >
              <span className="font-home-display text-3xl font-light leading-tight text-ink">
                {row.child}
              </span>
              <div className="col-start-1 row-start-2">
                <p className="text-sm text-ink-soft">{row.status}</p>
                <p className="text-xs text-muted">{row.sharedBy}</p>
              </div>
              <span className={`${TAG_BASE} ${row.past ? TAG_PAST : TAG_RECENT}`}>{row.age}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

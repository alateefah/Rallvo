import type { ChildCard, PersonCard } from '@/lib/demo/engine';
import { Avatar } from './avatar';
import { BADGE } from './demo-badges';

const BADGE_BASE = 'inline-block rounded px-2 py-1 font-home-sans text-xs font-medium';
const TAG_BASE = 'inline-block rounded px-2 py-1 font-home-mono text-[0.8125rem]';

function ChildRow({ child }: { child: ChildCard }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-rule py-4 last:border-b-0 max-[399px]:grid-cols-1">
      <div className="col-start-1 row-start-1 flex flex-wrap items-baseline gap-x-3">
        <span className="font-home-display text-3xl font-light leading-tight text-ink">
          {child.name}
        </span>{' '}
        <span className="text-sm text-muted">age {child.age}</span>
      </div>{' '}
      <div className="col-start-2 row-span-2 row-start-1 flex flex-col items-end gap-1 max-[399px]:col-start-1 max-[399px]:row-span-1 max-[399px]:row-start-3 max-[399px]:items-start">
        <span data-testid={`status-${child.id}`} className={`${BADGE_BASE} ${BADGE[child.tone]}`}>
          {child.badge}
        </span>
        {child.reportAge && !child.badge.endsWith(child.reportAge) && (
          <span
            data-testid={`report-age-${child.id}`}
            aria-hidden="true"
            className={`${TAG_BASE} ${BADGE[child.tone]}`}
          >
            {child.reportAge}
          </span>
        )}
      </div>{' '}
      <p
        data-testid={`report-${child.id}`}
        className="col-start-1 row-start-2 text-sm text-ink-soft"
      >
        {child.report}
        {child.reportAge && <span className="sr-only">, {child.reportAge}.</span>}
      </p>
    </li>
  );
}

function PersonRow({ person }: { person: PersonCard }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-rule py-3 last:border-b-0">
      <Avatar name={person.name} />
      <span className="font-home-sans text-base font-medium text-ink">{person.name}</span>
      <span data-testid={`person-${person.name}`} className={`${BADGE_BASE} ${BADGE[person.tone]}`}>
        {person.badge}
      </span>
      {person.note && <span className="text-sm text-muted">“{person.note}”</span>}
    </li>
  );
}

export function ChildrenCard({
  childCards,
  people,
}: {
  childCards: ChildCard[];
  people: PersonCard[];
}) {
  return (
    <section className="mt-8 rounded-sm bg-card p-6 shadow-lift">
      <h3 className="border-b border-ink pb-3 font-home-display text-[1.375rem] font-light text-ink">
        {childCards.length > 0 ? 'Children' : 'People'}
      </h3>
      <ul>
        {childCards.map((child) => (
          <ChildRow key={child.id} child={child} />
        ))}
        {people.map((person) => (
          <PersonRow key={person.name} person={person} />
        ))}
      </ul>
    </section>
  );
}

import { AGE_RANGES, type OutingReport } from '@rallvo/shared';
import { formatDateTime, formatPaymentTime } from '@/lib/outing-format';

const ROLE_LABEL = {
  organizer: 'Organizer',
  co_organizer: 'Co-organizer',
  guest: 'Guest',
} as const;
const ENDED_EARLY = 'Ended early by the organizer';
const SECTION_TITLE = 'border-b border-rule pb-2 text-base font-medium text-ink';
const MONO = 'font-home-mono text-[13px] text-slate';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className={SECTION_TITLE}>{title}</h2>
      {children}
    </section>
  );
}

/** The report as plain sections. The footer text leads, so it is read before anything else. */
export function ReportView({ report }: { report: OutingReport }) {
  const { header, totals } = report;
  const tz = header.timeZone;
  return (
    <div className="flex flex-col gap-6">
      <p role="note" className="rounded-sm bg-sand p-4 text-sm text-ink">
        {report.footer}
      </p>

      <div className="flex flex-col gap-1">
        <p className="break-words font-home-display text-xl font-light text-ink">{header.name}</p>
        <p className={MONO}>
          {formatDateTime(header.startsAt, tz)} to {formatDateTime(header.endsAt, tz)}
        </p>
        <p className={MONO}>
          {header.endedEarly
            ? `${ENDED_EARLY}, ${formatDateTime(header.endedAt, tz)}`
            : `Ended ${formatDateTime(header.endedAt, tz)}`}
        </p>
        <p className="text-sm text-slate">{report.scopeNote}</p>
      </div>

      <Section title="Participants">
        <ul className="flex flex-col">
          {report.participants.map((p, i) => (
            <li
              key={i}
              className="flex flex-wrap justify-between gap-x-3 border-b border-rule py-2 text-[15px] text-ink"
            >
              <span className="break-words">{p.displayName}</span>
              <span className="text-slate">{ROLE_LABEL[p.role]}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Children">
        {report.children.length === 0 ? (
          <p className="text-sm text-slate">None recorded</p>
        ) : (
          <ul className="flex flex-col">
            {report.children.map((c, i) => (
              <li key={i} className="flex flex-col gap-0.5 border-b border-rule py-2">
                <span className="break-words font-home-display text-lg font-light text-ink">
                  {c.name}
                </span>
                <span className="text-sm text-slate">
                  {[
                    AGE_RANGES.find((r) => r.value === c.ageRange)?.label,
                    c.guardian ? `Guardian: ${c.guardian}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'No age range or guardian recorded'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Totals">
        <ul className="flex flex-col gap-1 text-[15px] text-ink">
          <li>Reports: {totals.reports}</li>
          <li>Replies: {totals.replies}</li>
          <li>
            Questions: {totals.questions.sorted} sorted, {totals.questions.unresolved} unresolved,{' '}
            {totals.questions.canceled} cancelled
          </li>
          <li>
            Alerts: {totals.alerts.reunited} reunited, {totals.alerts.mistaken} raised by mistake,{' '}
            {totals.alerts.unresolved} unresolved
          </li>
          <li>Alert responses: {totals.alertResponses}</li>
          <li>Updates: {totals.updates}</li>
          <li>Update replies: {totals.updateReplies}</li>
        </ul>
      </Section>

      <Section title="Timeline">
        {report.timeline.length === 0 ? (
          <p className="text-sm text-slate">Nothing was recorded</p>
        ) : (
          <ol className="flex flex-col">
            {report.timeline.map((e, i) => (
              <li key={i} className="flex flex-col gap-0.5 border-b border-rule py-3 text-[15px]">
                <span className={MONO}>
                  {formatPaymentTime(e.at, tz)}
                  {e.late ? ' · Sent late' : ''}
                </span>
                <span className="break-words text-ink">
                  {e.by}
                  {e.child ? ` · ${e.child}` : ''}
                </span>
                <span className="break-words text-ink">{e.action}</span>
                {e.detail && <span className="break-words text-slate">{e.detail}</span>}
                {e.outcome && <span className="break-words text-slate">Outcome: {e.outcome}</span>}
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}

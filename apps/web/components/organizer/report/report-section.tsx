import Link from 'next/link';
import type { OutingResponse } from '@rallvo/shared';
import { textLink } from '@/components/organizer/page-bar';
import { formatDay } from '@/lib/outing-format';
import { reportWindowLine } from './report-copy';

/** Where the report is shown on the outing page, per `reportState`. Nothing for none/pending. */
export function ReportSection({ outing }: { outing: OutingResponse }) {
  if (outing.reportState === 'available') {
    return (
      <section
        aria-labelledby="report-title"
        className="flex flex-col gap-1 border-b border-rule pb-3"
      >
        <h2 id="report-title" className="text-base font-medium text-ink">
          Report
        </h2>
        {outing.reportAvailableUntil && (
          <p className="text-sm text-slate">
            {reportWindowLine(outing.reportAvailableUntil, outing.timeZone)}
          </p>
        )}
        <Link href={`/outings/${outing.id}/report`} className={`${textLink} self-start`}>
          View report
        </Link>
      </section>
    );
  }
  if (outing.reportState === 'deleted') {
    const at = outing.reportDeletedAt;
    return (
      <section aria-labelledby="report-title" className="flex flex-col gap-1">
        <h2 id="report-title" className="text-base font-medium text-ink">
          Report
        </h2>
        <p className="text-[15px] text-slate">
          {at ? `Report deleted on ${formatDay(at, outing.timeZone)}` : 'Report deleted'}
        </p>
      </section>
    );
  }
  return null;
}

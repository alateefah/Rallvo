'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import type { OutingReport } from '@rallvo/shared';
import { GALLERY_BUTTON_QUIET } from '@/components/landing/home-styles';
import { TITLE_CLASS } from '@/components/organizer/gallery/gallery-classes';
import { Notice } from '@/components/organizer/gallery/notice';
import { PageBar, textLink } from '@/components/organizer/page-bar';
import { DeleteReportRow } from '@/components/organizer/report/delete-report-row';
import { FeedbackForm } from '@/components/organizer/report/feedback-form';
import { reportWindowLine } from '@/components/organizer/report/report-copy';
import { ReportView } from '@/components/organizer/report/report-view';
import { ApiError } from '@/lib/api';
import { reportPath, reportPdfUrl } from '@/lib/report-api';
import { useApiData } from '@/lib/use-api-data';
import { useAuthedApi } from '@/lib/use-authed-api';

export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const call = useAuthedApi();
  const { data: report, error, loading } = useApiData<OutingReport>(reportPath(id));
  // The window can close while the page is open: drop the report then, as for a 404. A later
  // 404 also hides what was loaded earlier (useApiData keeps its last data on a failed fetch).
  const [windowClosed, setWindowClosed] = useState(false);
  const availableUntil = report?.availableUntil;
  useEffect(() => {
    if (!availableUntil) return;
    const wait = new Date(availableUntil).getTime() - Date.now();
    if (wait <= 0) {
      setWindowClosed(true);
      return;
    }
    // Longer than a timer can hold: the next load re-checks.
    if (wait > 2 ** 31 - 1) return;
    const timer = setTimeout(() => setWindowClosed(true), wait);
    return () => clearTimeout(timer);
  }, [availableUntil]);
  const notAvailable = windowClosed || (error instanceof ApiError && error.status === 404);
  const visibleReport = notAvailable ? null : report;

  return (
    <>
      <PageBar />
      <div className="flex flex-col gap-5 px-5 py-6">
        <h1 className={TITLE_CLASS}>Outing report</h1>
        {loading && <p className="text-slate">Loading…</p>}
        {(!!error || windowClosed) && (
          <Notice role="alert" className="font-medium">
            {notAvailable
              ? 'This report is no longer available. Rallvo deletes it 24 hours after the outing ends.'
              : "We couldn't load this report. Refresh the page to try again."}
          </Notice>
        )}
        {notAvailable && (
          <Link href={`/outings/${id}`} className={`${textLink} self-start`}>
            Back to the outing
          </Link>
        )}
        {visibleReport && (
          <>
            <p className="font-home-mono text-[13px] text-slate">
              {reportWindowLine(visibleReport.availableUntil, visibleReport.header.timeZone)}
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <a
                href={reportPdfUrl(id)}
                className={`inline-flex items-center justify-center ${GALLERY_BUTTON_QUIET}`}
              >
                Download PDF
              </a>
              <Link href={`/outings/${id}`} className={textLink}>
                Back to the outing
              </Link>
            </div>
            <DeleteReportRow
              outingId={id}
              call={call}
              onDeleted={() => router.push(`/outings/${id}`)}
            />
            <FeedbackForm outingId={id} call={call} />
            <ReportView report={visibleReport} />
          </>
        )}
      </div>
    </>
  );
}

import type { ReportKindValue } from '@rallvo/shared';
import { ALERT_REPORT_KINDS } from '../coordination.constants';

export type AlertReportKind = (typeof ALERT_REPORT_KINDS)[number];

/** True for the alert responses that are statements about where the child is (they write a report). */
export function isAlertReportKind(kind: string): kind is AlertReportKind {
  return (ALERT_REPORT_KINDS as readonly string[]).includes(kind);
}

/** The Phase 3 report kind an alert response writes. */
export function reportKindFor(kind: AlertReportKind): ReportKindValue {
  return kind === 'with_child' ? 'with_me' : kind;
}

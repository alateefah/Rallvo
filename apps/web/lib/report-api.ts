import type { CreateFeedbackBody, OutingResponse } from '@rallvo/shared';
import { ApiError } from './api';
import type { ApiCall } from './group-api';
import { getApiUrl } from './organizer-app';

const NETWORK = "We couldn't reach Rallvo. Check your connection and try again.";
const SIGNED_OUT = "You've been signed out. Sign in again to continue.";
const GENERIC = 'Something went wrong. Try again.';

export const reportPath = (outingId: string) => `/outings/${outingId}/report`;

/** The PDF is a plain link to the API (the organizer cookie goes with it), never a fetch. */
export const reportPdfUrl = (outingId: string) =>
  `${getApiUrl()}/v1/outings/${encodeURIComponent(outingId)}/report.pdf`;

export const endOuting = (call: ApiCall, outingId: string) =>
  call<OutingResponse>(`/outings/${outingId}/end`, { method: 'POST' });

export const deleteReport = (call: ApiCall, outingId: string) =>
  call<void>(reportPath(outingId), { method: 'DELETE' });

export const sendFeedback = (call: ApiCall, outingId: string, body: CreateFeedbackBody) =>
  call<void>(`/outings/${outingId}/feedback`, { method: 'POST', body: JSON.stringify(body) });

/** Plain words for a failed "End outing". The raw API message is never shown. */
export function endErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return NETWORK;
  if (error.status === 401) return SIGNED_OUT;
  if (error.code === 'outing_not_active') {
    return "This outing can't be ended now. Refresh to see its latest status.";
  }
  if (error.status === 404) return "We couldn't find this outing. Go back to My outings.";
  return GENERIC;
}

/** Plain words for a failed delete or feedback. A 404 means the report window is over. */
export function reportActionErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return NETWORK;
  if (error.status === 401) return SIGNED_OUT;
  if (error.status === 404) return 'This report is no longer available. Go back to the outing.';
  return GENERIC;
}

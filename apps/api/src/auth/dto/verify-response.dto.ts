import type { OrganizerSummary } from './me-response.dto';

export type VerifyResponse = { nameRequired: true } | { organizer: OrganizerSummary };

/** What the service hands the controller: the body, plus the raw session value to set as a cookie. */
export interface VerifyOutcome {
  body: VerifyResponse;
  sessionToken?: string;
}

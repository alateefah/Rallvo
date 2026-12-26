// Keep this package a single file with no relative imports: in local development
// Node loads it straight from TypeScript source (type stripping), and Node's
// resolver cannot follow an extensionless `./other` import. Deployed builds use
// the compiled dist/ (see apps/api/Dockerfile).

/**
 * The Rallvo Group Pass. The website displays this, and the API will charge
 * from it, so the advertised and charged price cannot drift apart.
 */
export const GROUP_PASS = {
  code: 'GROUP_PASS_7D',
  name: 'Rallvo Group Pass',
  amountMinor: 1499,
  currency: 'CAD',
  billing: 'one_time',
  maxDurationDays: 7,
  /** Tax is added on top at checkout; the price above is before tax. */
  taxInclusive: false,
} as const;

/** Shown next to the price wherever it appears. */
export const PRICE_TAX_NOTE = '+ applicable taxes';

/** Maximum lengths of the resort enquiry form fields, shared by the form and the API. */
export const CONTACT_LIMITS = { name: 80, email: 254, organisation: 120, message: 2000 } as const;

/** Founder sets this; the cleanup job and the Privacy page both read it. 0 means "not set". */
export const CONTACT_RETENTION_MONTHS: number = 24;

/** Formats a minor-unit CAD amount the way the site shows it, e.g. 1499 → "C$14.99". */
export function formatCad(amountMinor: number): string {
  if (!Number.isInteger(amountMinor) || amountMinor < 0) {
    throw new Error(`Invalid amount in minor units: ${amountMinor}`);
  }
  return `C$${(amountMinor / 100).toFixed(2)}`;
}

// --- Outings API shapes ----------------------------------------------------

export type OutingPaymentStatus =
  'pending' | 'paid' | 'failed' | 'expired' | 'partially_refunded' | 'refunded';

/** The outing status shown to people: the stored status, with `active` and `expired` derived from time. */
export type OutingDisplayStatus =
  'draft' | 'payment_pending' | 'scheduled' | 'active' | 'expired' | 'canceled' | 'completed';

export interface OutingPaymentItem {
  id: string;
  status: OutingPaymentStatus;
  createdAt: string;
  reviewReason: string | null;
}

/** An outing as the API returns it. Dates are ISO strings. */
export interface OutingResponse {
  id: string;
  name: string;
  timeZone: string;
  startsAt: string;
  endsAt: string;
  destination: string | null;
  venueContact: string | null;
  status: OutingDisplayStatus;
  isPaid: boolean;
  /** An Entitlement row exists for the outing. True even after a full refund. */
  hasEntitlement: boolean;
  hasOpenCheckout: boolean;
  underReview: boolean;
  payments: OutingPaymentItem[];
  /** When the organizer ended the outing early. Null otherwise. */
  endedAt: string | null;
  /** When the outing closed: `endedAt` for an early end, `endsAt` otherwise. Null while open. */
  closedAt: string | null;
  reportState: ReportState;
  /** End of the report window (`closedAt` + REPORT_WINDOW_HOURS). Null until the outing closes. */
  reportAvailableUntil: string | null;
  /** When the group data and report were deleted. Null until then. */
  reportDeletedAt: string | null;
}

// --- Phase 5: closure, report and feedback ---------------------------------

/** Hours the organizer can read the report after the outing closes. */
export const REPORT_WINDOW_HOURS = 24;
/** Minutes before the end when the closing push goes out. */
export const CLOSING_WARNING_MINUTES = 15;
/** Minutes before the end when the closing banner shows. */
export const CLOSING_BANNER_MINUTES = 30;
export const FEEDBACK_COMMENT_MAX = 500;
/** Feedback comments are cleared this many days after they are written. */
export const FEEDBACK_COMMENT_RETENTION_DAYS = 30;

/** none: no report (unpaid, never opened); pending: paid, not closed; available: in the window; deleted: purged. */
export type ReportState = 'none' | 'pending' | 'available' | 'deleted';

export type FeedbackRating = 'went_well' | 'mixed' | 'did_not_work';
export const FEEDBACK_RATINGS: readonly FeedbackRating[] = ['went_well', 'mixed', 'did_not_work'];

export interface CreateFeedbackBody {
  rating: FeedbackRating;
  comment?: string;
}

export interface ReportPerson {
  displayName: string;
  role: 'organizer' | 'co_organizer' | 'guest';
  /** The adult left or was removed before the outing closed. */
  left: boolean;
}
export interface ReportChild {
  name: string;
  ageRange: AgeRangeValue | null;
  /** Display name of the guardian, or null when none was set. */
  guardian: string | null;
}
export interface ReportTotals {
  reports: number;
  replies: number;
  questions: { sorted: number; unresolved: number; canceled: number };
  alerts: { reunited: number; mistaken: number; unresolved: number };
  alertResponses: number;
  updates: number;
  updateReplies: number;
}
export interface ReportTimelineEntry {
  /** ISO time the action was tapped (the time it was received when no tapped time exists). */
  at: string;
  /** Sent late: the record reached the server after it was tapped. */
  late: boolean;
  by: string;
  child: string | null;
  /** The action in plain words. */
  action: string;
  /** Place or note, when there is one. */
  detail: string | null;
  outcome: string | null;
}
export interface OutingReport {
  header: {
    name: string;
    timeZone: string;
    startsAt: string;
    endsAt: string;
    /** `endedAt` for an early end, otherwise `endsAt`. */
    endedAt: string;
    endedEarly: boolean;
  };
  participants: ReportPerson[];
  children: ReportChild[];
  totals: ReportTotals;
  timeline: ReportTimelineEntry[];
  /** End of the report window, ISO. */
  availableUntil: string;
  /** Shown at the top of the in-app view and on every PDF page. */
  footer: string;
  /** What the report does and doesn't contain. */
  scopeNote: string;
}

// --- Sentry privacy rules -------------------------------------------------

/**
 * Privacy rules for what Rallvo sends to Sentry, shared by the web app and the API.
 *
 * The SDKs are configured to collect no IPs, headers, cookies, bodies or query
 * strings (`dataCollection`). These scrubbers run on every error, span and log
 * as a second line of defence, so a default that changes in a future SDK
 * release, or a value attached by hand, cannot carry tokens or personal details
 * out of the app.
 */

export interface ScrubOptions {
  /**
   * Keep URL paths (without query strings). The web app keeps them to show which
   * page failed; the API drops them, because spans and errors already carry the
   * route pattern (`GET /v1/outings/:id`) without the path's values.
   */
  keepPath: boolean;
}

/** Removes the query string and fragment from a URL or path. */
export function stripQuery(url: string): string {
  const end = url.search(/[?#]/);
  return end < 0 ? url : url.slice(0, end);
}

/** Attributes that hold a whole URL or path: query stripped, or dropped without keepPath. */
const URL_KEYS = ['url.full', 'url.path', 'http.url', 'http.target', 'url', 'path'];
/** Attributes that are never sent: query strings, fragments, user agents, raw errors. */
const ALWAYS_DROPPED_KEYS = [
  'url.query',
  'url.fragment',
  'http.query',
  'http.fragment',
  'user_agent.original',
  'err',
];

/** Applies the URL rules to a flat attribute map (span attributes, log attributes, trace data). */
export function scrubAttributes(
  attributes: Record<string, unknown>,
  options: ScrubOptions,
): Record<string, unknown> {
  const out = { ...attributes };
  for (const key of ALWAYS_DROPPED_KEYS) delete out[key];
  for (const key of URL_KEYS) {
    if (!(key in out)) continue;
    const value = out[key];
    if (options.keepPath && typeof value === 'string') out[key] = stripQuery(value);
    else delete out[key];
  }
  return out;
}

/** The parts of a streamed span this scrubber touches (structural, so no SDK import). */
export interface ScrubbableSpan {
  name: string;
  attributes?: Record<string, unknown>;
}

/**
 * Scrubs a span before it is sent. Without keepPath, a server span that matched
 * no route is renamed `GET <unmatched>`, since its name would be the raw path.
 */
export function scrubSentrySpan<T extends ScrubbableSpan>(span: T, options: ScrubOptions): T {
  const attributes = span.attributes ?? {};
  const scrubbed: T = { ...span, attributes: scrubAttributes(attributes, options) };
  if (!options.keepPath && !attributes['http.route'] && /\s\//.test(span.name)) {
    scrubbed.name = `${span.name.split(/\s/)[0]} <unmatched>`;
  }
  return scrubbed;
}

/** The parts of a Sentry log this scrubber touches. */
export interface ScrubbableLog {
  attributes?: Record<string, unknown>;
}

export function scrubSentryLog<T extends ScrubbableLog>(log: T, options: ScrubOptions): T {
  return log.attributes ? { ...log, attributes: scrubAttributes(log.attributes, options) } : log;
}

/** The parts of a Sentry error event this scrubber touches. */
export interface ScrubbableEvent {
  request?: {
    url?: string;
    query_string?: unknown;
    cookies?: unknown;
    headers?: unknown;
    data?: unknown;
    env?: unknown;
  };
  user?: Record<string, unknown>;
  breadcrumbs?: ScrubbableBreadcrumb[];
  contexts?: { trace?: { data?: Record<string, unknown> } & Record<string, unknown> } & Record<
    string,
    unknown
  >;
}

export interface ScrubbableBreadcrumb {
  message?: string;
  data?: Record<string, unknown>;
}

/** Breadcrumb fields that hold URLs: fetch/xhr/http (`url`), navigation (`from`, `to`). */
const BREADCRUMB_URL_FIELDS = ['url', 'from', 'to'] as const;

function scrubBreadcrumb(crumb: ScrubbableBreadcrumb): ScrubbableBreadcrumb {
  if (!crumb.data) return crumb;
  const data = { ...crumb.data };
  for (const field of BREADCRUMB_URL_FIELDS) {
    if (typeof data[field] === 'string') data[field] = stripQuery(data[field]);
  }
  delete data['http.query'];
  delete data['http.fragment'];
  return { ...crumb, data };
}

export function scrubSentryEvent<T extends ScrubbableEvent>(event: T, options: ScrubOptions): T {
  const scrubbed: T = { ...event };

  if (event.request) {
    const { url } = event.request;
    scrubbed.request = {
      ...(options.keepPath && typeof url === 'string' ? { url: stripQuery(url) } : {}),
    };
    // Keep the HTTP method: it carries no personal data and helps triage.
    const method = (event.request as { method?: unknown }).method;
    if (typeof method === 'string') (scrubbed.request as { method?: string }).method = method;
  }

  if (event.user) {
    // Only an id set on purpose survives; never an IP address, email or name.
    const id = event.user.id;
    scrubbed.user = typeof id === 'string' || typeof id === 'number' ? { id } : undefined;
  }

  if (event.breadcrumbs) scrubbed.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb);

  // Errors inside a request copy the active span's attributes (url.full, ...) here.
  const traceData = event.contexts?.trace?.data;
  if (traceData) {
    scrubbed.contexts = {
      ...event.contexts,
      trace: { ...event.contexts?.trace, data: scrubAttributes(traceData, options) },
    };
  }

  return scrubbed;
}

// Group onboarding (phase 2a)
export const GROUP_NAME_MAX = 40;

export const AGE_RANGES = [
  { value: 'under_3', label: 'Under 3' },
  { value: 'age_3_5', label: '3–5' },
  { value: 'age_6_8', label: '6–8' },
  { value: 'age_9_12', label: '9–12' },
  { value: 'age_13_plus', label: '13+' },
] as const;
export type AgeRangeValue = (typeof AGE_RANGES)[number]['value'];
export type MemberStatusValue = 'pending' | 'approved' | 'declined' | 'removed' | 'left';
export type MemberRoleValue = 'guest' | 'co_organizer';
export type GroupClosedReason = 'ended' | 'pass_inactive' | 'unpaid';

export interface GroupInvitation {
  token: string;
  expiresAt: string;
}
export interface GroupRequest {
  id: string;
  displayName: string;
  requestedAt: string;
  sameNameAsOther: boolean;
}
export interface GroupAdult {
  id: string;
  displayName: string;
  role: MemberRoleValue;
  approvedAt: string;
}
export const NOTIFY_STATUSES = ['not_confirmed', 'ready', 'unavailable'] as const;
export type NotifyStatusValue = (typeof NOTIFY_STATUSES)[number];
export interface NotificationsSelf {
  status: NotifyStatusValue;
  confirmedAt: string | null;
  endpoint: string | null;
  testSent: boolean;
  publicKey: string;
}
export interface ManagedAdult extends GroupAdult {
  notifyStatus: NotifyStatusValue;
}
export interface GroupChild {
  id: string;
  name: string;
  ageRange: AgeRangeValue | null;
  // null means a guardian is needed.
  guardian:
    { kind: 'organizer' } | { kind: 'member'; memberId: string; displayName: string } | null;
}
export interface GroupResponse {
  organizerName: string;
  open: boolean;
  canManage: boolean;
  canEditChildren: boolean;
  canSetCoOrganizer: boolean;
  closedReason: GroupClosedReason | null;
  invitation: GroupInvitation | null;
  requests: GroupRequest[];
  adults: ManagedAdult[];
  organizerNotifyStatus: NotifyStatusValue;
  self: NotificationsSelf | null;
  children: GroupChild[];
}
export interface InvitePreview {
  organizerName: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  existing?: { outingId: string };
}
export interface JoinResponse {
  outingId: string;
  status: MemberStatusValue;
}
export interface GuestMe {
  memberId: string;
  displayName: string;
  status: MemberStatusValue;
  role: MemberRoleValue;
}
export interface GuestOutingResponse {
  me: GuestMe;
  organizerName: string;
  closedReason: GroupClosedReason | null;
  outing: { name: string; startsAt: string; endsAt: string; timeZone: string } | null;
  adults: GroupAdult[] | null;
  children: GroupChild[] | null;
  notifications: NotificationsSelf | null;
  manage: GroupResponse | null; // co-organizer only
}

// ---- Phase 3: coordination ----
export const FRESH_MINUTES = 15;
export const PLACE_MAX = 60;
export const QUESTION_TEXT_MAX = 140;
export const OBSERVED_MINUTES = [5, 10, 15, 30, 60] as const;

export const REPORT_KINDS = ['with_me', 'can_see', 'saw_earlier', 'no_longer'] as const;
export type ReportKindValue = (typeof REPORT_KINDS)[number];
export const REPLY_KINDS = [
  'with_me',
  'can_see',
  'saw_earlier',
  'not_with_me',
  'checking',
  'unable',
] as const;
export type ReplyKindValue = (typeof REPLY_KINDS)[number];
export const QUESTION_OUTCOMES = ['resolved', 'unresolved', 'canceled'] as const;
export type QuestionOutcomeValue = (typeof QUESTION_OUTCOMES)[number];
export type QuestionStatusValue = 'open' | QuestionOutcomeValue;

export const ORGANIZER_PARTICIPANT_ID = 'organizer';

export interface ParticipantRef {
  participantId: string;
  displayName: string;
  left: boolean;
}
export interface StatementView {
  id: string;
  source: 'report' | 'reply';
  by: ParticipantRef;
  kind: ReportKindValue | ReplyKindValue;
  place: string | null;
  observedAt: string | null;
  at: string;
  receivedAt: string;
  late: boolean;
  questionId: string | null;
  note: string | null;
}
export type ChildState = 'with' | 'seen' | 'earlier' | 'stale' | 'unclaimed' | 'none';
export interface ChildStatus {
  id: string;
  name: string;
  ageRange: AgeRangeValue | null;
  state: ChildState;
  withNow: { participantId: string; displayName: string; since: string }[];
  latest: StatementView | null;
  others: StatementView[];
  othersMore: number;
  recent: StatementView[];
  openQuestionId: string | null;
  openAlertId: string | null;
  viewerCanEndClaim: boolean;
}
export interface QuestionParticipant {
  by: ParticipantRef;
  latest: StatementView | null;
}
export type TimelineEntry =
  | { kind: 'asked'; at: string; by: ParticipantRef; text: string | null }
  | { kind: 'reply'; at: string; by: ParticipantRef; reply: StatementView }
  | { kind: 'reminder'; at: string; by: ParticipantRef; recipientCount: number }
  | {
      kind: 'closed';
      at: string;
      by: ParticipantRef;
      outcome: QuestionOutcomeValue;
      sortedWith: string | null;
    };
export interface QuestionView {
  id: string;
  childId: string;
  childName: string;
  askedBy: ParticipantRef;
  text: string | null;
  status: QuestionStatusValue;
  createdAt: string;
  closedAt: string | null;
  asked: QuestionParticipant[];
  repliedCount: number;
  askedCount: number;
  remindableCount: number;
  remindersLeft: number;
  remindRetryAfterSeconds: number | null;
  canMarkSorted: boolean;
  viewerCanCancel: boolean;
  timeline: TimelineEntry[];
}
export interface CoordinationResponse {
  serverNow: string;
  open: boolean;
  closedReason: GroupClosedReason | null;
  viewer: { participantId: string; displayName: string; canCancelAny: boolean };
  participants: { id: string; displayName: string; role: 'organizer' | MemberRoleValue }[];
  children: ChildStatus[];
  questions: QuestionView[];
  alertsEnabled: boolean;
  alerts: AlertView[];
  update: UpdateView | null;
  people: PersonStatus[];
  activity: ActivityEntry[];
  activityCursor: string | null;
}

export interface ReportBody {
  childId: string;
  kind: ReportKindValue;
  place?: string;
  observedMinutesAgo?: (typeof OBSERVED_MINUTES)[number];
  elapsedMs: number;
  clientRef: string;
}
export interface QuestionBody {
  childId: string;
  text?: string;
  elapsedMs: number;
  clientRef: string;
}
export interface ReplyBody {
  kind: ReplyKindValue;
  note?: string;
  place?: string;
  observedMinutesAgo?: (typeof OBSERVED_MINUTES)[number];
  elapsedMs: number;
  clientRef: string;
}
export interface ReminderBody {
  clientRef: string;
}
export interface CloseBody {
  outcome: QuestionOutcomeValue;
  clientRef: string;
}

// ---- Phase 4: urgent alerts ----
export const ALERT_LIMIT = 3;
export const ALERT_WINDOW_MINUTES = 15;
export const STAFF_NOTE_MAX = 60;
export const PENDING_DELIVERY_MINUTES = 2;
export const CLOSED_ALERT_VISIBLE_MINUTES = 60;

export const ALERT_RESPONSE_KINDS = [
  'acknowledge',
  'checking',
  'can_see',
  'saw_earlier',
  'with_child',
  'staff_contacted',
] as const;
export type AlertResponseKindValue = (typeof ALERT_RESPONSE_KINDS)[number];
export const ALERT_OUTCOMES = ['reunited', 'mistaken', 'unresolved'] as const;
export type AlertOutcomeValue = (typeof ALERT_OUTCOMES)[number];
export type AlertStatusValue = 'open' | AlertOutcomeValue;
export type NotificationState = 'device' | 'sent' | 'pending' | 'failed' | 'not_set_up';

export interface AlertResponseView {
  id: string;
  by: ParticipantRef;
  kind: AlertResponseKindValue;
  place: string | null;
  observedAt: string | null;
  note: string | null;
  at: string;
  receivedAt: string;
  late: boolean;
}
export interface AlertPerson {
  by: ParticipantRef;
  latest: AlertResponseView | null;
  notification: { state: NotificationState; at: string | null } | null;
}
export type AlertTimelineEntry =
  | { kind: 'raised'; at: string; by: ParticipantRef; note: string | null }
  | { kind: 'response'; at: string; by: ParticipantRef; response: AlertResponseView }
  | {
      kind: 'closed';
      at: string;
      by: ParticipantRef;
      outcome: AlertOutcomeValue;
      reunitedWith: string | null;
    };
export interface AlertLastSeen {
  kind: 'with_me' | 'can_see' | 'saw_earlier';
  place: string | null;
  at: string;
  by: ParticipantRef;
}
export interface AlertView {
  id: string;
  childId: string;
  childName: string;
  raisedBy: ParticipantRef;
  note: string | null;
  questionId: string | null;
  status: AlertStatusValue;
  at: string;
  receivedAt: string;
  late: boolean;
  closedAt: string | null;
  closedBy: ParticipantRef | null;
  reunitedWith: string | null;
  lastSeen: AlertLastSeen | null;
  people: AlertPerson[];
  respondedCount: number;
  askedCount: number;
  viewerCanClose: boolean;
  canConfirmReunion: boolean;
  timeline: AlertTimelineEntry[];
}

export interface AlertBody {
  childId: string;
  note?: string;
  questionId?: string;
  elapsedMs: number;
  clientRef: string;
}
export interface AlertResponseBody {
  kind: AlertResponseKindValue;
  place?: string;
  observedMinutesAgo?: (typeof OBSERVED_MINUTES)[number];
  note?: string;
  elapsedMs: number;
  clientRef: string;
}
export interface AlertCloseBody {
  outcome: AlertOutcomeValue;
  clientRef: string;
}
export interface PushReceiptBody {
  token: string;
}

// ---- Group updates and activity ----
export const UPDATE_TEXT_MAX = 200;
export const NOTE_MAX = 140;
export const UPDATE_REPLY_KINDS = ['in', 'not_me', 'on_my_way', 'at_meeting_point'] as const;
export type UpdateReplyKindValue = (typeof UPDATE_REPLY_KINDS)[number];
export type UpdateStatusValue = 'open' | 'replaced' | 'closed';

export interface UpdateReplyView {
  kind: UpdateReplyKindValue;
  note: string | null;
  at: string;
  late: boolean;
}
export interface UpdateView {
  id: string;
  text: string;
  postedBy: ParticipantRef;
  at: string;
  late: boolean;
  asked: { by: ParticipantRef; latest: UpdateReplyView | null }[];
  repliedCount: number;
  askedCount: number;
  viewerCanReply: boolean;
  viewerCanClose: boolean;
}
export interface PersonStatus {
  participant: ParticipantRef;
  role: 'organizer' | MemberRoleValue;
  state: 'posted' | 'replied' | 'waiting' | 'idle';
  reply: UpdateReplyView | null;
}
export type ActivityEntry = {
  id: string;
  at: string;
  tappedAt: string | null;
  late: boolean;
  by: ParticipantRef | null;
} & (
  | {
      kind: 'report';
      childName: string;
      report: ReportKindValue;
      place: string | null;
      observedAt: string | null;
      note: string | null;
    }
  | { kind: 'question_asked'; childName: string; text: string | null }
  | { kind: 'question_reply'; childName: string; reply: ReplyKindValue; note: string | null }
  | { kind: 'reminder'; childName: string; recipientCount: number }
  | {
      kind: 'question_closed';
      childName: string;
      outcome: QuestionOutcomeValue;
      sortedWith: string | null;
    }
  | { kind: 'alert_raised'; childName: string; note: string | null }
  | {
      kind: 'alert_response';
      childName: string;
      response: AlertResponseKindValue;
      note: string | null;
    }
  | { kind: 'alert_closed'; childName: string; outcome: AlertOutcomeValue }
  | { kind: 'update_posted'; text: string }
  | { kind: 'update_reply'; reply: UpdateReplyKindValue; note: string | null }
  | { kind: 'update_closed' }
);
export interface ActivityPage {
  entries: ActivityEntry[];
  cursor: string | null;
}

export interface UpdateBody {
  text: string;
  elapsedMs: number;
  clientRef: string;
}
export interface UpdateReplyBody {
  kind: UpdateReplyKindValue;
  note?: string;
  elapsedMs: number;
  clientRef: string;
}
export interface UpdateCloseBody {
  clientRef: string;
}

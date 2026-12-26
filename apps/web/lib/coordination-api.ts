import type {
  ActivityPage,
  AlertBody,
  AlertCloseBody,
  AlertOutcomeValue,
  AlertResponseBody,
  CloseBody,
  CoordinationResponse,
  QuestionBody,
  QuestionOutcomeValue,
  ReminderBody,
  ReplyBody,
  ReportBody,
  UpdateBody,
  UpdateCloseBody,
  UpdateReplyBody,
} from '@rallvo/shared';
import { ApiError } from './api';

/** Either `apiFetch` (guest page) or `useAuthedApi()` (organizer page: a 401 goes to /sign-in). */
export type ApiCall = <T>(path: string, init?: RequestInit) => Promise<T>;

/** One button press. Kept across "Try again" so the retry reuses `clientRef` and `at`. */
export interface Tap {
  clientRef: string;
  /** `performance.now()` when the button was pressed. */
  at: number;
  /** `Date.now()` when the button was pressed; survives a stopped perf clock (a sleeping phone). */
  wall: number;
}

export function newTap(): Tap {
  return { clientRef: crypto.randomUUID(), at: performance.now(), wall: Date.now() };
}

/**
 * A 4xx (other than 408) is the API's answer: the write did not happen. A network error, a
 * timeout, a 408 or any 5xx may have been committed, so a retry must resend the same tap.
 */
export function isAnsweredError(e: unknown): e is ApiError {
  return e instanceof ApiError && e.status < 500 && e.status !== 408;
}

/** Every coordination read and write gives up after this long. */
export const REQUEST_TIMEOUT_MS = 10_000;

/** A request that took longer than REQUEST_TIMEOUT_MS. Not an ApiError: it counts as a network failure. */
export class RequestTimeoutError extends Error {
  constructor() {
    super('Request timed out');
    this.name = 'TimeoutError';
  }
}

/**
 * Calls with an AbortSignal and rejects with RequestTimeoutError after 10 s, even if the caller
 * ignores the signal, so a request that never settles cannot leave the page waiting forever.
 */
function timed<T = CoordinationResponse>(
  call: ApiCall,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new RequestTimeoutError());
    }, REQUEST_TIMEOUT_MS);
  });
  return Promise.race([call<T>(path, { ...init, signal: controller.signal }), timeout]).finally(
    () => clearTimeout(timer),
  );
}

/**
 * Milliseconds since the tap: the larger of the monotonic gap and the wall-clock gap, so a
 * stopped perf clock (a sleeping phone) or a restored tap (`at` NaN) cannot understate it, and a
 * wall clock set backwards cannot make it negative. Non-finite inputs are ignored.
 */
export function tapAgeMs(tap: Tap, nowPerf = performance.now(), nowWall = Date.now()): number {
  const gaps = [nowPerf - tap.at, nowWall - tap.wall].filter(Number.isFinite);
  return Math.round(Math.max(0, ...gaps));
}

const base = (outingId: string) => `/outings/${encodeURIComponent(outingId)}/coordination`;
const post = (call: ApiCall, path: string, body: unknown) =>
  timed(call, path, { method: 'POST', body: JSON.stringify(body) });

export function getCoordination(call: ApiCall, outingId: string): Promise<CoordinationResponse> {
  return timed(call, base(outingId));
}

export function postReport(
  call: ApiCall,
  outingId: string,
  body: Omit<ReportBody, 'elapsedMs' | 'clientRef'>,
  tap: Tap,
) {
  const payload: ReportBody = { ...body, elapsedMs: tapAgeMs(tap), clientRef: tap.clientRef };
  return post(call, `${base(outingId)}/reports`, payload);
}

export function postQuestion(
  call: ApiCall,
  outingId: string,
  body: Omit<QuestionBody, 'elapsedMs' | 'clientRef'>,
  tap: Tap,
) {
  const payload: QuestionBody = { ...body, elapsedMs: tapAgeMs(tap), clientRef: tap.clientRef };
  return post(call, `${base(outingId)}/questions`, payload);
}

export function postReply(
  call: ApiCall,
  outingId: string,
  questionId: string,
  body: Omit<ReplyBody, 'elapsedMs' | 'clientRef'>,
  tap: Tap,
) {
  const payload: ReplyBody = { ...body, elapsedMs: tapAgeMs(tap), clientRef: tap.clientRef };
  return post(
    call,
    `${base(outingId)}/questions/${encodeURIComponent(questionId)}/replies`,
    payload,
  );
}

export function postReminder(call: ApiCall, outingId: string, questionId: string, tap: Tap) {
  const payload: ReminderBody = { clientRef: tap.clientRef };
  return post(
    call,
    `${base(outingId)}/questions/${encodeURIComponent(questionId)}/reminders`,
    payload,
  );
}

export function postClose(
  call: ApiCall,
  outingId: string,
  questionId: string,
  outcome: QuestionOutcomeValue,
  tap: Tap,
) {
  const payload: CloseBody = { outcome, clientRef: tap.clientRef };
  return post(call, `${base(outingId)}/questions/${encodeURIComponent(questionId)}/close`, payload);
}

export function postAlert(
  call: ApiCall,
  outingId: string,
  body: Omit<AlertBody, 'elapsedMs' | 'clientRef'>,
  tap: Tap,
) {
  const payload: AlertBody = { ...body, elapsedMs: tapAgeMs(tap), clientRef: tap.clientRef };
  return post(call, `${base(outingId)}/alerts`, payload);
}

export function postAlertResponse(
  call: ApiCall,
  outingId: string,
  alertId: string,
  body: Omit<AlertResponseBody, 'elapsedMs' | 'clientRef'>,
  tap: Tap,
) {
  const payload: AlertResponseBody = {
    ...body,
    elapsedMs: tapAgeMs(tap),
    clientRef: tap.clientRef,
  };
  return post(call, `${base(outingId)}/alerts/${encodeURIComponent(alertId)}/responses`, payload);
}

export function postAlertClose(
  call: ApiCall,
  outingId: string,
  alertId: string,
  outcome: AlertOutcomeValue,
  tap: Tap,
) {
  const payload: AlertCloseBody = { outcome, clientRef: tap.clientRef };
  return post(call, `${base(outingId)}/alerts/${encodeURIComponent(alertId)}/close`, payload);
}

export function postUpdate(
  call: ApiCall,
  outingId: string,
  body: Omit<UpdateBody, 'elapsedMs' | 'clientRef'>,
  tap: Tap,
) {
  const payload: UpdateBody = { ...body, elapsedMs: tapAgeMs(tap), clientRef: tap.clientRef };
  return post(call, `${base(outingId)}/updates`, payload);
}

export function postUpdateReply(
  call: ApiCall,
  outingId: string,
  updateId: string,
  body: Omit<UpdateReplyBody, 'elapsedMs' | 'clientRef'>,
  tap: Tap,
) {
  const payload: UpdateReplyBody = { ...body, elapsedMs: tapAgeMs(tap), clientRef: tap.clientRef };
  return post(call, `${base(outingId)}/updates/${encodeURIComponent(updateId)}/replies`, payload);
}

export function postUpdateClose(call: ApiCall, outingId: string, updateId: string, tap: Tap) {
  const payload: UpdateCloseBody = { clientRef: tap.clientRef };
  return post(call, `${base(outingId)}/updates/${encodeURIComponent(updateId)}/close`, payload);
}

/** The next page of Activity, older than `cursor`. */
export function getActivityPage(
  call: ApiCall,
  outingId: string,
  cursor: string,
): Promise<ActivityPage> {
  return timed<ActivityPage>(
    call,
    `${base(outingId)}/activity?cursor=${encodeURIComponent(cursor)}`,
  );
}

/**
 * Keeps a request's query string out of text we log or send back.
 *
 * - `replaceUrl` swaps the full URL (as sent, or decoded) for the bare path.
 *   Used on 4xx client messages: they describe the client's own input, so the
 *   words are left alone ("status must be one of active, archived").
 * - `redactForLog` also removes every `key=value` pair, and the bare value of
 *   any sensitive-looking key (token, phone, email, ...). Used on logged errors
 *   and stacks, which end up in log storage.
 */

/** Keys whose values are treated as secrets or personal data wherever they appear. */
const SENSITIVE_KEY =
  /token|secret|password|passwd|pass|pin|otp|code|key|auth|session|sig|signature|email|phone|mobile|name|dob|birth|address|child/i;

/** A bare value shorter than this is never searched for alone (would mangle e.g. line numbers). */
const MIN_BARE_VALUE_LENGTH = 4;

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

function replaceAll(text: string, targets: Iterable<string>, replacement: string): string {
  // Longest first, so a value that contains another is replaced whole.
  const ordered = [...new Set(targets)].filter(Boolean).sort((a, b) => b.length - a.length);
  return ordered.reduce((out, target) => out.split(target).join(replacement), text);
}

export interface QueryRedactor {
  replaceUrl(text: string): string;
  redactForLog(text: string): string;
}

export function buildQueryRedactor(rawUrl: string, path: string): QueryRedactor {
  const queryStart = rawUrl.indexOf('?');
  if (queryStart < 0) return { replaceUrl: (t) => t, redactForLog: (t) => t };

  const urls = [rawUrl, safeDecode(rawUrl)];
  const pairs: string[] = [];
  const sensitiveValues: string[] = [];
  for (const pair of rawUrl.slice(queryStart + 1).split('&')) {
    const equals = pair.indexOf('=');
    if (equals < 0 || equals === pair.length - 1) continue;
    pairs.push(pair, safeDecode(pair));
    const key = safeDecode(pair.slice(0, equals));
    const rawValue = pair.slice(equals + 1);
    if (SENSITIVE_KEY.test(key)) {
      for (const form of [rawValue, safeDecode(rawValue)]) {
        if (form.length >= MIN_BARE_VALUE_LENGTH) sensitiveValues.push(form);
      }
    }
  }

  const replaceUrl = (text: string) => replaceAll(text, urls, path);
  return {
    replaceUrl,
    redactForLog: (text) =>
      replaceAll(replaceAll(replaceUrl(text), pairs, '[redacted]'), sensitiveValues, '[redacted]'),
  };
}

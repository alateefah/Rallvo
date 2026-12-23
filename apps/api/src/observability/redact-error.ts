import { inspect } from 'node:util';

/**
 * A copy of a thrown value with its message and stack passed through `redact`,
 * for sending to Sentry. The original is left untouched for the response logic.
 * The copy keeps the error's name, so Sentry still groups by type.
 */
export function redactError(exception: unknown, redact: (text: string) => string): Error {
  if (!(exception instanceof Error)) return new Error(redact(inspect(exception)));
  const copy = new Error(redact(exception.message));
  copy.name = exception.name;
  copy.stack = redact(exception.stack ?? `${exception.name}: ${exception.message}`);
  return copy;
}

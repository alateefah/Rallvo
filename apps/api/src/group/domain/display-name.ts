const MAX_CODE_POINTS = 40;
// eslint-disable-next-line no-control-regex -- rejecting control characters is the point
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/;
/**
 * Unicode format characters (zero-width space, bidi marks and overrides, isolates) except
 * ZWNJ and ZWJ, which Persian/Indic names and emoji sequences need.
 */
const FORMAT_CHARS = /(?![\u200C\u200D])\p{Cf}/u;

export class GroupNameError extends Error {
  constructor(message = 'Invalid name') {
    super(message);
    this.name = 'GroupNameError';
  }
}

/** Validates and trims a display or child name. Throws GroupNameError. */
export function parseGroupName(raw: unknown): string {
  if (typeof raw !== 'string') throw new GroupNameError('Name must be a string');
  const name = raw.trim();
  if (name.length === 0) throw new GroupNameError('Name is empty');
  if ([...name].length > MAX_CODE_POINTS) throw new GroupNameError('Name is too long');
  if (CONTROL_CHARS.test(name)) throw new GroupNameError('Name has control characters');
  if (FORMAT_CHARS.test(name)) throw new GroupNameError('Name has format characters');
  return name;
}

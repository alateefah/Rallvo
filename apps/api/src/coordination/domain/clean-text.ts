// eslint-disable-next-line no-control-regex -- stripping control characters is the point
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

/** Removes control characters and trims. Empty means absent (null). */
export function cleanText(raw: string | undefined, max: number): string | null | 'too_long' {
  if (raw === undefined) return null;
  const text = raw.replace(CONTROL_CHARS, '').trim();
  if (text.length === 0) return null;
  return text.length > max ? 'too_long' : text;
}

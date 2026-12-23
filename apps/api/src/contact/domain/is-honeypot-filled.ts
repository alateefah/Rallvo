/** True when the hidden `website` field holds anything but null/absent/empty/whitespace. */
export function isHoneypotFilled(body: unknown): boolean {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return false;
  const value = (body as Record<string, unknown>).website;
  if (value === undefined || value === null || value === '') return false;
  if (typeof value === 'string') return value.trim().length > 0;
  return true;
}

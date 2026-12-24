import type { ContactErrors, ContactField, ContactInput } from './contact-validation';

export type ContactResult =
  | { kind: 'sent' }
  | { kind: 'invalid'; fields: ContactErrors }
  | { kind: 'rate_limited' }
  | { kind: 'failed' };

const FIELDS: ContactField[] = ['name', 'email', 'organisation', 'message'];

/** The API base URL for the contact form, or null when it is not configured. No fallback. */
export function getContactApiUrl(raw: string | undefined = process.env.NEXT_PUBLIC_API_URL) {
  const url = (raw ?? '').trim().replace(/\/+$/, '');
  return url === '' ? null : url;
}

function pickFields(body: unknown): ContactErrors | null {
  if (typeof body !== 'object' || body === null) return null;
  const raw = (body as { fields?: unknown }).fields;
  if (typeof raw !== 'object' || raw === null) return null;
  const fields: ContactErrors = {};
  for (const key of FIELDS) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value === 'string' && value !== '') fields[key] = value;
  }
  return Object.keys(fields).length > 0 ? fields : null;
}

/** Sends the enquiry. Never throws. */
export async function submitContactRequest(
  apiUrl: string,
  input: ContactInput,
  timeoutMs = 15_000,
): Promise<ContactResult> {
  const body: Record<string, string> = {
    name: input.name.trim(),
    email: input.email.trim(),
    organisation: input.organisation.trim(),
  };
  const message = input.message.trim();
  if (message) body.message = message;
  const website = input.website.trim();
  if (website) body.website = website;

  // AbortSignal.timeout is missing in some runtimes (jsdom), so abort by hand.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${apiUrl}/v1/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (response.ok) return { kind: 'sent' };
    if (response.status === 429) return { kind: 'rate_limited' };
    if (response.status === 400) {
      const fields = pickFields(await response.json());
      if (fields) return { kind: 'invalid', fields };
    }
    return { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  } finally {
    clearTimeout(timer);
  }
}

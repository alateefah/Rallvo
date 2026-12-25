import type { Request } from 'express';

export function guestCookieName(outingId: string): string {
  return `rallvo_guest_${outingId}`;
}

/** The raw guest cookie for this outing, or null. Only the outing's own cookie is ever read. */
export function readGuestCookie(req: Request, outingId: string): string | null {
  const raw: unknown = req.cookies?.[guestCookieName(outingId)];
  return typeof raw === 'string' && raw !== '' ? raw : null;
}

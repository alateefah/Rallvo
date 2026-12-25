import type { Request } from 'express';
import { guestCookieName, readGuestCookie } from './guest-cookie';

const req = (cookies: unknown) => ({ cookies }) as unknown as Request;

describe('guestCookieName', () => {
  it('prefixes outing id', () => expect(guestCookieName('abc')).toBe('rallvo_guest_abc'));
});

describe('readGuestCookie', () => {
  it('reads only this outing cookie', () => {
    const r = req({ rallvo_guest_a: 'tok', rallvo_guest_b: 'other' });
    expect(readGuestCookie(r, 'a')).toBe('tok');
    expect(readGuestCookie(r, 'c')).toBeNull();
  });
  it('ignores empty and non-string values', () => {
    expect(readGuestCookie(req({ rallvo_guest_a: '' }), 'a')).toBeNull();
    expect(readGuestCookie(req({ rallvo_guest_a: 5 }), 'a')).toBeNull();
    expect(readGuestCookie(req(undefined), 'a')).toBeNull();
  });
});

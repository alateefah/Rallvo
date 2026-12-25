import { validateSubscription } from './endpoint';

const P256DH = 'B'.repeat(87);
const AUTH = 'a_-0'.repeat(5) + 'xy';
const ok = (endpoint: unknown) => validateSubscription({ endpoint, p256dh: P256DH, auth: AUTH });

describe('validateSubscription', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/x',
    'https://updates.push.services.mozilla.com/wpush/v2/x',
    'https://wns2-par02p.notify.windows.com/w/?token=x',
    'https://web.push.apple.com/x',
    'https://api.push.apple.com/x',
  ])('accepts %s', (endpoint) => {
    expect(ok(endpoint)).toEqual({ endpoint, p256dh: P256DH, auth: AUTH });
  });

  it.each([
    'http://fcm.googleapis.com/x',
    'https://fcm.googleapis.com:8443/x',
    'https://fcm.googleapis.com.evil.test/x',
    'https://evilfcm.googleapis.com/x',
    'https://evilweb.push.apple.com.test/x',
    'https://evil.com/?https://fcm.googleapis.com/',
    'https://user:pw@fcm.googleapis.com/x',
    'https://1.2.3.4/x',
    'https://[::1]/x',
    'not a url',
    '',
    `https://fcm.googleapis.com/${'a'.repeat(1025 - 'https://fcm.googleapis.com/'.length)}`,
  ])('rejects %s', (endpoint) => {
    expect(ok(endpoint)).toBeNull();
  });

  it.each([
    'https://fcm.googleapis.com/x y',
    'https://fcm.googleapis.com/x\n',
    ' https://fcm.googleapis.com/x',
    'https://fcm.googleapis.com/x\t',
    'https://fcm.googleapis.com/x\u0000',
    'https://fcm.googleapis.com/x\u00a0y',
    'https://fcm.googleapis.com/x\u007f',
  ])('rejects an endpoint with whitespace or control characters (%j)', (endpoint) => {
    expect(ok(endpoint)).toBeNull();
  });

  it('accepts an endpoint of exactly 1,024 chars', () => {
    const endpoint = `https://fcm.googleapis.com/${'a'.repeat(1024 - 'https://fcm.googleapis.com/'.length)}`;
    expect(endpoint).toHaveLength(1024);
    expect(ok(endpoint)).not.toBeNull();
  });

  it('compares the host case-insensitively', () => {
    expect(ok('https://FCM.GoogleAPIs.com/x')).not.toBeNull();
  });

  it('rejects wrong key lengths and non-base64url keys', () => {
    const endpoint = 'https://fcm.googleapis.com/x';
    expect(validateSubscription({ endpoint, p256dh: 'B'.repeat(86), auth: AUTH })).toBeNull();
    expect(validateSubscription({ endpoint, p256dh: 'B'.repeat(88), auth: AUTH })).toBeNull();
    expect(validateSubscription({ endpoint, p256dh: P256DH, auth: 'a'.repeat(21) })).toBeNull();
    expect(validateSubscription({ endpoint, p256dh: P256DH, auth: 'a'.repeat(23) })).toBeNull();
    expect(validateSubscription({ endpoint, p256dh: '+'.repeat(87), auth: AUTH })).toBeNull();
    expect(
      validateSubscription({ endpoint, p256dh: P256DH, auth: 'a'.repeat(21) + '=' }),
    ).toBeNull();
    expect(
      validateSubscription({ endpoint, p256dh: P256DH, auth: 'a'.repeat(21) + '/' }),
    ).toBeNull();
  });

  it('rejects non-strings', () => {
    expect(ok(undefined)).toBeNull();
    expect(ok(null)).toBeNull();
    expect(ok(42)).toBeNull();
    expect(ok({})).toBeNull();
    expect(
      validateSubscription({ endpoint: 'https://fcm.googleapis.com/x', p256dh: 1, auth: AUTH }),
    ).toBeNull();
    expect(
      validateSubscription({
        endpoint: 'https://fcm.googleapis.com/x',
        p256dh: P256DH,
        auth: null,
      }),
    ).toBeNull();
  });
});

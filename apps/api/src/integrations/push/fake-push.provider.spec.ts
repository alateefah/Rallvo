import { FAKE_VAPID_PUBLIC_KEY } from './push.constants';
import { FakePushProvider } from './fake-push.provider';

const target = { endpoint: 'https://fcm.googleapis.com/x', p256dh: 'p', auth: 'a' };

describe('FakePushProvider', () => {
  it('records sends and returns sent by default', async () => {
    const p = new FakePushProvider();
    await expect(p.send(target, 'hi')).resolves.toEqual({ kind: 'sent' });
    expect(p.sent).toEqual([{ target, payload: 'hi' }]);
  });

  it('returns a queued result once, then sent again', async () => {
    const p = new FakePushProvider();
    p.nextResult({ kind: 'gone' });
    await expect(p.send(target, 'a')).resolves.toEqual({ kind: 'gone' });
    await expect(p.send(target, 'b')).resolves.toEqual({ kind: 'sent' });
  });

  it('exposes a valid 65-byte uncompressed P-256 public key', () => {
    const bytes = Buffer.from(new FakePushProvider().publicKey(), 'base64url');
    expect(FAKE_VAPID_PUBLIC_KEY).toHaveLength(87);
    expect(bytes).toHaveLength(65);
    expect(bytes[0]).toBe(4);
  });
});

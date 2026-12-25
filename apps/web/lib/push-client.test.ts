import {
  currentEndpoint,
  detectPushSupport,
  permission,
  subscribe,
  unsubscribeCurrent,
  markGone,
  isGone,
  clearGone,
  type PushEnv,
} from './push-client';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit Safari';
const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/120';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari';
const win = (standalone: boolean, push = true) =>
  ({
    matchMedia: () => ({ matches: standalone }),
    ...(push ? { PushManager: function PushManager() {} } : {}),
  }) as unknown as PushEnv['win'];

describe('detectPushSupport', () => {
  it('iOS Safari in a tab needs the Home Screen', () => {
    expect(
      detectPushSupport({ userAgent: IPHONE, serviceWorker: {} } as never, win(false, false)),
    ).toBe('ios_needs_home_screen');
  });
  it('iPadOS (Macintosh UA with touch) is iOS too', () => {
    expect(
      detectPushSupport(
        { userAgent: MAC, maxTouchPoints: 5, serviceWorker: {} } as never,
        win(false, false),
      ),
    ).toBe('ios_needs_home_screen');
  });
  it('a real Mac is not iOS', () => {
    expect(
      detectPushSupport(
        { userAgent: MAC, maxTouchPoints: 0, serviceWorker: {} } as never,
        win(false),
      ),
    ).toBe('supported');
  });
  it('iOS standalone with PushManager is supported', () => {
    expect(detectPushSupport({ userAgent: IPHONE, serviceWorker: {} } as never, win(true))).toBe(
      'supported',
    );
  });
  it('iOS navigator.standalone counts', () => {
    const w = { PushManager: function () {}, matchMedia: () => ({ matches: false }) };
    expect(
      detectPushSupport(
        { userAgent: IPHONE, standalone: true, serviceWorker: {} } as never,
        w as never,
      ),
    ).toBe('supported');
  });
  it('desktop Chrome is supported', () => {
    expect(detectPushSupport({ userAgent: CHROME, serviceWorker: {} } as never, win(false))).toBe(
      'supported',
    );
  });
  it('a browser without serviceWorker is unsupported', () => {
    expect(detectPushSupport({ userAgent: CHROME } as never, win(false))).toBe('unsupported');
  });
  it('a browser without PushManager is unsupported', () => {
    expect(
      detectPushSupport({ userAgent: CHROME, serviceWorker: {} } as never, win(false, false)),
    ).toBe('unsupported');
  });
});

describe('permission', () => {
  it('reads Notification.permission, defaulting to default', () => {
    expect(permission({ Notification: { permission: 'denied' } } as never)).toBe('denied');
    expect(permission({} as never)).toBe('default');
  });
});

function fakeNav(sub: unknown) {
  const pushManager = {
    getSubscription: jest.fn().mockResolvedValue(sub),
    subscribe: jest.fn().mockResolvedValue(sub),
  };
  const registration = { pushManager };
  const serviceWorker = {
    register: jest.fn().mockResolvedValue(registration),
    ready: Promise.resolve(registration),
  };
  return { nav: { serviceWorker }, pushManager, serviceWorker };
}
const bytes = (n: number, v: number) => new Uint8Array(n).fill(v).buffer;

describe('subscribe', () => {
  const goodSub = {
    endpoint: 'https://fcm.googleapis.com/new',
    getKey: () => bytes(16, 1),
  };
  const KEY = Buffer.from(new Uint8Array(65).fill(7)).toString('base64url');

  it('on a subscribe failure, unsubscribes the existing subscription and retries once', async () => {
    const old = { endpoint: 'old', unsubscribe: jest.fn().mockResolvedValue(true) };
    const { nav, pushManager } = fakeNav(old);
    pushManager.subscribe
      .mockRejectedValueOnce(new DOMException('key mismatch', 'InvalidStateError'))
      .mockResolvedValueOnce(goodSub);
    const out = await subscribe(KEY, nav as never);
    expect(old.unsubscribe).toHaveBeenCalledTimes(1);
    expect(pushManager.subscribe).toHaveBeenCalledTimes(2);
    expect(out.endpoint).toBe(goodSub.endpoint);
  });

  it('rethrows any other subscribe error unchanged, without unsubscribing or retrying', async () => {
    const old = { endpoint: 'old', unsubscribe: jest.fn().mockResolvedValue(true) };
    const { nav, pushManager } = fakeNav(old);
    const err = new DOMException('denied', 'NotAllowedError');
    pushManager.subscribe.mockRejectedValue(err);
    await expect(subscribe(KEY, nav as never)).rejects.toBe(err);
    expect(old.unsubscribe).not.toHaveBeenCalled();
    expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
  });

  it('rethrows the original subscribe error if the unsubscribe itself throws', async () => {
    const old = { endpoint: 'old', unsubscribe: jest.fn().mockRejectedValue(new Error('unsub')) };
    const { nav, pushManager } = fakeNav(old);
    const err = new DOMException('key mismatch', 'InvalidStateError');
    pushManager.subscribe.mockRejectedValue(err);
    await expect(subscribe(KEY, nav as never)).rejects.toBe(err);
    expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
  });

  it('gives up after one retry', async () => {
    const old = { endpoint: 'old', unsubscribe: jest.fn().mockResolvedValue(true) };
    const { nav, pushManager } = fakeNav(old);
    pushManager.subscribe.mockRejectedValue(new DOMException('still bad', 'InvalidStateError'));
    await expect(subscribe(KEY, nav as never)).rejects.toThrow('still bad');
    expect(pushManager.subscribe).toHaveBeenCalledTimes(2);
  });

  it('registers the worker lazily and returns base64url fields', async () => {
    const sub = {
      endpoint: 'https://fcm.googleapis.com/x',
      getKey: (n: string) => (n === 'p256dh' ? bytes(65, 251) : bytes(16, 255)),
    };
    const { nav, pushManager, serviceWorker } = fakeNav(sub);
    expect(serviceWorker.register).not.toHaveBeenCalled();
    // 65 bytes of 0xfb as base64url
    const key = Buffer.from(new Uint8Array(65).fill(7)).toString('base64url');
    const out = await subscribe(key, nav as never);
    expect(serviceWorker.register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    const arg = pushManager.subscribe.mock.calls[0][0];
    expect(arg.userVisibleOnly).toBe(true);
    expect(Array.from(arg.applicationServerKey as Uint8Array)).toEqual(Array(65).fill(7));
    expect(out.endpoint).toBe(sub.endpoint);
    expect(out.p256dh).toBe(Buffer.from(new Uint8Array(65).fill(251)).toString('base64url'));
    expect(out.auth).toBe(Buffer.from(new Uint8Array(16).fill(255)).toString('base64url'));
    expect(out.p256dh).not.toMatch(/[+/=]/);
  });
});

describe('currentEndpoint', () => {
  it('returns the endpoint or null', async () => {
    expect(await currentEndpoint(fakeNav({ endpoint: 'e' }).nav as never)).toBe('e');
    expect(await currentEndpoint(fakeNav(null).nav as never)).toBeNull();
  });
  it('is null when unsupported', async () => {
    expect(await currentEndpoint({} as never)).toBeNull();
  });
});

describe('unsubscribeCurrent', () => {
  it('unsubscribes the existing subscription', async () => {
    const sub = { endpoint: 'e', unsubscribe: jest.fn().mockResolvedValue(true) };
    await unsubscribeCurrent(fakeNav(sub).nav as never);
    expect(sub.unsubscribe).toHaveBeenCalledTimes(1);
  });
  it('is a no-op with no subscription or no service worker', async () => {
    await expect(unsubscribeCurrent(fakeNav(null).nav as never)).resolves.toBeUndefined();
    await expect(unsubscribeCurrent({} as never)).resolves.toBeUndefined();
  });
});

describe('gone endpoints list', () => {
  const store = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      data,
    } as unknown as Storage & { data: Map<string, string> };
  };
  it('remembers an endpoint across calls and forgets it on clear', () => {
    const st = store();
    expect(isGone('a', st)).toBe(false);
    markGone('a', st);
    expect(isGone('a', st)).toBe(true);
    expect(isGone('b', st)).toBe(false);
    clearGone('a', st);
    expect(isGone('a', st)).toBe(false);
  });
  it('stores a short JSON array under rallvo_push_gone, capped at 10, no duplicates', () => {
    const st = store();
    for (let i = 0; i < 12; i++) markGone(`e${i}`, st);
    markGone('e11', st);
    const list = JSON.parse(st.data.get('rallvo_push_gone') as string);
    expect(list).toHaveLength(10);
    expect(list[9]).toBe('e11');
    expect(isGone('e0', st)).toBe(false);
  });
  it('survives corrupt data and unavailable storage', () => {
    const st = store();
    st.setItem('rallvo_push_gone', '{nope');
    expect(isGone('a', st)).toBe(false);
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    } as unknown as Storage;
    expect(isGone('a', broken)).toBe(false);
    expect(() => markGone('a', broken)).not.toThrow();
  });
});

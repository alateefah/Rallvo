import fs from 'node:fs';
import path from 'node:path';

type Handler = (e: Record<string, unknown>) => void;

function load(origin = 'https://rallvo.test') {
  const handlers: Record<string, Handler> = {};
  const self = {
    addEventListener: (t: string, h: Handler) => (handlers[t] = h),
    registration: { showNotification: jest.fn().mockResolvedValue(undefined) },
    clients: {
      matchAll: jest.fn().mockResolvedValue([]),
      openWindow: jest.fn().mockResolvedValue(null),
    },
    location: { origin },
    fetch: jest.fn().mockResolvedValue(undefined),
  };
  const src = fs.readFileSync(path.join(__dirname, '../public/sw.js'), 'utf8');
  new Function('self', 'fetch', src)(self, self.fetch);
  return { handlers, self };
}
const push = (data: unknown) => {
  const waits: Promise<unknown>[] = [];
  return {
    data: { json: () => data },
    waitUntil: (p: Promise<unknown>) => waits.push(p),
    done: () => Promise.all(waits),
  };
};
const A1 = '0b7e6f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const A2 = '1c8f7a1f-2d3e-4f60-9bac-1d2e3f4a5b6c';
const RECEIPT = 'abcdefghijklmnopqrstuvwxyz0123456789_-ABCDE';
const click = (url: unknown) => {
  const close = jest.fn();
  const waits: Promise<unknown>[] = [];
  return {
    e: {
      notification: { close, data: { url } },
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    },
    close,
    done: () => Promise.all(waits),
  };
};

describe('sw.js', () => {
  it('has no fetch handler', () => {
    expect(load().handlers.fetch).toBeUndefined();
  });

  it('shows the test notification', async () => {
    const { handlers, self } = load();
    const e = push({ kind: 'test', url: '/g/abc' });
    handlers.push!(e);
    expect(self.registration.showNotification).toHaveBeenCalledWith('Rallvo', {
      body: 'Test notification. Open Rallvo to confirm it arrived.',
      tag: 'rallvo-test',
      data: { url: '/g/abc' },
    });
  });

  it('shows the question notification', () => {
    const { handlers, self } = load();
    handlers.push!(push({ kind: 'question', url: '/g/abc' }));
    expect(self.registration.showNotification).toHaveBeenCalledWith('Rallvo', {
      body: 'Someone in your group has a question. Open Rallvo to reply.',
      tag: 'rallvo-question',
      renotify: true,
      data: { url: '/g/abc' },
    });
  });

  it('shows the reminder notification', () => {
    const { handlers, self } = load();
    handlers.push!(push({ kind: 'reminder', url: '/outings/abc' }));
    expect(self.registration.showNotification).toHaveBeenCalledWith('Rallvo', {
      body: 'A question in your group is waiting for your reply.',
      tag: 'rallvo-reminder',
      renotify: true,
      data: { url: '/outings/abc' },
    });
  });

  it('shows the update notification without any update text', async () => {
    const { handlers, self } = load();
    handlers.push!(push({ kind: 'update', url: '/g/abc', text: 'Secret words' }));
    expect(self.registration.showNotification).toHaveBeenCalledWith('Rallvo', {
      body: 'Someone in your group posted an update. Open Rallvo to see it.',
      tag: 'rallvo-update',
      renotify: true,
      data: { url: '/g/abc' },
    });
    const c = click('/g/abc');
    handlers.notificationclick!(c.e);
    await c.done();
    expect(self.clients.openWindow).toHaveBeenCalledWith('/g/abc');
  });

  it('shows the closing warning and opens its url on tap', async () => {
    const { handlers, self } = load();
    handlers.push!(push({ kind: 'closing', url: '/outings/abc' }));
    expect(self.registration.showNotification).toHaveBeenCalledWith('Rallvo', {
      body: 'Your Rallvo outing closes in 15 minutes.',
      tag: 'rallvo-closing',
      data: { url: '/outings/abc' },
    });
    const c = click('/outings/abc');
    handlers.notificationclick!(c.e);
    await c.done();
    expect(self.clients.openWindow).toHaveBeenCalledWith('/outings/abc');
  });

  it('ignores unknown kinds and bad payloads', () => {
    const { handlers, self } = load();
    handlers.push!(push({ kind: 'other', url: '/g/x' }));
    handlers.push!({
      data: {
        json: () => {
          throw new Error('bad');
        },
      },
      waitUntil: jest.fn(),
    });
    handlers.push!({ data: null, waitUntil: jest.fn() });
    expect(self.registration.showNotification).not.toHaveBeenCalled();
  });

  it('opens a window on click when none is open', async () => {
    const { handlers, self } = load();
    const c = click('/g/abc');
    handlers.notificationclick!(c.e);
    await c.done();
    expect(c.close).toHaveBeenCalled();
    expect(self.clients.openWindow).toHaveBeenCalledWith('/g/abc');
  });

  it('focuses an existing client on the same path', async () => {
    const { handlers, self } = load();
    const focus = jest.fn().mockResolvedValue(undefined);
    self.clients.matchAll.mockResolvedValue([
      { url: 'https://rallvo.test/g/other', focus: jest.fn() },
      { url: 'https://rallvo.test/g/abc', focus },
    ]);
    const c = click('/g/abc');
    handlers.notificationclick!(c.e);
    await c.done();
    expect(focus).toHaveBeenCalled();
    expect(self.clients.openWindow).not.toHaveBeenCalled();
  });

  it.each([
    'https://evil.test/g/a',
    '//evil.test/g/a',
    '/other',
    '/g',
    '/outingsx',
    '/\\evil.test',
    42,
  ])('refuses %s', async (url) => {
    const { handlers, self } = load();
    const c = click(url);
    handlers.notificationclick!(c.e);
    await c.done();
    expect(c.close).toHaveBeenCalled();
    expect(self.clients.openWindow).not.toHaveBeenCalled();
  });

  it('allows /outings paths', async () => {
    const { handlers, self } = load();
    const c = click('/outings/1');
    handlers.notificationclick!(c.e);
    await c.done();
    expect(self.clients.openWindow).toHaveBeenCalledWith('/outings/1');
  });

  describe('urgent alerts', () => {
    it('shows the alert notification then posts the receipt', async () => {
      const { handlers, self } = load();
      const order: string[] = [];
      self.registration.showNotification.mockImplementation(async () => {
        order.push('show');
      });
      self.fetch.mockImplementation(async () => {
        order.push('fetch');
      });
      const e = push({ kind: 'alert', url: '/g/abc', alertId: A1, receipt: RECEIPT });
      handlers.push!(e);
      await e.done();
      expect(self.registration.showNotification).toHaveBeenCalledWith('Rallvo', {
        body: 'Urgent alert in your group. Open Rallvo now.',
        tag: `rallvo-alert-${A1}`,
        renotify: true,
        requireInteraction: true,
        vibrate: [300, 100, 300, 100, 300],
        data: { url: '/g/abc' },
      });
      expect(self.fetch).toHaveBeenCalledWith('/push-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: RECEIPT }),
        keepalive: true,
      });
      expect(order).toEqual(['show', 'fetch']);
    });

    it('does not post a receipt when show fails, and swallows a failed post', async () => {
      const a = load();
      a.self.registration.showNotification.mockRejectedValue(new Error('no'));
      const e = push({ kind: 'alert', url: '/g/abc', alertId: A1, receipt: RECEIPT });
      a.handlers.push!(e);
      await expect(e.done()).rejects.toThrow();
      expect(a.self.fetch).not.toHaveBeenCalled();
      const b = load();
      b.self.fetch.mockRejectedValue(new Error('offline'));
      const e2 = push({ kind: 'alert', url: '/g/abc', alertId: A1, receipt: RECEIPT });
      b.handlers.push!(e2);
      await expect(e2.done()).resolves.toBeDefined();
    });

    it('shows the alert but posts no receipt when the receipt is missing or malformed', async () => {
      for (const receipt of [undefined, 'short', 42]) {
        const { handlers, self } = load();
        const e = push({ kind: 'alert', url: '/g/abc', alertId: A1, receipt });
        handlers.push!(e);
        await e.done();
        expect(self.registration.showNotification).toHaveBeenCalledTimes(1);
        expect(self.fetch).not.toHaveBeenCalled();
      }
    });

    it.each([undefined, 'nope', `${A1}x`, 42, '<script>'])(
      'shows nothing and posts nothing for alertId %j',
      async (alertId) => {
        const { handlers, self } = load();
        const e = push({ kind: 'alert', url: '/g/abc', alertId, receipt: RECEIPT });
        handlers.push!(e);
        await e.done();
        const c = push({ kind: 'alert_closed', url: '/g/abc', alertId });
        handlers.push!(c);
        expect(self.registration.showNotification).not.toHaveBeenCalled();
        expect(self.fetch).not.toHaveBeenCalled();
      },
    );

    it('gives two alerts two tags', () => {
      const { handlers, self } = load();
      handlers.push!(push({ kind: 'alert', url: '/g/a', alertId: A1, receipt: RECEIPT }));
      handlers.push!(push({ kind: 'alert', url: '/g/a', alertId: A2, receipt: RECEIPT }));
      const tags = self.registration.showNotification.mock.calls.map(
        (c) => (c[1] as { tag: string }).tag,
      );
      expect(tags).toEqual([`rallvo-alert-${A1}`, `rallvo-alert-${A2}`]);
    });

    it('closes with its own alert tag, no receipt and no interaction requirement', () => {
      const { handlers, self } = load();
      handlers.push!(push({ kind: 'alert_closed', url: '/g/abc', alertId: A2 }));
      expect(self.registration.showNotification).toHaveBeenCalledWith('Rallvo', {
        body: 'An urgent alert in your group was closed. Open Rallvo for details.',
        tag: `rallvo-alert-${A2}`,
        data: { url: '/g/abc' },
      });
      expect(self.fetch).not.toHaveBeenCalled();
    });

    it('posts no receipt for other kinds', async () => {
      const { handlers, self } = load();
      for (const kind of ['test', 'question', 'reminder']) {
        const e = push({ kind, url: '/g/abc', receipt: RECEIPT });
        handlers.push!(e);
        await e.done();
      }
      expect(self.fetch).not.toHaveBeenCalled();
    });
  });
});

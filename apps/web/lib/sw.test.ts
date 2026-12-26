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
  };
  const src = fs.readFileSync(path.join(__dirname, '../public/sw.js'), 'utf8');
  new Function('self', src)(self);
  return { handlers, self };
}
const push = (data: unknown) => ({
  data: { json: () => data },
  waitUntil: jest.fn(),
});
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
});

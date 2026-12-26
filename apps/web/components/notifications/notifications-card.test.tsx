import '@testing-library/jest-dom';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { NotificationsSelf } from '@rallvo/shared';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn() }),
}));
jest.mock('@/lib/push-client', () => ({
  detectPushSupport: jest.fn(),
  permission: jest.fn(),
  subscribe: jest.fn(),
  currentEndpoint: jest.fn(),
  unsubscribeCurrent: jest.fn(),
  markGone: jest.fn(),
  isGone: jest.fn(),
  clearGone: jest.fn(),
}));

import * as push from '@/lib/push-client';
import { NotificationsCard } from './notifications-card';

const mocks = push as jest.Mocked<typeof push>;
const HERE = 'https://fcm.googleapis.com/here';
const fetchMock = jest.fn();
const onChanged = jest.fn();

const self = (over: Partial<NotificationsSelf> = {}): NotificationsSelf => ({
  status: 'not_confirmed',
  confirmedAt: null,
  endpoint: null,
  testSent: false,
  publicKey: 'BPUBLICKEY',
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 204, json: async () => ({}) });
  onChanged.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
  mocks.detectPushSupport.mockReturnValue('supported');
  mocks.permission.mockReturnValue('default');
  mocks.currentEndpoint.mockResolvedValue(null);
  mocks.unsubscribeCurrent.mockResolvedValue(undefined);
  mocks.isGone.mockReturnValue(false);
  mocks.subscribe.mockResolvedValue({ endpoint: HERE, p256dh: 'P', auth: 'A' });
  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: { requestPermission: jest.fn().mockResolvedValue('granted'), permission: 'default' },
  });
});

const show = (s: NotificationsSelf, who: 'guest' | 'organizer' = 'guest') =>
  render(<NotificationsCard who={who} outingId="out-1" self={s} onChanged={onChanged} />);
const lastCall = () => {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
  return {
    url: url as string,
    method: (init as RequestInit).method,
    body: (init as RequestInit).body,
  };
};

describe('NotificationsCard states', () => {
  it('is one section titled Notifications (h2 for a guest, h3 for the organizer)', async () => {
    mocks.currentEndpoint.mockResolvedValue(null);
    const { unmount } = show(self());
    expect(await screen.findByRole('heading', { level: 2, name: 'Notifications' })).toBeVisible();
    unmount();
    show(self(), 'organizer');
    expect(await screen.findByRole('heading', { level: 3, name: 'Notifications' })).toBeVisible();
  });

  it('iPhone outside the Home Screen', async () => {
    mocks.detectPushSupport.mockReturnValue('ios_needs_home_screen');
    show(self());
    expect(
      await screen.findByText(
        'On iPhone, Rallvo notifications only work when you open Rallvo from your Home Screen.',
      ),
    ).toBeVisible();
    const steps = within(screen.getByRole('list', { name: 'Add Rallvo to your Home Screen' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(steps).toEqual([
      'In Safari, tap the ⋯ or ≡ button beside the address bar. If you see the Share button, tap that instead.',
      'Tap Share, then Add to Home Screen, then Add.',
      'Open Rallvo from your Home Screen and turn on notifications there.',
    ]);
    expect(screen.queryByText(/Sign in here in Safari first/)).toBeNull();
    expect(screen.getByRole('button', { name: "I can't get Rallvo notifications" })).toBeVisible();
  });

  it('organizer iPhone copy adds the Safari line', async () => {
    mocks.detectPushSupport.mockReturnValue('ios_needs_home_screen');
    show(self(), 'organizer');
    const steps = within(
      await screen.findByRole('list', { name: 'Add Rallvo to your Home Screen' }),
    ).getAllByRole('listitem');
    expect(steps[0]).toHaveTextContent('Sign in here in Safari first.');
    expect(steps).toHaveLength(4);
  });

  it('browser that cannot do it', async () => {
    mocks.detectPushSupport.mockReturnValue('unsupported');
    show(self());
    expect(
      await screen.findByText(
        "This browser can't show Rallvo notifications. Try Chrome, Edge, Firefox or Safari on another device.",
      ),
    ).toBeVisible();
  });

  it('blocked', async () => {
    mocks.permission.mockReturnValue('denied');
    show(self());
    expect(
      await screen.findByText(
        'Notifications are blocked for Rallvo. Allow them in your browser or phone settings, then come back.',
      ),
    ).toBeVisible();
  });

  it('not set up: Turn on notifications asks, subscribes and saves, then refetches', async () => {
    show(self());
    expect(
      await screen.findByText('Turn on notifications, then send yourself a test.'),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Turn on notifications' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mocks.subscribe).toHaveBeenCalledWith('BPUBLICKEY');
    const call = lastCall();
    expect(call.url).toBe('http://api.test/v1/guest/outings/out-1/notifications/subscription');
    expect(call.method).toBe('PUT');
    expect(JSON.parse(call.body as string)).toEqual({
      endpoint: HERE,
      keys: { p256dh: 'P', auth: 'A' },
    });
  });

  it('a denied permission prompt shows the blocked state and saves nothing', async () => {
    (window.Notification.requestPermission as jest.Mock).mockResolvedValue('denied');
    show(self());
    await userEvent.click(await screen.findByRole('button', { name: 'Turn on notifications' }));
    expect(await screen.findByText(/Notifications are blocked for Rallvo/)).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.subscribe).not.toHaveBeenCalled();
  });

  it('does not save anything on load', async () => {
    mocks.currentEndpoint.mockResolvedValue(HERE);
    show(self({ endpoint: 'https://fcm.googleapis.com/other' }));
    await screen.findByText('Notifications are set up on another device.');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.subscribe).not.toHaveBeenCalled();
  });

  it('other device: Set up this device instead subscribes and saves', async () => {
    show(self({ endpoint: 'https://fcm.googleapis.com/other' }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Set up this device instead' }),
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(lastCall().method).toBe('PUT');
  });

  it('send test: calls the test route and moves to the question', async () => {
    mocks.currentEndpoint.mockResolvedValue(HERE);
    show(self({ endpoint: HERE }), 'organizer');
    await userEvent.click(await screen.findByRole('button', { name: 'Send a test notification' }));
    expect(await screen.findByText('Did the test notification arrive?')).toBeVisible();
    expect(lastCall().url).toBe('http://api.test/v1/outings/out-1/notifications/test');
    expect(lastCall().method).toBe('POST');
    expect(onChanged).toHaveBeenCalled();
  });

  it('shows the question on load when a test was already sent', async () => {
    mocks.currentEndpoint.mockResolvedValue(HERE);
    show(self({ endpoint: HERE, testSent: true }));
    expect(await screen.findByText('Did the test notification arrive?')).toBeVisible();
  });

  it('It arrived calls confirm', async () => {
    mocks.currentEndpoint.mockResolvedValue(HERE);
    show(self({ endpoint: HERE, testSent: true }));
    await userEvent.click(await screen.findByRole('button', { name: 'It arrived' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(lastCall().url).toBe('http://api.test/v1/guest/outings/out-1/notifications/confirm');
  });

  it("It didn't arrive shows the tips, Send another test and the unavailable button", async () => {
    mocks.currentEndpoint.mockResolvedValue(HERE);
    show(self({ endpoint: HERE, testSent: true }));
    await userEvent.click(await screen.findByRole('button', { name: "It didn't arrive" }));
    expect(screen.getByText(/Do Not Disturb or Focus/)).toBeVisible();
    expect(screen.getByText(/notification settings/)).toBeVisible();
    expect(screen.getByText(/keep Rallvo installed/i)).toBeVisible();
    expect(screen.getByRole('button', { name: "I can't get Rallvo notifications" })).toBeVisible();
    fetchMock.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Send another test' }));
    await waitFor(() => expect(lastCall().url).toMatch(/notifications\/test$/));
    expect(await screen.findByText('Did the test notification arrive?')).toBeVisible();
  });

  it("I can't get Rallvo notifications calls unavailable", async () => {
    mocks.permission.mockReturnValue('denied');
    show(self());
    await userEvent.click(
      await screen.findByRole('button', { name: "I can't get Rallvo notifications" }),
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(lastCall().url).toBe('http://api.test/v1/guest/outings/out-1/notifications/unavailable');
  });

  it('ready: confirmed time, caveat, Send another test', async () => {
    mocks.currentEndpoint.mockResolvedValue(HERE);
    show(
      self({
        status: 'ready',
        endpoint: HERE,
        testSent: true,
        confirmedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
      }),
    );
    expect(
      await screen.findByText(
        /Test notification confirmed 5 min ago\. Notifications can still be delayed or missed, so keep checking the group during the outing\./,
      ),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Send another test' })).toBeVisible();
  });

  describe('fold (coordination open)', () => {
    const showFolded = (s: NotificationsSelf, extra?: string) =>
      render(
        <NotificationsCard
          who="organizer"
          outingId="out-1"
          self={s}
          onChanged={onChanged}
          fold
          foldSummaryExtra={extra}
        />,
      );

    it('ready: folds to one row with the age and group counts; the delayed line stays visible', async () => {
      mocks.currentEndpoint.mockResolvedValue(HERE);
      showFolded(
        self({
          status: 'ready',
          endpoint: HERE,
          testSent: true,
          confirmedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
        }),
        '1 ready · 1 not confirmed',
      );
      const row = await screen.findByRole('button', { name: /^Notifications/ });
      expect(row).toHaveAttribute('aria-expanded', 'false');
      expect(row).toHaveTextContent(
        'Notifications on · test arrived 2 h ago · 1 ready · 1 not confirmed',
      );
      expect(
        screen.getByText(
          'Notifications can still be delayed or missed, so keep checking the group.',
        ),
      ).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Send another test' })).toBeNull();
      await userEvent.click(row);
      expect(row).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByRole('button', { name: 'Send another test' })).toBeVisible();
    });

    it.each(['not_confirmed', 'unavailable'] as const)(
      '%s is not folded: the full card shows',
      async (status) => {
        showFolded(self({ status }));
        expect(await screen.findByRole('heading', { name: 'Notifications' })).toBeVisible();
        expect(screen.queryByRole('button', { name: /^Notifications/ })).toBeNull();
      },
    );

    it('without fold, ready shows the full card as before', async () => {
      mocks.currentEndpoint.mockResolvedValue(HERE);
      show(self({ status: 'ready', endpoint: HERE, confirmedAt: new Date().toISOString() }));
      expect(await screen.findByRole('button', { name: 'Send another test' })).toBeVisible();
      expect(screen.queryByRole('button', { name: /^Notifications/ })).toBeNull();
    });
  });

  it('ready on another device', async () => {
    show(
      self({
        status: 'ready',
        endpoint: 'https://fcm.googleapis.com/other',
        confirmedAt: new Date().toISOString(),
      }),
    );
    expect(await screen.findByText('Confirmed on another device.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Set up this device instead' })).toBeVisible();
  });

  it('unavailable: Try again returns to set-up without calling the server', async () => {
    show(self({ status: 'unavailable' }));
    expect(await screen.findByText("You said you can't get Rallvo notifications.")).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Turn on notifications' })).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the 429 copy in an alert', async () => {
    mocks.currentEndpoint.mockResolvedValue(HERE);
    fetchMock.mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ code: 'too_many_tests' }),
    });
    show(self({ endpoint: HERE }));
    await userEvent.click(await screen.findByRole('button', { name: 'Send a test notification' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many tests. Wait a few minutes and try again.',
    );
  });

  it('a guest 401 is a plain failure, not signed out', async () => {
    mocks.currentEndpoint.mockResolvedValue(HERE);
    fetchMock.mockResolvedValue({ ok: false, status: 401, json: async () => ({}) });
    show(self({ endpoint: HERE }));
    await userEvent.click(await screen.findByRole('button', { name: 'Send a test notification' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Try again.');
  });

  it('a browser that fails to subscribe shows a set-up message and saves nothing', async () => {
    mocks.subscribe.mockRejectedValue(new Error('boom'));
    show(self());
    await userEvent.click(await screen.findByRole('button', { name: 'Turn on notifications' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "We couldn't turn on notifications on this device. Try again.",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('after It arrived, focus moves to the heading and Ready is announced in a status region', async () => {
    mocks.currentEndpoint.mockResolvedValue(HERE);
    const { rerender } = show(self({ endpoint: HERE, testSent: true }));
    await userEvent.click(await screen.findByRole('button', { name: 'It arrived' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    rerender(
      <NotificationsCard
        who="guest"
        outingId="out-1"
        self={self({
          status: 'ready',
          endpoint: HERE,
          testSent: true,
          confirmedAt: new Date().toISOString(),
        })}
        onChanged={onChanged}
      />,
    );
    const heading = screen.getByRole('heading', { name: 'Notifications' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByRole('status')).toHaveTextContent(/Test notification confirmed just now/);
  });

  it('after Turn on notifications, focus moves to the heading and the text is in a status region', async () => {
    show(self());
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Turn on notifications, then send yourself a test.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Turn on notifications' }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Notifications' })).toHaveFocus(),
    );
  });

  it('keeps errors in an alert outside the status region', async () => {
    mocks.currentEndpoint.mockResolvedValue(HERE);
    fetchMock.mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ code: 'too_many_tests' }),
    });
    show(self({ endpoint: HERE, testSent: true }));
    await userEvent.click(await screen.findByRole('button', { name: 'It arrived' }));
    const alert = await screen.findByRole('alert');
    expect(screen.getByRole('status')).not.toContainElement(alert);
  });

  it('the live region holds the state copy only, not the buttons', async () => {
    show(self());
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Turn on notifications, then send yourself a test.');
    expect(status).not.toContainElement(
      screen.getByRole('button', { name: 'Turn on notifications' }),
    );
  });

  it("It didn't arrive after Send another test from Ready shows the tips", async () => {
    mocks.currentEndpoint.mockResolvedValue(HERE);
    const ready = self({
      status: 'ready',
      endpoint: HERE,
      testSent: true,
      confirmedAt: new Date().toISOString(),
    });
    show(ready);
    await userEvent.click(await screen.findByRole('button', { name: 'Send another test' }));
    await userEvent.click(await screen.findByRole('button', { name: "It didn't arrive" }));
    expect(await screen.findByText(/Check Do Not Disturb or Focus/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Send another test' })).toBeVisible();
    expect(screen.getByRole('button', { name: "I can't get Rallvo notifications" })).toBeVisible();
  });

  it('subscription_gone remembers the dead endpoint', async () => {
    mocks.currentEndpoint.mockResolvedValue(HERE);
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({ code: 'subscription_gone' }),
    });
    show(self({ endpoint: HERE }));
    await userEvent.click(await screen.findByRole('button', { name: 'Send a test notification' }));
    await screen.findByRole('alert');
    expect(mocks.markGone).toHaveBeenCalledWith(HERE);
  });

  it('a remembered dead endpoint is dropped before subscribing fresh, then forgotten (survives reload)', async () => {
    mocks.currentEndpoint.mockResolvedValue(HERE);
    mocks.isGone.mockImplementation((e: string) => e === HERE);
    show(self());
    await userEvent.click(await screen.findByRole('button', { name: 'Turn on notifications' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mocks.unsubscribeCurrent).toHaveBeenCalledTimes(1);
    expect(mocks.unsubscribeCurrent.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.subscribe.mock.invocationCallOrder[0]!,
    );
    expect(mocks.clearGone).toHaveBeenCalledWith(HERE);
  });

  it('a normal set-up does not drop a healthy subscription shared with other outings', async () => {
    mocks.currentEndpoint.mockResolvedValue(HERE);
    show(self());
    await userEvent.click(await screen.findByRole('button', { name: 'Turn on notifications' }));
    await waitFor(() => expect(mocks.subscribe).toHaveBeenCalled());
    expect(mocks.unsubscribeCurrent).not.toHaveBeenCalled();
  });

  it('leaves Blocked when the page regains focus after notifications are allowed', async () => {
    mocks.permission.mockReturnValue('denied');
    show(self());
    expect(await screen.findByText(/Notifications are blocked for Rallvo/)).toBeVisible();
    mocks.permission.mockReturnValue('default');
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(await screen.findByRole('button', { name: 'Turn on notifications' })).toBeVisible();
  });

  it('leaves Blocked when the page becomes visible again', async () => {
    mocks.permission.mockReturnValue('denied');
    show(self());
    await screen.findByText(/Notifications are blocked for Rallvo/);
    mocks.permission.mockReturnValue('granted');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(screen.queryByText(/Notifications are blocked/)).toBeNull());
  });

  it('stops listening when unmounted', async () => {
    const add = jest.spyOn(window, 'addEventListener');
    const remove = jest.spyOn(window, 'removeEventListener');
    const { unmount } = show(self());
    await screen.findByRole('status');
    const added = add.mock.calls.filter(([t]) => t === 'focus').length;
    unmount();
    expect(added).toBeGreaterThan(0);
    expect(remove.mock.calls.filter(([t]) => t === 'focus').length).toBe(added);
    add.mockRestore();
    remove.mockRestore();
  });
});

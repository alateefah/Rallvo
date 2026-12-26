import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { GuestOutingResponse } from '@rallvo/shared';
import { makeCoordination } from '@/testing/coordination';
import { makeGroup, makeNotificationsSelf } from '@/testing/group';

import { GuestStatus } from './guest-status';

const OUTING = '0b9f1c2e-3d4a-4b5c-8d6e-7f8091a2b3c4';
const fetchMock = jest.fn();
const ok = (body: unknown, status = 200) => ({ ok: true, status, json: async () => body });
const fail = (status: number, body: object = {}) => ({ ok: false, status, json: async () => body });

function make(over: Partial<GuestOutingResponse> = {}, status = 'approved'): GuestOutingResponse {
  return {
    me: { memberId: 'm1', displayName: 'Dana', status, role: 'guest' } as GuestOutingResponse['me'],
    organizerName: 'Amara',
    closedReason: null,
    outing: {
      name: 'Pool day',
      startsAt: '2099-01-09T15:00:00.000Z',
      endsAt: '2099-01-09T21:00:00.000Z',
      timeZone: 'America/Toronto',
    },
    adults: [
      { id: 'm1', displayName: 'Dana', role: 'guest', approvedAt: '2026-12-25T10:00:00Z' },
      { id: 'm2', displayName: 'Bo', role: 'co_organizer', approvedAt: '2026-12-25T10:00:00Z' },
    ],
    children: [{ id: 'c1', name: 'Kit', ageRange: 'age_3_5', guardian: null }],
    notifications: null,
    manage: null,
    ...over,
  };
}

beforeEach(() => {
  fetchMock.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
});

const openGroup = async () =>
  userEvent.click(await screen.findByRole('button', { name: /^Group/ }));

describe('GuestStatus', () => {
  it('reads with plain fetch and credentials', async () => {
    fetchMock.mockResolvedValue(ok(make()));
    render(<GuestStatus outingId={OUTING} />);
    await screen.findByText('Pool day');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`http://api.test/v1/guest/outings/${OUTING}`);
    expect(init.credentials).toBe('include');
  });

  it('pending: waiting copy, no outing name, polls every 5 seconds', async () => {
    jest.useFakeTimers();
    try {
      fetchMock.mockResolvedValue(
        ok(make({ outing: null, adults: null, children: null }, 'pending')),
      );
      render(<GuestStatus outingId={OUTING} />);
      expect(
        await screen.findByRole('heading', { name: 'Waiting for Amara to approve you' }),
      ).toBeInTheDocument();
      expect(screen.getByText('You asked as Dana.')).toBeInTheDocument();
      expect(screen.queryByText('Pool day')).not.toBeInTheDocument();
      const before = fetchMock.mock.calls.length;
      await act(async () => {
        jest.advanceTimersByTime(5000);
      });
      expect(fetchMock.mock.calls.length).toBe(before + 1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('approved: polls every 10 seconds, not 5', async () => {
    jest.useFakeTimers();
    try {
      fetchMock.mockResolvedValue(ok(make()));
      render(<GuestStatus outingId={OUTING} />);
      await screen.findByText('Pool day');
      // The coordination dashboard polls on its own 5 s clock; count the guest page's reads.
      const guestReads = () =>
        fetchMock.mock.calls.filter(([url]) => String(url).endsWith(`/guest/outings/${OUTING}`))
          .length;
      const before = guestReads();
      await act(async () => {
        jest.advanceTimersByTime(5000);
      });
      expect(guestReads()).toBe(before);
      await act(async () => {
        jest.advanceTimersByTime(5000);
      });
      expect(guestReads()).toBe(before + 1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('pending: Cancel request asks first, then leaves and shows the not-in-group message', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? ok(undefined, 204)
        : ok(make({ outing: null, adults: null, children: null }, 'pending')),
    );
    const user = userEvent.setup();
    render(<GuestStatus outingId={OUTING} />);
    await user.click(await screen.findByRole('button', { name: 'Cancel request' }));
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Cancel request' }));
    expect(
      await screen.findByText(
        "You're not in this group on this device. Open the invite link to ask to join.",
      ),
    ).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([, i]) => i?.method === 'POST');
    expect(post?.[0]).toBe(`http://api.test/v1/guest/outings/${OUTING}/leave`);
  });

  it('approved: outing, adults with tags and You, children read-only, no coordination-opens line', async () => {
    fetchMock.mockResolvedValue(ok(make()));
    render(<GuestStatus outingId={OUTING} />);
    expect(await screen.findByText('Pool day')).toBeInTheDocument();
    expect(screen.getByText(/9 Jan/)).toBeInTheDocument();
    await openGroup();
    expect(screen.getByRole('heading', { name: 'Adults' })).toBeInTheDocument();
    expect(screen.getByText('You')).toBeInTheDocument();
    expect(screen.getByText('Co-organizer')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Children' })).toBeInTheDocument();
    expect(screen.getByText('Kit')).toBeInTheDocument();
    expect(screen.queryByText(/Coordination opens at the start time/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add a child|Edit|Remove/ })).toBeNull();
  });

  it('approved: shows Right now just after the outing title, above the rest', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      ok(String(url).endsWith('/coordination') ? makeCoordination() : make()),
    );
    render(<GuestStatus outingId={OUTING} />);
    const heading = await screen.findByRole('heading', { name: 'Right now' });
    const title = screen.getByRole('heading', { name: 'Pool day' });
    const group = screen.getByRole('button', { name: /^Group/ });
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    // The h1 comes first, then Right now, then the rest of the group.
    expect(screen.getAllByRole('heading')[0]).toBe(title);
    expect(follows(title, heading)).toBe(true);
    expect(follows(heading, group)).toBe(true);
  });

  it('approved: the Group fold is closed with a summary when set up, open when no children', async () => {
    fetchMock.mockResolvedValue(ok(make()));
    const { unmount } = render(<GuestStatus outingId={OUTING} />);
    const fold = await screen.findByRole('button', { name: /^Group/ });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    expect(fold).toHaveTextContent('3 adults · 1 child');
    expect(screen.queryByRole('heading', { name: 'Adults' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Leave group' })).toBeNull();
    unmount();
    fetchMock.mockResolvedValue(ok(make({ children: [] })));
    render(<GuestStatus outingId={OUTING} />);
    const open = await screen.findByRole('button', { name: /^Group/ });
    expect(open).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('No children added yet.')).toBeInTheDocument();
  });

  it('approved: no Right now when coordination is closed', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      ok(
        String(url).endsWith('/coordination')
          ? makeCoordination({ open: false, closedReason: 'ended' })
          : make(),
      ),
    );
    render(<GuestStatus outingId={OUTING} />);
    await screen.findByText('Pool day');
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('/coordination'))).toBe(true),
    );
    expect(screen.queryByRole('heading', { name: 'Right now' })).toBeNull();
  });

  it('pending: no Right now', async () => {
    fetchMock.mockResolvedValue(
      ok(make({ outing: null, adults: null, children: null }, 'pending')),
    );
    render(<GuestStatus outingId={OUTING} />);
    await screen.findByRole('heading', { name: /Waiting for Amara/ });
    expect(screen.queryByRole('heading', { name: 'Right now' })).toBeNull();
  });

  it('approved: Leave group confirms, then shows the not-in-group message', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      init?.method === 'POST' ? ok(undefined, 204) : ok(make()),
    );
    const user = userEvent.setup();
    render(<GuestStatus outingId={OUTING} />);
    await openGroup();
    await user.click(await screen.findByRole('button', { name: 'Leave group' }));
    await user.click(screen.getByRole('button', { name: 'Leave' }));
    expect(await screen.findByText(/not in this group on this device/)).toBeInTheDocument();
  });

  it('co-organizer: management sections, no children editing', async () => {
    const manage = makeGroup({
      canEditChildren: false,
      canSetCoOrganizer: false,
      invitation: { token: 'abc', expiresAt: '2099-01-01T00:00:00Z' },
      requests: [
        {
          id: 'r1',
          displayName: 'Zed',
          requestedAt: new Date().toISOString(),
          sameNameAsOther: false,
        },
      ],
      adults: [
        {
          id: 'm1',
          displayName: 'Dana',
          role: 'co_organizer',
          approvedAt: '2026-12-25T10:00:00Z',
          notifyStatus: 'not_confirmed',
        },
        {
          id: 'm2',
          displayName: 'Bo',
          role: 'guest',
          approvedAt: '2026-12-25T10:00:00Z',
          notifyStatus: 'not_confirmed',
        },
      ],
    });
    fetchMock.mockResolvedValue(
      ok(
        make({
          me: { memberId: 'm1', displayName: 'Dana', status: 'approved', role: 'co_organizer' },
          manage,
        }),
      ),
    );
    render(<GuestStatus outingId={OUTING} />);
    // Join requests stay outside the Group fold.
    expect(await screen.findByRole('button', { name: 'Approve Zed' })).toBeInTheDocument();
    expect(screen.queryByText('Invite adults')).toBeNull();
    await openGroup();
    expect(await screen.findByText('Invite adults')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Waiting for approval' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Bo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Dana' })).toBeNull();
    expect(screen.getByText('You')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /co-organizer/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add a child' })).toBeNull();
    expect(screen.getByText('Kit')).toBeInTheDocument();
  });

  it('co-organizer: a 401 on a write shows the generic error, not the signed-out copy', async () => {
    const manage = makeGroup({
      canEditChildren: false,
      canSetCoOrganizer: false,
      invitation: null,
    });
    fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
      Promise.resolve(
        init?.method === 'POST'
          ? fail(401, { message: 'Unauthorized' })
          : ok(
              make({
                me: {
                  memberId: 'm1',
                  displayName: 'Dana',
                  status: 'approved',
                  role: 'co_organizer',
                },
                manage,
              }),
            ),
      ),
    );
    const user = userEvent.setup();
    render(<GuestStatus outingId={OUTING} />);
    await openGroup();
    await user.click(await screen.findByRole('button', { name: 'Create invite link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Try again.');
  });

  it.each([
    [
      'declined',
      "Your request wasn't approved. If you think this is a mistake, contact the organizer.",
    ],
    ['removed', "You're no longer in this group."],
    ['left', "You're not in this group on this device. Open the invite link to ask to join."],
  ])('%s shows its copy', async (status, copy) => {
    fetchMock.mockResolvedValue(ok(make({ outing: null, adults: null, children: null }, status)));
    render(<GuestStatus outingId={OUTING} />);
    expect(await screen.findByText(copy)).toBeInTheDocument();
  });

  it('ended shows the ended message', async () => {
    fetchMock.mockResolvedValue(ok(make({ closedReason: 'ended' })));
    render(<GuestStatus outingId={OUTING} />);
    expect(
      await screen.findByText('This outing has ended. The group is closed.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leave group' })).toBeNull();
    expect(screen.getByText('This outing has ended. The group is closed.').textContent).not.toMatch(
      BANNED_COPY,
    );
  });

  it('pending + ended shows the ended message and stops polling', async () => {
    jest.useFakeTimers();
    try {
      fetchMock.mockResolvedValue(
        ok(make({ outing: null, adults: null, children: null, closedReason: 'ended' }, 'pending')),
      );
      render(<GuestStatus outingId={OUTING} />);
      expect(
        await screen.findByText('This outing has ended. The group is closed.'),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Waiting for/)).toBeNull();
      const before = fetchMock.mock.calls.length;
      await act(async () => {
        jest.advanceTimersByTime(30000);
      });
      expect(fetchMock.mock.calls.length).toBe(before);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(['pass_inactive', 'unpaid'] as const)(
    'approved + %s shows not available',
    async (reason) => {
      fetchMock.mockResolvedValue(ok(make({ outing: null, closedReason: reason })));
      render(<GuestStatus outingId={OUTING} />);
      expect(await screen.findByText("This group isn't available right now.")).toBeInTheDocument();
    },
  );

  it('gives message screens an h1', async () => {
    fetchMock.mockResolvedValue(
      ok(make({ outing: null, adults: null, children: null }, 'removed')),
    );
    render(<GuestStatus outingId={OUTING} />);
    expect(
      await screen.findByRole('heading', { level: 1, name: "You're no longer in this group." }),
    ).toBeInTheDocument();
  });

  it('404 not_a_member shows the not-in-group message', async () => {
    fetchMock.mockResolvedValue(fail(404, { code: 'not_a_member' }));
    render(<GuestStatus outingId={OUTING} />);
    expect(await screen.findByText(/not in this group on this device/)).toBeInTheDocument();
  });

  it('shows a load error on a network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    render(<GuestStatus outingId={OUTING} />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/couldn't load/i));
  });

  it('rejects an outing id that is not a UUID without calling the API', async () => {
    render(<GuestStatus outingId="../../x" />);
    expect(await screen.findByText(/not in this group on this device/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('approved guest: Notifications card below the outing card, and no status badges on adults', async () => {
    fetchMock.mockResolvedValue(ok(make({ notifications: makeNotificationsSelf() })));
    render(<GuestStatus outingId={OUTING} />);
    const card = await screen.findByRole('heading', { level: 2, name: 'Notifications' });
    const outing = screen.getByRole('heading', { level: 1, name: 'Pool day' });
    expect(outing.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('Ready')).toBeNull();
    expect(screen.queryByText('Not confirmed')).toBeNull();
    expect(screen.queryByText('Unavailable')).toBeNull();
    expect(screen.queryByText(/Notifications: \d+ ready/)).toBeNull();
  });

  it('approved guest with no notifications record shows no card', async () => {
    fetchMock.mockResolvedValue(ok(make()));
    render(<GuestStatus outingId={OUTING} />);
    await screen.findByText('Pool day');
    expect(screen.queryByRole('heading', { name: 'Notifications' })).toBeNull();
  });
});

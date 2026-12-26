import '@testing-library/jest-dom';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makeGroup, makeNotificationsSelf } from '@/testing/group';

const replace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: jest.fn() }) }));

import { GroupSection } from './group-section';

const fetchMock = jest.fn();
beforeEach(() => {
  replace.mockClear();
  fetchMock.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => {
  jest.useRealTimers();
  window.location.hash = '';
});

const respond = (body: unknown) =>
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => body });

describe('GroupSection', () => {
  it('is a labelled section with an h2 "Group" that loads the group', async () => {
    respond(makeGroup());
    const { container } = render(<GroupSection outingId="out-1" />);
    expect(await screen.findByRole('button', { name: 'Create invite link' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Group' })).toBeInTheDocument();
    const section = container.querySelector('section#group');
    expect(section).toHaveAttribute('aria-labelledby', 'group-title');
    expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/v1/outings/out-1/group');
    expect(screen.getByRole('heading', { name: 'Adults' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Children' })).toBeInTheDocument();
  });

  it('shows only the pay line when unpaid', async () => {
    respond(
      makeGroup({ open: false, canManage: false, canEditChildren: false, closedReason: 'unpaid' }),
    );
    render(<GroupSection outingId="out-1" />);
    expect(await screen.findByText('Pay to invite adults and add children.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Adults' })).not.toBeInTheDocument();
  });

  it('shows the ended line with read-only lists', async () => {
    respond(
      makeGroup({
        open: false,
        canManage: false,
        canEditChildren: false,
        canSetCoOrganizer: false,
        closedReason: 'ended',
        children: [{ id: 'c1', name: 'Ola', ageRange: null, guardian: { kind: 'organizer' } }],
      }),
    );
    render(<GroupSection outingId="out-1" />);
    expect(await screen.findByText('This outing has ended.')).toBeInTheDocument();
    expect(screen.getByText('Ola')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it("says the group isn't available when the pass is inactive", async () => {
    respond(
      makeGroup({
        open: false,
        canManage: false,
        canEditChildren: false,
        closedReason: 'pass_inactive',
      }),
    );
    render(<GroupSection outingId="out-1" />);
    expect(
      await screen.findByText("Group setup is paused while we check this outing's payment."),
    ).toBeInTheDocument();
  });

  it('shows a plain error when the group cannot be loaded', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    render(<GroupSection outingId="out-1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "We couldn't load the group. Refresh the page to try again.",
    );
  });

  it('refreshes every 10 seconds while the tab is visible', async () => {
    jest.useFakeTimers();
    respond(makeGroup());
    render(<GroupSection outingId="out-1" />);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps a write's fresh group when an older poll answers afterwards", async () => {
    jest.useFakeTimers();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const sam = {
      id: 'm1',
      displayName: 'Sam',
      requestedAt: new Date().toISOString(),
      sameNameAsOther: false,
    };
    const stale = makeGroup({ requests: [sam] });
    const fresh = makeGroup({
      adults: [
        {
          id: 'm1',
          displayName: 'Sam',
          role: 'guest',
          approvedAt: new Date().toISOString(),
          notifyStatus: 'not_confirmed',
        },
      ],
    });
    let releasePoll: (v: unknown) => void = () => undefined;
    let gets = 0;
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return Promise.resolve({ ok: true, status: 200, json: async () => fresh });
      }
      gets += 1;
      if (gets === 2) {
        // The poll: held open until after the write.
        return new Promise((resolve) => {
          releasePoll = () => resolve({ ok: true, status: 200, json: async () => stale });
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => stale });
    });
    render(<GroupSection outingId="out-1" />);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10_000);
    });
    expect(gets).toBe(2);
    await user.click(screen.getByRole('button', { name: 'Approve Sam' }));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(screen.queryByRole('heading', { name: 'Waiting for approval' })).not.toBeInTheDocument();
    await act(async () => {
      releasePoll(null);
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(screen.queryByRole('heading', { name: 'Waiting for approval' })).not.toBeInTheDocument();
    expect(screen.getByText('Sam')).toBeInTheDocument();
  });

  it.each(['unpaid', 'ended'] as const)(
    'stops polling once the group is closed as %s',
    async (reason) => {
      jest.useFakeTimers();
      respond(
        makeGroup({ open: false, canManage: false, canEditChildren: false, closedReason: reason }),
      );
      render(<GroupSection outingId="out-1" />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(30_000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it('scrolls to the section and focuses its heading after the first load when the URL is #group', async () => {
    window.location.hash = '#group';
    const scrollIntoView = jest.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    respond(makeGroup());
    render(<GroupSection outingId="out-1" />);
    const heading = screen.getByRole('heading', { level: 2, name: 'Group' });
    await screen.findByRole('button', { name: 'Create invite link' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('does not steal focus or scroll when the URL has no #group', async () => {
    const scrollIntoView = jest.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    respond(makeGroup());
    render(<GroupSection outingId="out-1" />);
    await screen.findByRole('button', { name: 'Create invite link' });
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 2, name: 'Group' })).not.toHaveFocus();
  });

  it('shows the Notifications card above Adults when the organizer has a self record', async () => {
    respond(makeGroup({ self: makeNotificationsSelf() }));
    render(<GroupSection outingId="out-1" />);
    const card = await screen.findByRole('heading', { level: 3, name: 'Notifications' });
    const adults = screen.getByRole('heading', { name: 'Adults' });
    expect(card.compareDocumentPosition(adults) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('has no Notifications card without a self record or once the group is closed', async () => {
    respond(makeGroup({ self: null }));
    const { unmount } = render(<GroupSection outingId="out-1" />);
    await screen.findByRole('heading', { name: 'Adults' });
    expect(screen.queryByRole('heading', { name: 'Notifications' })).toBeNull();
    unmount();
    respond(makeGroup({ self: makeNotificationsSelf(), closedReason: 'ended' }));
    render(<GroupSection outingId="out-1" />);
    await screen.findByRole('heading', { name: 'Adults' });
    expect(screen.queryByRole('heading', { name: 'Notifications' })).toBeNull();
  });
});

describe('GroupSection folded (coordination open)', () => {
  const kid = { id: 'c1', name: 'Ola', ageRange: null, guardian: { kind: 'organizer' as const } };
  const adult = {
    id: 'm1',
    displayName: 'Bo',
    role: 'guest' as const,
    approvedAt: '2026-12-25T10:00:00Z',
    notifyStatus: 'ready' as const,
  };

  it('renders the slot between join requests and the folds', async () => {
    respond(
      makeGroup({
        requests: [
          {
            id: 'r1',
            displayName: 'Zed',
            requestedAt: new Date().toISOString(),
            sameNameAsOther: false,
          },
        ],
        adults: [adult],
        children: [kid],
      }),
    );
    render(
      <GroupSection outingId="out-1" folded>
        <p>Dashboard slot</p>
      </GroupSection>,
    );
    const approve = await screen.findByRole('button', { name: 'Approve Zed' });
    const slot = screen.getByText('Dashboard slot');
    const fold = screen.getByRole('button', { name: /^Group/ });
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(approve, slot)).toBe(true);
    expect(follows(slot, fold)).toBe(true);
  });

  it('is closed with a summary once set up, and opens with one tap', async () => {
    respond(makeGroup({ adults: [adult], children: [kid] }));
    render(<GroupSection outingId="out-1" folded />);
    const fold = await screen.findByRole('button', { name: /^Group/ });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    expect(fold).toHaveTextContent('2 adults · 1 child · invite link');
    expect(screen.queryByRole('heading', { name: 'Adults' })).toBeNull();
    await userEvent.click(fold);
    expect(screen.getByRole('heading', { name: 'Adults' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create invite link' })).toBeInTheDocument();
  });

  it.each([
    ['no children', { adults: [adult], children: [] }],
    ['no other adults', { adults: [], children: [kid] }],
  ])('is open by default with %s (set-up not finished)', async (_name, over) => {
    respond(makeGroup(over));
    render(<GroupSection outingId="out-1" folded />);
    expect(await screen.findByRole('button', { name: /^Group/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Create invite link' })).toBeInTheDocument();
  });
});

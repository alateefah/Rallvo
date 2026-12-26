import { BANNED_COPY } from '@/lib/demo/copy-rules';
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makeOuting } from '@/testing/outing';
import { makeCoordination } from '@/testing/coordination';
import { makeGroup } from '@/testing/group';

const replace = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: jest.fn() }),
  useParams: () => ({ id: 'out-1' }),
}));

import OutingPage from './page';

const fetchMock = jest.fn();
beforeEach(() => {
  replace.mockClear();
  fetchMock.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
});

const ok = (
  body: unknown,
  group = makeGroup({ closedReason: 'unpaid', open: false, canManage: false }),
) =>
  fetchMock.mockImplementation(async (url: string) => ({
    ok: true,
    status: 200,
    json: async () => (url.endsWith('/group') ? group : body),
  }));

const okWithCoordination = (body: unknown, coordination = makeCoordination()) =>
  fetchMock.mockImplementation(async (url: string) => ({
    ok: true,
    status: 200,
    json: async () =>
      url.endsWith('/group') ? makeGroup() : url.endsWith('/coordination') ? coordination : body,
  }));

describe('outing page', () => {
  it('shows Right now above the Group section when the outing is paid', async () => {
    okWithCoordination(makeOuting({ status: 'active', isPaid: true, hasEntitlement: true }));
    render(<OutingPage />);
    const heading = await screen.findByRole('heading', { name: 'Right now' });
    const group = await screen.findByRole('region', { name: 'Group' });
    expect(heading.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows Right now read-only when the outing has ended', async () => {
    okWithCoordination(
      makeOuting({ status: 'completed', isPaid: true, hasEntitlement: true }),
      makeCoordination({
        open: false,
        closedReason: 'ended',
        children: [
          {
            id: 'c1',
            name: 'Mia',
            ageRange: null,
            state: 'none',
            withNow: [],
            latest: null,
            others: [],
            othersMore: 0,
            recent: [],
            openQuestionId: null,
            openAlertId: null,
            viewerCanEndClaim: false,
          },
        ],
      }),
    );
    render(<OutingPage />);
    await screen.findByRole('heading', { name: 'Right now' });
    expect(screen.queryByRole('button', { name: 'With me now' })).toBeNull();
  });

  it('does not show Right now for an unpaid outing and never asks for it', async () => {
    okWithCoordination(makeOuting());
    render(<OutingPage />);
    await screen.findByRole('heading', { name: 'Palm Cove weekend' });
    expect(screen.queryByRole('heading', { name: 'Right now' })).toBeNull();
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('/coordination'))).toBe(false);
  });

  it('mounts the Group section below the pay card and above payment history', async () => {
    ok(
      makeOuting({
        payments: [
          { id: 'p1', status: 'paid', createdAt: '2026-12-22T19:14:00.000Z', reviewReason: null },
        ],
      }),
    );
    render(<OutingPage />);
    const group = await screen.findByRole('region', { name: 'Group' });
    expect(group).toHaveAttribute('id', 'group');
    const pay = screen.getByRole('button', { name: /^Pay C\$14.99/ });
    const history = screen.getByRole('heading', { name: 'Payment history' });
    expect(pay.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(group.compareDocumentPosition(history) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(await screen.findByText('Pay to invite adults and add children.')).toBeInTheDocument();
  });

  it('shows the schedule, the Pay card and an Edit link for a draft', async () => {
    ok(makeOuting());
    render(<OutingPage />);
    expect(await screen.findByRole('heading', { name: 'Palm Cove weekend' })).toBeInTheDocument();
    expect(screen.getByText(/Sat 9 Jan 2027, 10:00 AM/)).toBeInTheDocument();
    expect(screen.getByText(/Toronto time · 32 hours/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/outings/out-1/edit',
    );
    expect(screen.getByRole('button', { name: /^Pay C\$14.99/ })).toBeInTheDocument();
    expect(document.querySelectorAll('.shadow-lift')).toHaveLength(1);
    expect(document.querySelector('.font-bold')).toBeNull();
    const h1 = screen.getByRole('heading', { level: 1 });
    const badge = screen.getByText('Not paid');
    expect(h1.compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('F1: a held payment shows under review, not paid, and no Edit link', async () => {
    ok(
      makeOuting({
        status: 'payment_pending',
        isPaid: true,
        hasEntitlement: true,
        underReview: true,
      }),
    );
    render(<OutingPage />);
    expect(
      await screen.findByText("We're checking a payment for this outing."),
    ).toBeInTheDocument();
    expect(screen.getByText('Payment under review')).toBeInTheDocument();
    expect(screen.queryByText(/^Paid/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
  });

  it('offers Delete draft below the Pay card only for an unpaid draft', async () => {
    ok(makeOuting());
    const first = render(<OutingPage />);
    expect(await screen.findByRole('button', { name: 'Delete draft' })).toBeInTheDocument();
    first.unmount();
    ok(makeOuting({ status: 'scheduled', isPaid: true, hasEntitlement: true }));
    render(<OutingPage />);
    await screen.findByRole('button', { name: /Outing details/ });
    expect(screen.queryByRole('button', { name: 'Delete draft' })).not.toBeInTheDocument();
  });

  describe('calmer layout while coordination is open', () => {
    const paid = (over = {}) =>
      okWithCoordination(
        makeOuting({
          status: 'active',
          isPaid: true,
          hasEntitlement: true,
          payments: [
            { id: 'p1', status: 'paid', createdAt: '2026-12-22T19:14:00.000Z', reviewReason: null },
          ],
          ...over,
        }),
      );

    it('shows a compact times line, and keeps times, pay panel and payment history in a fold', async () => {
      paid();
      render(<OutingPage />);
      const fold = await screen.findByRole('button', { name: /Outing details/ });
      expect(fold).toHaveAttribute('aria-expanded', 'false');
      expect(fold).toHaveTextContent('Times, payment');
      expect(screen.getByText(/Toronto time$/)).toBeInTheDocument();
      expect(screen.queryByText('Starts')).not.toBeInTheDocument();
      expect(screen.queryByText(/Group Pass active/)).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Payment history' })).not.toBeInTheDocument();
      await userEvent.click(fold);
      expect(fold).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByText('Starts')).toBeInTheDocument();
      expect(screen.getByText(/Group Pass active/)).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Payment history' })).toBeInTheDocument();
    });

    it('orders: title, Right now, Notifications/Group folds, Outing details', async () => {
      paid();
      render(<OutingPage />);
      const right = await screen.findByRole('heading', { name: 'Right now' });
      const group = await screen.findByRole('region', { name: 'Group' });
      const details = screen.getByRole('button', { name: /Outing details/ });
      const follows = (a: Element, b: Element) =>
        !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      expect(follows(screen.getByRole('heading', { level: 1 }), right)).toBe(true);
      expect(follows(right, group)).toBe(true);
      expect(follows(group, details)).toBe(true);
    });

    it('an ended (completed) outing keeps the old layout', async () => {
      okWithCoordination(makeOuting({ status: 'completed', isPaid: true, hasEntitlement: true }));
      render(<OutingPage />);
      expect(await screen.findByText(/Group Pass active/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Outing details/ })).not.toBeInTheDocument();
    });
  });

  it('F4: a failed payment is "Payment didn\'t go through", not "Card declined"', async () => {
    ok(
      makeOuting({
        payments: [
          { id: 'p1', status: 'failed', createdAt: '2026-12-22T19:14:00.000Z', reviewReason: null },
        ],
      }),
    );
    render(<OutingPage />);
    expect(await screen.findByText("Payment didn't go through")).toBeInTheDocument();
    expect(screen.queryByText(/declined/i)).not.toBeInTheDocument();
  });

  it('F3: a repeated fall-back start shows its UTC offset', async () => {
    ok(makeOuting({ startsAt: '2027-11-07T05:30:00.000Z', endsAt: '2027-11-07T15:00:00.000Z' }));
    render(<OutingPage />);
    expect(await screen.findByText(/1:30 AM \(UTC−4\)/)).toBeInTheDocument();
  });

  it('F15: 404 shows a not-found message that leaks nothing', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ message: 'secret' }),
    });
    render(<OutingPage />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/couldn't find this outing/);
    expect(alert).not.toHaveTextContent('secret');
  });

  it('sends a signed-out visitor to sign in', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, json: async () => ({}) });
    render(<OutingPage />);
    await screen.findByText('Loading…');
    await new Promise((r) => setTimeout(r, 0));
    expect(replace).toHaveBeenCalledWith('/sign-in');
  });

  describe('closure and report', () => {
    const paid = { isPaid: true, hasEntitlement: true } as const;

    it('End outing now opens in place, posts the end and the page shows ended', async () => {
      const user = userEvent.setup();
      let ended = false;
      fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
        const u = String(url);
        const body = u.endsWith('/group')
          ? makeGroup()
          : u.endsWith('/coordination')
            ? makeCoordination()
            : u.endsWith('/end')
              ? ((ended = true), makeOuting({ ...paid, status: 'completed', closedAt: 'x' }))
              : makeOuting({ ...paid, status: ended ? 'completed' : 'active' });
        return { ok: true, status: 200, json: async () => body, init };
      });
      render(<OutingPage />);
      await user.click(await screen.findByRole('button', { name: /Outing details/ }));
      await user.click(await screen.findByRole('button', { name: 'End outing now' }));
      expect(
        screen.getByText(/Ending closes the group for everyone now\. Open alerts and questions/),
      ).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'End outing' }));
      expect(
        fetchMock.mock.calls.some(
          ([u, i]) => String(u).endsWith('/outings/out-1/end') && i?.method === 'POST',
        ),
      ).toBe(true);
      expect(await screen.findByText('Paid · ended')).toBeInTheDocument();
      const notice = screen.getByText('This outing has ended. The group is closed.');
      expect(notice).toHaveAttribute('role', 'status');
      expect(notice.textContent).not.toMatch(BANNED_COPY);
      await waitFor(() => expect(notice).toHaveFocus());
      expect(screen.queryByRole('button', { name: 'End outing now' })).toBeNull();
    });

    it('a scheduled outing has no End row', async () => {
      okWithCoordination(makeOuting({ ...paid, status: 'scheduled' }));
      const user = userEvent.setup();
      render(<OutingPage />);
      await user.click(await screen.findByRole('button', { name: /Outing details/ }));
      expect(screen.queryByRole('button', { name: 'End outing now' })).toBeNull();
    });

    it('report available: link and window line, with the read-only board still shown', async () => {
      okWithCoordination(
        makeOuting({
          ...paid,
          status: 'completed',
          closedAt: '2027-01-10T20:00:00.000Z',
          reportState: 'available',
          reportAvailableUntil: '2027-01-11T21:00:00.000Z',
        }),
        makeCoordination({ open: false, closedReason: 'ended' }),
      );
      render(<OutingPage />);
      expect(await screen.findByRole('link', { name: 'View report' })).toHaveAttribute(
        'href',
        '/outings/out-1/report',
      );
      expect(
        screen.getByText('Available until Mon 11 Jan, 4:00 PM (your report is deleted then)'),
      ).toBeInTheDocument();
      expect(await screen.findByRole('heading', { name: 'Right now' })).toBeInTheDocument();
      expect(screen.queryByText(/You can still change the/)).toBeNull();
    });

    it('expired (ran to its end) also shows the read-only board', async () => {
      okWithCoordination(
        makeOuting({ ...paid, status: 'expired', closedAt: '2027-01-10T23:00:00.000Z' }),
        makeCoordination({ open: false, closedReason: 'ended' }),
      );
      render(<OutingPage />);
      expect(await screen.findByRole('heading', { name: 'Right now' })).toBeInTheDocument();
    });

    it.each(['completed', 'expired'] as const)(
      'a refunded %s outing keeps its read-only board while the report stands',
      async (status) => {
        okWithCoordination(
          makeOuting({
            status,
            isPaid: false,
            hasEntitlement: true,
            closedAt: '2027-01-10T20:00:00.000Z',
            reportState: 'available',
            reportAvailableUntil: '2027-01-11T21:00:00.000Z',
          }),
          makeCoordination({ open: false, closedReason: 'ended' }),
        );
        render(<OutingPage />);
        expect(await screen.findByRole('heading', { name: 'Right now' })).toBeInTheDocument();
      },
    );

    it('a refunded outing with no pass has no board', async () => {
      okWithCoordination(
        makeOuting({ status: 'completed', isPaid: false, hasEntitlement: false }),
        makeCoordination({ open: false, closedReason: 'ended' }),
      );
      render(<OutingPage />);
      await screen.findByRole('heading', { level: 1 });
      expect(screen.queryByRole('heading', { name: 'Right now' })).toBeNull();
    });

    it('a refunded active outing still shows no board (not paid)', async () => {
      okWithCoordination(makeOuting({ status: 'active', isPaid: false, hasEntitlement: true }));
      render(<OutingPage />);
      await screen.findByRole('heading', { level: 1 });
      expect(screen.queryByRole('heading', { name: 'Right now' })).toBeNull();
    });

    it('report deleted: shows the date and hides the group section and the board', async () => {
      okWithCoordination(
        makeOuting({
          ...paid,
          status: 'completed',
          closedAt: '2027-01-10T20:00:00.000Z',
          reportState: 'deleted',
          reportDeletedAt: '2027-01-10T22:00:00.000Z',
          reportAvailableUntil: '2027-01-11T21:00:00.000Z',
        }),
      );
      render(<OutingPage />);
      expect(await screen.findByText('Report deleted on Sun 10 Jan')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Right now' })).toBeNull();
      expect(screen.queryByRole('region', { name: 'Group' })).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Group' })).toBeNull();
      expect(fetchMock.mock.calls.some(([u]) => /\/(group|coordination)$/.test(String(u)))).toBe(
        false,
      );
    });

    it('report deleted with no recorded date shows a plain line, not the window end', async () => {
      okWithCoordination(
        makeOuting({
          ...paid,
          status: 'completed',
          closedAt: '2027-01-10T20:00:00.000Z',
          reportState: 'deleted',
          reportDeletedAt: null,
          reportAvailableUntil: '2027-01-11T21:00:00.000Z',
        }),
      );
      render(<OutingPage />);
      expect(await screen.findByText('Report deleted')).toBeInTheDocument();
      expect(screen.queryByText(/Report deleted on/)).toBeNull();
    });

    it('a 409 on End reloads the outing', async () => {
      const user = userEvent.setup();
      fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
        const u = String(url);
        if (u.endsWith('/end') && init?.method === 'POST') {
          return {
            ok: false,
            status: 409,
            json: async () => ({ code: 'outing_not_active', message: 'x' }),
          };
        }
        const body = u.endsWith('/group')
          ? makeGroup()
          : u.endsWith('/coordination')
            ? makeCoordination()
            : makeOuting({ ...paid, status: 'active' });
        return { ok: true, status: 200, json: async () => body };
      });
      render(<OutingPage />);
      await user.click(await screen.findByRole('button', { name: /Outing details/ }));
      await user.click(await screen.findByRole('button', { name: 'End outing now' }));
      const outingGets = () =>
        fetchMock.mock.calls.filter(([u, i]) => String(u).endsWith('/outings/out-1') && !i?.method)
          .length;
      const before = outingGets();
      await user.click(screen.getByRole('button', { name: 'End outing' }));
      await screen.findByRole('alert');
      await waitFor(() => expect(outingGets()).toBeGreaterThan(before));
    });

    it('no report section while pending or for an unpaid outing', async () => {
      okWithCoordination(makeOuting({ ...paid, status: 'active', reportState: 'pending' }));
      render(<OutingPage />);
      await screen.findByRole('heading', { name: 'Palm Cove weekend' });
      expect(screen.queryByRole('heading', { name: 'Report' })).toBeNull();
      expect(screen.queryByRole('link', { name: 'View report' })).toBeNull();
    });
  });
});

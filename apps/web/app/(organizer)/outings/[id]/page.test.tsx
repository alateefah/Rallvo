import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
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
});

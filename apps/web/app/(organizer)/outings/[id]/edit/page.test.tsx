import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { makeOuting } from '@/testing/outing';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn() }),
  useParams: () => ({ id: 'out-1' }),
}));

import EditOutingPage from './page';

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
});
const ok = (body: unknown) =>
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => body });

describe('edit outing page', () => {
  it('shows the form for a draft', async () => {
    ok(makeOuting());
    render(<EditOutingPage />);
    expect(await screen.findByLabelText('Outing name')).toHaveValue('Palm Cove weekend');
    const h1 = screen.getByRole('heading', { level: 1, name: 'Edit outing' });
    expect(h1).toHaveClass('font-home-display', 'font-light');
    expect(h1).not.toHaveClass('font-bold');
  });

  it('a load error is an alert', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    render(<EditOutingPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't load this outing/);
  });

  it('open checkout: editing is paused, with the checkout wording', async () => {
    ok(makeOuting({ status: 'payment_pending', hasOpenCheckout: true }));
    render(<EditOutingPage />);
    const msg = await screen.findByText(/while a payment is in progress/);
    expect(msg).toHaveAttribute('role', 'status');
    expect(screen.queryByLabelText('Outing name')).not.toBeInTheDocument();
  });

  it('F7: a review hold has its own wording, with nothing to continue or cancel', async () => {
    ok(
      makeOuting({
        status: 'payment_pending',
        isPaid: true,
        hasEntitlement: true,
        underReview: true,
      }),
    );
    render(<EditOutingPage />);
    const note = await screen.findByText(/We're checking a payment for this outing/);
    expect(note).not.toHaveTextContent(/cancel the checkout/);
  });

  it('F15: an ended outing cannot be edited', async () => {
    ok(makeOuting({ status: 'expired', isPaid: true, hasEntitlement: true }));
    render(<EditOutingPage />);
    expect(await screen.findByText(/has ended/)).toHaveAttribute('role', 'status');
  });
});

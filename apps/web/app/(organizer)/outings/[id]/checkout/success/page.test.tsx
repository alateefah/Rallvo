import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import { makeOuting } from '@/testing/outing';

const replace = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useParams: () => ({ id: 'out-1' }),
}));

import SuccessPage from './page';

const fetchMock = jest.fn();
const respond = (isPaid: boolean) =>
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () =>
      makeOuting({
        isPaid,
        hasEntitlement: isPaid,
        status: isPaid ? 'scheduled' : 'payment_pending',
      }),
  });

beforeEach(() => {
  jest.useFakeTimers();
  replace.mockClear();
  fetchMock.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => jest.useRealTimers());

const tick = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

describe('checkout success page', () => {
  it('a fully refunded outing is still entitled: confirmed, and the poll stops', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => makeOuting({ isPaid: false, hasEntitlement: true, status: 'scheduled' }),
    });
    render(<SuccessPage />);
    await tick(0);
    expect(screen.getByRole('heading', { name: 'Payment confirmed' })).toBeInTheDocument();
    await tick(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('is confirmed on the first poll when already paid, and stops polling', async () => {
    respond(true);
    render(<SuccessPage />);
    await tick(0);
    expect(screen.getByRole('heading', { name: 'Payment confirmed' })).toBeInTheDocument();
    expect(
      screen.getByText('Palm Cove weekend is paid. Next: invite the adults in your group.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to my outing' })).toHaveAttribute(
      'href',
      '/outings/out-1#group',
    );
    await tick(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/v1/outings/out-1');
  });

  it('keeps polling every 2 s until paid', async () => {
    respond(false);
    render(<SuccessPage />);
    await tick(0);
    expect(screen.getByRole('heading', { name: 'Confirming your payment…' })).toBeInTheDocument();
    await tick(2000);
    await tick(2000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    respond(true);
    await tick(2000);
    expect(screen.getByRole('heading', { name: 'Payment confirmed' })).toBeInTheDocument();
  });

  it('says it is taking longer after 60 s, without a safety promise', async () => {
    respond(false);
    render(<SuccessPage />);
    await tick(59_000);
    expect(screen.queryByText(/taking longer than usual/)).not.toBeInTheDocument();
    await tick(2000);
    const note = screen.getByText(/taking longer than usual/);
    expect(note).toHaveTextContent(/refresh in a minute/i);
    expect(note).not.toHaveTextContent(/safe|guarantee|tracked|found/i);
  });

  it('sends a signed-out visitor to sign in', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, json: async () => ({}) });
    render(<SuccessPage />);
    await tick(0);
    expect(replace).toHaveBeenCalledWith('/sign-in');
  });

  it('F1: a held payment is never "confirmed"; it says we are checking and stops polling', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () =>
        makeOuting({
          isPaid: true,
          hasEntitlement: true,
          underReview: true,
          status: 'payment_pending',
        }),
    });
    render(<SuccessPage />);
    await tick(0);
    expect(screen.queryByRole('heading', { name: 'Payment confirmed' })).not.toBeInTheDocument();
    expect(screen.getByText(/We're checking a payment for this outing/)).toBeInTheDocument();
    expect(screen.getByText(/don't need to do anything/i)).toBeInTheDocument();
    await tick(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('F9: a draft with no open checkout says the payment was not completed', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => makeOuting({ status: 'draft', hasOpenCheckout: false }),
    });
    render(<SuccessPage />);
    await tick(0);
    expect(screen.getByText("Payment wasn't completed. You weren't charged.")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to my outing' })).toHaveAttribute(
      'href',
      '/outings/out-1',
    );
    await tick(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('F9: slows polling to 10 s after 5 minutes', async () => {
    respond(false);
    render(<SuccessPage />);
    await tick(300_000);
    const before = fetchMock.mock.calls.length;
    await tick(10_000);
    expect(fetchMock.mock.calls.length - before).toBeLessThanOrEqual(2);
  });

  it('F15: unmounting mid-poll stops the timers', async () => {
    respond(false);
    const { unmount } = render(<SuccessPage />);
    await tick(0);
    unmount();
    const calls = fetchMock.mock.calls.length;
    await tick(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
  });

  it('F10/F15: a 404 shows a not-found message with a way back', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) });
    render(<SuccessPage />);
    await tick(0);
    expect(screen.getByRole('alert')).toHaveTextContent(/couldn't find this outing/);
    expect(screen.getByRole('link', { name: 'My outings' })).toHaveAttribute('href', '/outings');
  });

  describe('Matted card design', () => {
    const shadows = () => document.querySelectorAll('.shadow-lift').length;
    const titleIsGallery = (name: string) =>
      expect(screen.getByRole('heading', { name })).toHaveClass('font-home-display', 'font-light');

    it('confirmed: teal tint, no shadow, gallery title', async () => {
      respond(true);
      render(<SuccessPage />);
      await tick(0);
      titleIsGallery('Payment confirmed');
      expect(screen.getByRole('status')).toHaveClass('bg-teal-tint');
      expect(shadows()).toBe(0);
      expect(screen.getByRole('link', { name: 'Go to my outing' })).toHaveClass('bg-ink');
    });

    it('held for review: plain, no shadow, gallery title', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () =>
          makeOuting({
            isPaid: true,
            hasEntitlement: true,
            underReview: true,
            status: 'payment_pending',
          }),
      });
      render(<SuccessPage />);
      await tick(0);
      titleIsGallery("We're checking a payment for this outing.");
      expect(screen.getByRole('status')).not.toHaveClass('shadow-lift');
      expect(shadows()).toBe(0);
      expect(screen.getByRole('link', { name: 'Back to my outing' })).toHaveClass('border-ink');
    });

    it('not completed: card with one shadow', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => makeOuting({ status: 'draft', hasOpenCheckout: false }),
      });
      render(<SuccessPage />);
      await tick(0);
      titleIsGallery("Payment wasn't completed. You weren't charged.");
      expect(shadows()).toBe(1);
    });

    it('confirming: card, gallery title, spinner keeps motion-safe spin', async () => {
      respond(false);
      const { container } = render(<SuccessPage />);
      await tick(0);
      titleIsGallery('Confirming your payment…');
      expect(shadows()).toBe(1);
      expect(container.querySelector('svg')).toHaveClass('motion-safe:animate-spin');
    });
  });
});

import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { makeOuting } from '@/testing/outing';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn() }),
  useParams: () => ({ id: 'out-1' }),
}));

import CancelledPage from './page';

const fetchMock = jest.fn();
const ok = (body?: unknown, status = 200) => ({ ok: true, status, json: async () => body });
const fail = (status: number) => ({ ok: false, status, json: async () => ({ code: 'x' }) });

/** Answers the cancel POST and the outing GET separately. */
function api(cancel: unknown, outing: unknown) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
    init?.method === 'POST' ? cancel : outing,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  api(ok(undefined, 204), ok(makeOuting({ status: 'draft' })));
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
});

const cancelCalls = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');

describe('checkout cancelled page', () => {
  it('calls the cancel endpoint exactly once, even under StrictMode', async () => {
    render(
      <StrictMode>
        <CancelledPage />
      </StrictMode>,
    );
    await screen.findByRole('heading', { name: 'Payment cancelled' });
    await new Promise((r) => setTimeout(r, 20));
    expect(cancelCalls()).toHaveLength(1);
    const [url, init] = cancelCalls()[0];
    expect(url).toBe('http://api.test/v1/outings/out-1/checkout/cancel');
    expect(init.method).toBe('POST');
  });

  it('shows a neutral state until the result is known', () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    render(<CancelledPage />);
    expect(screen.getByRole('heading', { name: 'Closing your checkout…' })).toBeInTheDocument();
    expect(screen.queryByText(/charged/)).not.toBeInTheDocument();
  });

  it('draft: keeps the cancelled copy and a link back', async () => {
    render(<CancelledPage />);
    expect(await screen.findByRole('heading', { name: 'Payment cancelled' })).toBeInTheDocument();
    expect(
      screen.getByText(
        "You weren't charged. Your outing is saved as a draft, and you can pay whenever you're ready.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to my outing' })).toHaveAttribute(
      'href',
      '/outings/out-1',
    );
  });

  it('entitled: says the payment went through, with no "not charged" claim', async () => {
    api(ok(undefined, 204), ok(makeOuting({ status: 'scheduled', hasEntitlement: true })));
    render(<CancelledPage />);
    expect(
      await screen.findByRole('heading', { name: 'Your payment went through.' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/weren't charged/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to my outing' })).toHaveAttribute(
      'href',
      '/outings/out-1',
    );
  });

  it('entitled even when the cancel call failed', async () => {
    api(fail(409), ok(makeOuting({ status: 'scheduled', hasEntitlement: true })));
    render(<CancelledPage />);
    expect(
      await screen.findByRole('heading', { name: 'Your payment went through.' }),
    ).toBeInTheDocument();
  });

  it('still payment_pending: could not close, Try again re-runs the cancel', async () => {
    api(ok(undefined, 204), ok(makeOuting({ status: 'payment_pending', hasOpenCheckout: true })));
    const user = userEvent.setup();
    render(<CancelledPage />);
    expect(
      await screen.findByRole('heading', { name: "We couldn't close the checkout yet." }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/weren't charged/)).not.toBeInTheDocument();
    api(ok(undefined, 204), ok(makeOuting({ status: 'draft' })));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Payment cancelled' })).toBeInTheDocument();
    expect(cancelCalls()).toHaveLength(2);
  });

  it('cancel call failed but the outing reads back as a draft: normal draft copy', async () => {
    api(fail(500), ok(makeOuting({ status: 'draft' })));
    render(<CancelledPage />);
    expect(await screen.findByRole('heading', { name: 'Payment cancelled' })).toBeInTheDocument();
    expect(screen.queryByText(/couldn't close/)).not.toBeInTheDocument();
  });

  it('cancel failed and the outing still has an open checkout: could not close', async () => {
    api(fail(500), ok(makeOuting({ status: 'payment_pending', hasOpenCheckout: true })));
    render(<CancelledPage />);
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: "We couldn't close the checkout yet." }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText(/weren't charged/)).not.toBeInTheDocument();
  });

  it('cancel failed and the outing cannot be read: could not close', async () => {
    api(fail(500), fail(500));
    render(<CancelledPage />);
    expect(
      await screen.findByRole('heading', { name: "We couldn't close the checkout yet." }),
    ).toBeInTheDocument();
  });

  describe('Matted card design', () => {
    const shadows = () => document.querySelectorAll('.shadow-lift').length;
    const titleIsGallery = (h: HTMLElement) =>
      expect(h).toHaveClass('font-home-display', 'font-light');

    it('loading: gallery title, one card', () => {
      fetchMock.mockReturnValue(new Promise(() => undefined));
      render(<CancelledPage />);
      titleIsGallery(screen.getByRole('heading', { name: 'Closing your checkout…' }));
      expect(shadows()).toBe(1);
    });

    it('cancelled: gallery title, quiet link, one shadow', async () => {
      render(<CancelledPage />);
      titleIsGallery(await screen.findByRole('heading', { name: 'Payment cancelled' }));
      expect(shadows()).toBe(1);
      expect(screen.getByRole('link', { name: 'Back to my outing' })).toHaveClass('border-ink');
    });

    it('entitled: gallery title, one shadow', async () => {
      api(ok(undefined, 204), ok(makeOuting({ status: 'scheduled', hasEntitlement: true })));
      render(<CancelledPage />);
      titleIsGallery(await screen.findByRole('heading', { name: 'Your payment went through.' }));
      expect(shadows()).toBe(1);
    });

    it('could not close: alert, primary Try again, quiet back link', async () => {
      api(fail(500), fail(500));
      render(<CancelledPage />);
      titleIsGallery(
        await screen.findByRole('heading', { name: "We couldn't close the checkout yet." }),
      );
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try again' })).toHaveClass('bg-ink');
      expect(screen.getByRole('link', { name: 'Back to my outing' })).toHaveClass('border-ink');
      expect(shadows()).toBe(1);
    });
  });
});

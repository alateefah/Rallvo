import '@testing-library/jest-dom';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GROUP_PASS, PRICE_TAX_NOTE, formatCad } from '@rallvo/shared';
import { makeOuting } from '@/testing/outing';

const replace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: jest.fn() }) }));

const redirectTo = jest.fn();
jest.mock('@/lib/navigate', () => ({ redirectTo: (url: string) => redirectTo(url) }));

import { PayCard } from './pay-card';

const fetchMock = jest.fn();
const onChanged = jest.fn();
beforeEach(() => {
  redirectTo.mockClear();
  replace.mockClear();
  onChanged.mockClear();
  fetchMock.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
});

const ok = (body: unknown, status = 200) => ({ ok: true, status, json: async () => body });
const bad = (status: number, code: string) => ({
  ok: false,
  status,
  json: async () => ({ message: 'raw api text', code }),
});

describe('PayCard', () => {
  it('shows the price from the shared catalog and no test-mode line', () => {
    render(<PayCard outing={makeOuting()} onChanged={onChanged} />);
    const price = formatCad(GROUP_PASS.amountMinor);
    expect(price).toBe('C$14.99');
    expect(screen.getByText('Rallvo Group Pass')).toBeInTheDocument();
    expect(screen.getByText(price)).toBeInTheDocument();
    expect(screen.getByText(price)).toHaveClass('font-home-display');
    expect(document.querySelector('.font-bold')).toBeNull();
    expect(screen.getByRole('button', { name: `Pay ${price} with Stripe` })).toBeInTheDocument();
    expect(screen.queryByText(/4242|test mode|never sees/i)).not.toBeInTheDocument();
  });

  it('shows the tax note next to the price, while the button keeps the plain amount', () => {
    render(<PayCard outing={makeOuting()} onChanged={onChanged} />);
    expect(screen.getByText(PRICE_TAX_NOTE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pay C$14.99 with Stripe' })).toBeInTheDocument();
    expect(screen.getByRole('button').textContent).not.toContain('taxes');
  });

  it('posts to checkout with no body, then redirects to the returned url', async () => {
    fetchMock.mockResolvedValue(ok({ url: 'https://checkout.stripe.test/s/1' }));
    const user = userEvent.setup();
    render(<PayCard outing={makeOuting()} onChanged={onChanged} />);
    await user.click(screen.getByRole('button', { name: /^Pay C\$14.99/ }));
    await waitFor(() =>
      expect(redirectTo).toHaveBeenCalledWith('https://checkout.stripe.test/s/1'),
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/v1/outings/out-1/checkout');
    expect(init.method).toBe('POST');
    expect(init.body).toBeUndefined();
  });

  it('guards against a double click', async () => {
    let resolve!: (v: unknown) => void;
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)));
    const user = userEvent.setup();
    render(<PayCard outing={makeOuting()} onChanged={onChanged} />);
    const button = screen.getByRole('button', { name: /^Pay C\$14.99/ });
    await user.click(button);
    await user.click(button);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    await act(async () => resolve(ok({ url: 'https://x.test' })));
  });

  it('retries once after 1 s on checkout_in_progress', async () => {
    jest.useFakeTimers();
    try {
      fetchMock
        .mockResolvedValueOnce(bad(409, 'checkout_in_progress'))
        .mockResolvedValueOnce(ok({ url: 'https://checkout.stripe.test/s/2' }));
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      render(<PayCard outing={makeOuting()} onChanged={onChanged} />);
      await user.click(screen.getByRole('button', { name: /^Pay C\$14.99/ }));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(redirectTo).toHaveBeenCalledWith('https://checkout.stripe.test/s/2');
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    [400, 'outing_ended', /has ended\. Edit the dates/],
    [409, 'already_paid', /already paid/i],
    [409, 'under_review', /checking a payment/i],
    [503, 'payments_unavailable', /try again/i],
  ])('explains %i %s in plain words and re-enables Pay', async (status, code, text) => {
    fetchMock.mockResolvedValue(bad(status, code));
    const user = userEvent.setup();
    render(<PayCard outing={makeOuting()} onChanged={onChanged} />);
    await user.click(screen.getByRole('button', { name: /^Pay C\$14.99/ }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text);
    expect(alert).not.toHaveTextContent(/raw api text|_/);
    expect(screen.getByRole('button', { name: /^Pay C\$14.99/ })).toBeEnabled();
    expect(redirectTo).not.toHaveBeenCalled();
  });

  it('open checkout: Continue to payment and Cancel checkout', async () => {
    fetchMock.mockResolvedValue(ok(undefined, 204));
    const user = userEvent.setup();
    render(
      <PayCard
        outing={makeOuting({ status: 'payment_pending', hasOpenCheckout: true })}
        onChanged={onChanged}
      />,
    );
    expect(screen.getByRole('button', { name: 'Continue to payment' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel checkout' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/v1/outings/out-1/checkout/cancel');
  });

  it('paid: shows when the pass is active, no pay button', () => {
    render(
      <PayCard
        outing={makeOuting({ status: 'scheduled', isPaid: true, hasEntitlement: true })}
        onChanged={onChanged}
      />,
    );
    expect(screen.getByText(/Paid · Group Pass active from Sat 9 Jan/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('fully refunded: the pass remains, so no Pay button', () => {
    render(
      <PayCard
        outing={makeOuting({ status: 'scheduled', isPaid: false, hasEntitlement: true })}
        onChanged={onChanged}
      />,
    );
    expect(screen.getByText(/Paid · Group Pass active from Sat 9 Jan/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('under review: says so and links to support', () => {
    render(
      <PayCard
        outing={makeOuting({ status: 'payment_pending', underReview: true })}
        onChanged={onChanged}
      />,
    );
    expect(screen.getByText("We're checking a payment for this outing.")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /hello@rallvo.com/ })).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:hello@rallvo.com'),
    );
  });

  it('started but not ended: Pay is still offered', () => {
    const hour = 3_600_000;
    render(
      <PayCard
        outing={makeOuting({
          startsAt: new Date(Date.now() - hour).toISOString(),
          endsAt: new Date(Date.now() + hour).toISOString(),
        })}
        onChanged={onChanged}
      />,
    );
    expect(screen.getByRole('button', { name: /^Pay/ })).toBeInTheDocument();
    expect(screen.queryByText(/has ended/i)).not.toBeInTheDocument();
  });

  it('ended: explains instead of offering Pay, with the Edit dates link', () => {
    render(
      <PayCard
        outing={makeOuting({
          startsAt: '2020-01-01T10:00:00.000Z',
          endsAt: '2020-01-02T10:00:00.000Z',
        })}
        onChanged={onChanged}
      />,
    );
    expect(screen.getByText(/This outing has ended\. Edit the dates to pay\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit dates' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Pay/ })).not.toBeInTheDocument();
  });

  it('open checkout on an ended outing: no Continue, explains and offers Cancel checkout', () => {
    render(
      <PayCard
        outing={makeOuting({
          status: 'payment_pending',
          hasOpenCheckout: true,
          startsAt: '2020-01-01T10:00:00.000Z',
          endsAt: '2020-01-02T10:00:00.000Z',
        })}
        onChanged={onChanged}
      />,
    );
    expect(
      screen.getByText('This outing has ended. Cancel checkout, then edit the dates to pay.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue to payment' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel checkout' })).toBeInTheDocument();
  });

  it('never says coordination opens at the start time', () => {
    const hour = 3_600_000;
    const { unmount } = render(<PayCard outing={makeOuting()} onChanged={onChanged} />);
    expect(screen.queryByText(/Coordination opens at the start time/)).not.toBeInTheDocument();
    unmount();
    render(
      <PayCard
        outing={makeOuting({
          startsAt: new Date(Date.now() - hour).toISOString(),
          endsAt: new Date(Date.now() + hour).toISOString(),
        })}
        onChanged={onChanged}
      />,
    );
    expect(screen.queryByText(/Coordination opens at the start time/)).not.toBeInTheDocument();
    expect(screen.getByText(/Covers this outing's dates\./)).toBeInTheDocument();
  });

  it('F1: a held payment is never shown as paid', () => {
    render(
      <PayCard
        outing={makeOuting({
          status: 'payment_pending',
          isPaid: true,
          hasEntitlement: true,
          underReview: true,
        })}
        onChanged={onChanged}
      />,
    );
    expect(screen.getByText("We're checking a payment for this outing.")).toBeInTheDocument();
    expect(screen.getByText(/don't need to do anything/i)).toBeInTheDocument();
    expect(screen.queryByText(/Group Pass active/)).not.toBeInTheDocument();
  });

  it('F2: a 401 on Pay or Cancel checkout goes to sign-in', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, json: async () => ({}) });
    const user = userEvent.setup();
    const first = render(<PayCard outing={makeOuting()} onChanged={onChanged} />);
    await user.click(screen.getByRole('button', { name: /^Pay C\$14.99/ }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
    first.unmount();
    replace.mockClear();
    render(
      <PayCard
        outing={makeOuting({ status: 'payment_pending', hasOpenCheckout: true })}
        onChanged={onChanged}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Cancel checkout' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
  });

  it('F6: an active outing no longer says the name is editable', () => {
    render(
      <PayCard
        outing={makeOuting({ status: 'active', isPaid: true, hasEntitlement: true })}
        onChanged={onChanged}
      />,
    );
    expect(screen.getByText(/change the destination and venue contact/)).toBeInTheDocument();
    expect(screen.queryByText(/name, destination/i)).not.toBeInTheDocument();
  });

  it('F8: a passed start is plain text (not an alert) with an Edit dates link', () => {
    render(
      <PayCard
        outing={makeOuting({
          startsAt: '2020-01-01T10:00:00.000Z',
          endsAt: '2020-01-02T10:00:00.000Z',
        })}
        onChanged={onChanged}
      />,
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit dates' })).toHaveAttribute(
      'href',
      '/outings/out-1/edit',
    );
  });

  it('F12: Pay is usable again when the page returns from the back/forward cache', async () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    const user = userEvent.setup();
    render(<PayCard outing={makeOuting()} onChanged={onChanged} />);
    await user.click(screen.getByRole('button', { name: /^Pay C\$14.99/ }));
    expect(screen.getByRole('button', { name: 'Opening Stripe…' })).toBeDisabled();
    act(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    expect(screen.getByRole('button', { name: /^Pay C\$14.99/ })).toBeEnabled();
  });

  it.each(['completed', 'expired'] as const)(
    'a %s outing does not say it can still be edited',
    (status) => {
      render(
        <PayCard
          outing={makeOuting({ status, isPaid: true, hasEntitlement: true })}
          onChanged={onChanged}
        />,
      );
      expect(screen.getByText(/Dates are locked/)).toBeInTheDocument();
      expect(screen.queryByText(/You can still change/)).toBeNull();
    },
  );
});

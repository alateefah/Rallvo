import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { makeOuting } from '@/testing/outing';
import { OutingStatusBadge } from './outing-status-badge';

const now = new Date('2027-01-06T15:00:00.000Z');
const show = (o: Parameters<typeof makeOuting>[0]) =>
  render(<OutingStatusBadge outing={makeOuting(o)} now={now} />);

describe('OutingStatusBadge (DESIGN §5)', () => {
  it('Not paid: mist / slate', () => {
    show({});
    const badge = screen.getByText('Not paid');
    expect(badge).toHaveClass('bg-mist', 'text-slate');
  });

  it('Paid · starts in …: teal-tint / teal-deep', () => {
    show({ status: 'scheduled', isPaid: true, hasEntitlement: true });
    const badge = screen.getByText('Paid · starts in 3 days');
    expect(badge).toHaveClass('bg-teal-tint', 'text-teal-deep');
  });

  it('Checkout open: coral-tint / coral-deep', () => {
    show({ status: 'payment_pending', hasOpenCheckout: true });
    expect(screen.getByText('Checkout open')).toHaveClass('bg-coral-tint', 'text-coral-deep');
  });

  it('an unpaid outing that began but has not ended is still Not paid (it can be paid)', () => {
    show({ startsAt: '2027-01-05T15:00:00.000Z', endsAt: '2027-01-07T15:00:00.000Z' });
    expect(screen.getByText('Not paid')).toBeInTheDocument();
  });

  it('Ended for an unpaid outing whose end has passed', () => {
    show({ startsAt: '2027-01-04T15:00:00.000Z', endsAt: '2027-01-06T15:00:00.000Z' });
    expect(screen.getByText('Ended')).toHaveClass('bg-stale-tint', 'text-stale');
  });

  it('under review, active and ended', () => {
    const { unmount } = show({ status: 'payment_pending', underReview: true });
    expect(screen.getByText('Payment under review')).toBeInTheDocument();
    unmount();
    const a = show({ status: 'active', isPaid: true, hasEntitlement: true });
    expect(screen.getByText('Paid · under way')).toBeInTheDocument();
    a.unmount();
    show({ status: 'expired', isPaid: true, hasEntitlement: true });
    expect(screen.getByText('Paid · ended')).toBeInTheDocument();
  });

  it('F1: a held payment is "Payment under review", never "Paid"', () => {
    show({ status: 'payment_pending', isPaid: true, hasEntitlement: true, underReview: true });
    expect(screen.getByText('Payment under review')).toBeInTheDocument();
    expect(screen.queryByText(/^Paid/)).not.toBeInTheDocument();
  });

  it('a flagged duplicate on an entitled outing stays Paid', () => {
    show({ status: 'scheduled', isPaid: true, hasEntitlement: true, underReview: true });
    expect(screen.getByText('Paid · starts in 3 days')).toBeInTheDocument();
  });

  it('a fully refunded outing keeps the Paid badge: the pass remains', () => {
    show({ status: 'scheduled', isPaid: false, hasEntitlement: true });
    expect(screen.getByText('Paid · starts in 3 days')).toBeInTheDocument();
  });
});

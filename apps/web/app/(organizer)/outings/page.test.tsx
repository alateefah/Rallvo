import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { makeOuting } from '@/testing/outing';

const replace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: jest.fn() }) }));

import OutingsPage from './page';

const fetchMock = jest.fn();
beforeEach(() => {
  replace.mockClear();
  fetchMock.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
});

const route = (outings: unknown[]) =>
  fetchMock.mockImplementation(async (url: string) => {
    if (url.endsWith('/auth/me'))
      return {
        ok: true,
        status: 200,
        json: async () => ({ organizer: { id: 'o', name: 'Priya', email: 'p@example.test' } }),
      };
    return { ok: true, status: 200, json: async () => outings };
  });

describe('My outings', () => {
  it('lists outings with status badges and links to each', async () => {
    route([
      makeOuting(),
      makeOuting({
        id: 'out-2',
        name: 'Lake day',
        startsAt: '2020-01-01T10:00:00.000Z',
        endsAt: '2020-01-01T12:00:00.000Z',
      }),
    ]);
    render(<OutingsPage />);
    expect(await screen.findByRole('link', { name: /Palm Cove weekend/ })).toHaveAttribute(
      'href',
      '/outings/out-1',
    );
    expect(screen.getByText('Not paid')).toBeInTheDocument();
    expect(screen.getByText('Ended')).toBeInTheDocument();
    expect(screen.getByText('Not paid. Edit the dates to pay.')).toBeInTheDocument();
    const range = screen.getByText(/Sat 9 Jan, 10:00 AM to Sun 10 Jan, 6:00 PM/);
    expect(range).toHaveClass('font-home-mono');
    expect(screen.getAllByText(/· Toronto time/)[0]?.parentElement).toHaveClass('text-muted');
    expect(screen.getByRole('link', { name: 'New outing' })).toHaveAttribute(
      'href',
      '/outings/new',
    );
    expect(screen.getByText(/Only you can see these outings/)).toBeInTheDocument();
    expect(screen.queryByText('Sign out')).not.toBeInTheDocument();
    expect(screen.queryByText(/Priya/)).not.toBeInTheDocument();
    expect(document.querySelectorAll('.shadow-lift')).toHaveLength(1);
    expect(document.querySelector('.font-bold')).toBeNull();
  });

  it('a refunded outing that kept its pass and has started is not "Not paid"', async () => {
    route([
      makeOuting({
        status: 'active',
        isPaid: false,
        hasEntitlement: true,
        startsAt: '2020-01-01T10:00:00.000Z',
        endsAt: '2099-01-01T12:00:00.000Z',
      }),
    ]);
    render(<OutingsPage />);
    expect(await screen.findByText('Paid · under way')).toBeInTheDocument();
    expect(screen.queryByText(/Not paid/)).not.toBeInTheDocument();
  });

  it('an unpaid outing that has started but not ended keeps its dates and Not paid', async () => {
    route([
      makeOuting({
        name: 'Under way',
        startsAt: '2020-01-01T10:00:00.000Z',
        endsAt: '2099-01-01T12:00:00.000Z',
      }),
    ]);
    render(<OutingsPage />);
    expect(await screen.findByText('Not paid')).toBeInTheDocument();
    expect(screen.queryByText('Not paid. Edit the dates to pay.')).not.toBeInTheDocument();
    expect(screen.queryByText('Ended')).not.toBeInTheDocument();
  });

  it('shows an empty state', async () => {
    route([]);
    render(<OutingsPage />);
    expect(await screen.findByText(/no outings yet/i)).toBeInTheDocument();
    expect(document.querySelector('.shadow-lift')).toBeNull();
  });

  it('sends a signed-out visitor to sign in', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, json: async () => ({}) });
    render(<OutingsPage />);
    await screen.findByRole('heading', { name: 'My outings' });
    await new Promise((r) => setTimeout(r, 0));
    expect(replace).toHaveBeenCalledWith('/sign-in');
  });
});

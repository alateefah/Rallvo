import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CheckEmailPage from './page';

const fetchMock = jest.fn();
beforeEach(() => {
  sessionStorage.clear();
  fetchMock.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('check-email page', () => {
  it('shows the mockup copy with the address', () => {
    sessionStorage.setItem('rallvo.signin.email', 'a@example.test');
    render(<CheckEmailPage />);
    expect(screen.getByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByText('a@example.test')).toBeInTheDocument();
    expect(screen.getByText(/It works once and expires in 15 minutes/)).toBeInTheDocument();
    expect(screen.getByText('Nothing arrived?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Use a different email' })).toHaveAttribute(
      'href',
      '/sign-in',
    );
  });

  it('still renders when no address is stored', () => {
    render(<CheckEmailPage />);
    expect(screen.getByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByText(/If that address can sign in/)).toBeInTheDocument();
  });

  it('keeps an empty status region mounted so announcements are read', () => {
    render(<CheckEmailPage />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('sends a new link', async () => {
    sessionStorage.setItem('rallvo.signin.email', 'a@example.test');
    fetchMock.mockResolvedValue({ ok: true, status: 202, json: async () => ({ status: 'sent' }) });
    render(<CheckEmailPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Send a new link' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ email: 'a@example.test' });
    expect(await screen.findByRole('status')).toHaveTextContent(/new link/i);
  });

  it.each([
    [429, /too many sign-in requests/i],
    [503, /couldn't send the email just now/i],
    [500, /something went wrong/i],
  ])('Resend shows an error and no "on its way" note on %i', async (status, text) => {
    sessionStorage.setItem('rallvo.signin.email', 'a@example.test');
    fetchMock.mockResolvedValue({ ok: false, status, json: async () => ({}) });
    render(<CheckEmailPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Send a new link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByText('A new link is on its way.')).not.toBeInTheDocument();
  });

  it('Resend shows an error on a network failure', async () => {
    sessionStorage.setItem('rallvo.signin.email', 'a@example.test');
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    render(<CheckEmailPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Send a new link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/something went wrong/i);
  });

  it('uses the Matted design: no lift, no bold, sand help panel, quiet button', () => {
    const { container } = render(<CheckEmailPage />);
    expect(container.querySelector('.font-bold')).toBeNull();
    expect(container.querySelector('.eyebrow')).toBeNull();
    expect(container.querySelector('.shadow-lift')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass(
      'font-home-display',
      'font-light',
    );
    expect(screen.getByText('Nothing arrived?').parentElement).toHaveClass('bg-sand');
    expect(screen.getByRole('button', { name: 'Send a new link' })).toHaveClass('border-ink');
  });
});

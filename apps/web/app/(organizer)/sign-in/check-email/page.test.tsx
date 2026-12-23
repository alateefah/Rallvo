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
});

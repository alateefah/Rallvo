import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';

const replace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));

import VerifyPage from './page';

const fetchMock = jest.fn();

function res(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

beforeEach(() => {
  replace.mockClear();
  fetchMock.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
  window.history.replaceState(null, '', '/sign-in/verify#token=raw-token_1');
});

describe('verify page', () => {
  it('reads the token from the hash, posts it once under StrictMode, clears the hash and redirects', async () => {
    fetchMock.mockResolvedValue(
      res(200, { organizer: { id: 'o1', name: 'P', email: 'p@example.test' } }),
    );
    render(
      <StrictMode>
        <VerifyPage />
      </StrictMode>,
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/outings'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/v1/auth/verify');
    expect(JSON.parse(init.body)).toEqual({ token: 'raw-token_1' });
    expect(window.location.hash).toBe('');
  });

  it('ignores a token in the query string', async () => {
    window.history.replaceState(null, '', '/sign-in/verify?token=leaky');
    render(<VerifyPage />);
    expect(await screen.findByText('This link has expired.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the name step on nameRequired and posts token plus name', async () => {
    fetchMock.mockResolvedValueOnce(res(200, { nameRequired: true }));
    render(<VerifyPage />);
    expect(await screen.findByRole('heading', { name: 'Welcome to Rallvo' })).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(
      res(200, { organizer: { id: 'o1', name: 'Priya', email: 'p@example.test' } }),
    );
    await userEvent.type(screen.getByLabelText('Your name'), 'Priya');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/outings'));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      token: 'raw-token_1',
      name: 'Priya',
    });
  });

  it('requires a name before posting', async () => {
    fetchMock.mockResolvedValueOnce(res(200, { nameRequired: true }));
    render(<VerifyPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/name/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows the expired message with a link back on 400', async () => {
    fetchMock.mockResolvedValue(res(400, { statusCode: 400, message: 'bad' }));
    render(<VerifyPage />);
    expect(await screen.findByText('This link has expired.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute(
      'href',
      '/sign-in',
    );
    expect(replace).not.toHaveBeenCalled();
  });

  it('keeps the heading exact and does not repeat the request in the paragraph', async () => {
    fetchMock.mockResolvedValue(res(400, { statusCode: 400, message: 'bad' }));
    render(<VerifyPage />);
    expect(
      await screen.findByRole('heading', { name: 'This link has expired.' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Links work once and last 15 minutes.')).toBeInTheDocument();
  });

  it('offers Try again after a network failure, reusing the same token', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(<VerifyPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/try again/i);
    fetchMock.mockResolvedValueOnce(res(200, { organizer: { id: 'o1' } }));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/outings'));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ token: 'raw-token_1' });
  });

  it('offers Try again after a 5xx', async () => {
    fetchMock.mockResolvedValueOnce(res(503, { statusCode: 503, message: 'down' }));
    render(<VerifyPage />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText('This link has expired.')).not.toBeInTheDocument();
  });

  it('shows the expired screen when the token expires during the name step', async () => {
    fetchMock.mockResolvedValueOnce(res(200, { nameRequired: true }));
    render(<VerifyPage />);
    await userEvent.type(await screen.findByLabelText('Your name'), 'Priya');
    fetchMock.mockResolvedValueOnce(res(400, { statusCode: 400, message: 'bad' }));
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('This link has expired.')).toBeInTheDocument();
  });

  it('keeps the name form and typed name on a network failure in the name step', async () => {
    fetchMock.mockResolvedValueOnce(res(200, { nameRequired: true }));
    render(<VerifyPage />);
    await userEvent.type(await screen.findByLabelText('Your name'), 'Priya');
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/try again/i);
    expect(screen.getByLabelText('Your name')).toHaveValue('Priya');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });

  it('links the name input to its error', async () => {
    fetchMock.mockResolvedValueOnce(res(200, { nameRequired: true }));
    render(<VerifyPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    const alert = await screen.findByRole('alert');
    expect(screen.getByLabelText('Your name')).toHaveAttribute('aria-describedby', alert.id);
  });

  it('name step uses the Matted card design with an svg check, not a glyph', async () => {
    fetchMock.mockResolvedValueOnce(res(200, { nameRequired: true }));
    const { container } = render(<VerifyPage />);
    await screen.findByLabelText('Your name');
    expect(container.querySelector('.font-bold')).toBeNull();
    expect(container.querySelector('.eyebrow')).toBeNull();
    expect(container.querySelectorAll('.shadow-lift')).toHaveLength(1);
    expect(container.querySelector('svg')).not.toBeNull();
    expect(container.textContent).not.toContain('✓');
    expect(screen.getByText('Email confirmed')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass(
      'font-home-display',
      'font-light',
    );
  });

  it('expired and error states are plain with the display title', async () => {
    window.history.replaceState(null, '', '/sign-in/verify');
    const { container } = render(<VerifyPage />);
    const h = await screen.findByRole('heading', { name: 'This link has expired.' });
    expect(h).toHaveClass('font-home-display', 'font-light');
    expect(container.querySelector('.font-bold')).toBeNull();
    expect(container.querySelector('.shadow-lift')).toBeNull();
  });

  it('error state is plain: notice and Try again, no lift', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const { container } = render(<VerifyPage />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveClass('bg-coral-tint');
    expect(screen.getByRole('button', { name: 'Try again' })).toHaveAttribute('type', 'button');
    expect(container.querySelector('.font-bold')).toBeNull();
    expect(container.querySelector('.shadow-lift')).toBeNull();
  });
});

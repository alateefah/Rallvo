import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

import SignInPage from './page';

const fetchMock = jest.fn();
beforeEach(() => {
  push.mockClear();
  sessionStorage.clear();
  fetchMock.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
});

async function submit(email: string) {
  const user = userEvent.setup();
  render(<SignInPage />);
  await user.type(screen.getByLabelText('Email'), email);
  await user.click(screen.getByRole('button', { name: 'Email me a sign-in link' }));
}

describe('sign-in page', () => {
  it('has the mockup copy and a visible label', () => {
    render(<SignInPage />);
    expect(screen.getByRole('heading', { name: 'Sign in to plan an outing' })).toBeInTheDocument();
    expect(screen.queryByText('For organizers')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'hello@rallvo.com' })).toBeInTheDocument();
  });

  it('rejects a malformed email on the client without calling the API', async () => {
    await submit('not-an-email');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/valid email/i);
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-describedby', alert.id);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it('posts the email and goes to check-email on 202', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 202, json: async () => ({ status: 'sent' }) });
    await submit('a@example.test');
    await waitFor(() => expect(push).toHaveBeenCalledWith('/sign-in/check-email'));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/v1/auth/sign-in');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ email: 'a@example.test' });
    expect(sessionStorage.getItem('rallvo.signin.email')).toBe('a@example.test');
  });

  it.each([
    [429, /too many sign-in requests/i],
    [503, /couldn't send the email just now/i],
    [400, /something went wrong/i],
    [500, /something went wrong/i],
  ])('stays on the page with an inline error when the API answers %i', async (status, text) => {
    fetchMock.mockResolvedValue({
      ok: false,
      status,
      json: async () => ({ statusCode: status, message: 'nope' }),
    });
    await submit('a@example.test');
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(push).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('rallvo.signin.email')).toBeNull();
    expect(screen.getByRole('button', { name: 'Email me a sign-in link' })).toBeEnabled();
  });

  it('shows an inline alert on a network failure and does not navigate', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await submit('a@example.test');
    expect(await screen.findByRole('alert')).toHaveTextContent(/something went wrong/i);
    expect(push).not.toHaveBeenCalled();
  });

  it('disables the button while pending', async () => {
    let resolve!: (v: unknown) => void;
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)));
    await submit('a@example.test');
    expect(screen.getByRole('button', { name: /sending/i })).toBeDisabled();
    resolve({ ok: true, status: 202, json: async () => ({ status: 'sent' }) });
    await waitFor(() => expect(push).toHaveBeenCalled());
  });

  it('uses the Matted card design: one lifted card, light display title, no bold or eyebrow', () => {
    const { container } = render(<SignInPage />);
    expect(container.querySelector('.font-bold')).toBeNull();
    expect(container.querySelector('.eyebrow')).toBeNull();
    expect(container.querySelectorAll('.shadow-lift')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass(
      'font-home-display',
      'font-light',
    );
  });
});

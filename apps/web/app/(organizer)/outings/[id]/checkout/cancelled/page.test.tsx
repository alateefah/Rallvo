import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn() }),
  useParams: () => ({ id: 'out-1' }),
}));

import CancelledPage from './page';

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 204, json: async () => undefined });
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('checkout cancelled page', () => {
  it('calls the cancel endpoint exactly once, even under StrictMode', async () => {
    render(
      <StrictMode>
        <CancelledPage />
      </StrictMode>,
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/v1/outings/out-1/checkout/cancel');
    expect(init.method).toBe('POST');
  });

  it('has the mockup copy and a link back', async () => {
    render(<CancelledPage />);
    expect(screen.getByRole('heading', { name: 'Payment cancelled' })).toBeInTheDocument();
    expect(
      screen.getByText(
        "You weren't charged. Your outing is saved as a draft, and you can pay whenever you're ready.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to my outing' })).toHaveAttribute(
      'href',
      '/outings/out-1',
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  });
});

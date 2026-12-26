import { render, screen } from '@testing-library/react';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { NOW } from '@/testing/coordination';
import { formatClock } from '@/lib/whereabouts';
import { ConnectionBanner } from './connection-banner';

describe('ConnectionBanner', () => {
  it('shows nothing while online and connected', () => {
    const { container } = render(<ConnectionBanner offline={false} connected lastUpdated={NOW} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('offline: "You\'re offline. Last updated 10:02."', () => {
    render(<ConnectionBanner offline connected={false} lastUpdated={NOW} />);
    const banner = screen.getByRole('status');
    expect(banner).toHaveTextContent(`You're offline. Last updated ${formatClock(NOW)}.`);
    expect(banner.textContent).not.toMatch(BANNED_COPY);
  });

  it('disconnected: the Phase 3 text', () => {
    render(<ConnectionBanner offline={false} connected={false} lastUpdated={NOW} />);
    expect(screen.getByRole('status')).toHaveTextContent(
      `No connection. Last updated ${formatClock(NOW)}.`,
    );
  });

  it('before the first read there is no "Last updated"', () => {
    render(<ConnectionBanner offline={false} connected={false} lastUpdated={null} />);
    expect(screen.getByRole('status').textContent?.trim()).toBe('No connection.');
  });
});

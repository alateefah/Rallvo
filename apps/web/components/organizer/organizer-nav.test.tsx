import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const replace = jest.fn();
let pathname = '/outings';
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => pathname,
}));
const apiFetch = jest.fn();
jest.mock('@/lib/api', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }));
const useMe = jest.fn();
jest.mock('@/lib/use-me', () => ({ useMe: () => useMe() }));

import { OrganizerNav } from './organizer-nav';

beforeEach(() => {
  replace.mockClear();
  apiFetch.mockReset();
  apiFetch.mockResolvedValue({});
  pathname = '/outings';
  useMe.mockReturnValue({
    organizer: { id: 'o', name: 'Priya', email: 'p@example.test' },
    loading: false,
  });
});

describe('OrganizerNav', () => {
  it('is pinned to the top while scrolling', () => {
    const { container } = render(<OrganizerNav />);
    expect(container.firstElementChild).toHaveClass('sticky', 'top-0', 'z-40');
  });

  it('shows My outings, the name and Sign out on a cream bar with a hairline', () => {
    const { container } = render(<OrganizerNav />);
    expect(screen.getByRole('link', { name: 'My outings' })).toHaveAttribute('href', '/outings');
    expect(screen.getByText('Priya')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Rallvo home' })).toHaveAttribute('href', '/');
    const bar = container.firstElementChild as HTMLElement;
    expect(bar).toHaveClass('border-b', 'border-rule', 'bg-cream');
  });

  it('keeps the links on one line and lets only the name shrink', () => {
    render(<OrganizerNav />);
    for (const el of [
      screen.getByRole('link', { name: 'My outings' }),
      screen.getByRole('button', { name: 'Sign out' }),
    ]) {
      expect(el).toHaveClass('whitespace-nowrap', 'shrink-0');
    }
    expect(screen.getByText('Priya')).toHaveClass('min-w-0', 'flex-initial', 'truncate');
    expect(screen.getByRole('link', { name: 'Rallvo home' })).toHaveClass('shrink-0');
    expect(screen.getByRole('link', { name: 'My outings' }).parentElement).toHaveClass(
      'min-w-0',
      'flex-1',
      'justify-end',
      'ml-4',
    );
  });

  it('marks My outings current only on exactly /outings', () => {
    const { unmount } = render(<OrganizerNav />);
    expect(screen.getByRole('link', { name: 'My outings' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    unmount();
    pathname = '/outings/abc';
    render(<OrganizerNav />);
    expect(screen.getByRole('link', { name: 'My outings' })).not.toHaveAttribute('aria-current');
  });

  it('Sign out posts then goes to /sign-in', async () => {
    render(<OrganizerNav />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
    expect(apiFetch).toHaveBeenCalledWith('/auth/sign-out', { method: 'POST' });
  });

  it('Sign out still leaves when the call rejects', async () => {
    apiFetch.mockRejectedValue(new Error('down'));
    render(<OrganizerNav />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
  });

  it('still shows My outings and Sign out with no organizer', () => {
    useMe.mockReturnValue({ organizer: null, loading: false });
    render(<OrganizerNav />);
    expect(screen.getByRole('link', { name: 'My outings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });
});

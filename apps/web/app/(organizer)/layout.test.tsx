import { render, screen, within } from '@testing-library/react';

const notFoundMock = jest.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});
jest.mock('next/navigation', () => ({ notFound: () => notFoundMock() }));
let requestHost: string | null = 'staging.rallvo.com';
jest.mock('next/headers', () => ({
  headers: async () => new Headers(requestHost ? { host: requestHost } : {}),
}));

import OrganizerLayout, { dynamic } from './layout';

const env = process.env as Record<string, string | undefined>;

beforeEach(() => {
  notFoundMock.mockClear();
  delete env.ORGANIZER_APP_ENABLED;
  delete env.VERCEL_ENV;
  delete env.NEXT_PUBLIC_APP_URL;
  requestHost = 'staging.rallvo.com';
});

describe('organizer layout', () => {
  it('is marked force-dynamic', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('reads the flag on every call, not once at import time', async () => {
    env.ORGANIZER_APP_ENABLED = 'true';
    await expect(OrganizerLayout({ children: <p>inner</p> })).resolves.toBeTruthy();
    env.ORGANIZER_APP_ENABLED = 'false';
    await expect(OrganizerLayout({ children: <p>inner</p> })).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('calls notFound() when the flag is off', async () => {
    await expect(OrganizerLayout({ children: <p>inner</p> })).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFoundMock).toHaveBeenCalled();
  });

  it('calls notFound() when the flag is anything but "true"', async () => {
    env.ORGANIZER_APP_ENABLED = '1';
    await expect(OrganizerLayout({ children: <p>inner</p> })).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('shows a link to staging on a Vercel preview on its own address, without children', async () => {
    env.ORGANIZER_APP_ENABLED = 'true';
    env.VERCEL_ENV = 'preview';
    env.NEXT_PUBLIC_APP_URL = 'https://staging.rallvo.com';
    requestHost = 'rallvo-git-feature-x.vercel.app';
    render(await OrganizerLayout({ children: <form aria-label="sign-in form" /> }));
    expect(screen.getByRole('link', { name: /staging\.rallvo\.com/ })).toHaveAttribute(
      'href',
      'https://staging.rallvo.com',
    );
    expect(
      within(screen.getByRole('navigation', { name: 'Site' })).getByRole('link', {
        name: 'Rallvo home',
      }),
    ).toHaveAttribute('href', '/');
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
    expect(screen.queryByText(/Pool photograph/)).toBeNull();
  });

  it('renders children on staging served as a Vercel preview on its configured address', async () => {
    env.ORGANIZER_APP_ENABLED = 'true';
    env.VERCEL_ENV = 'preview';
    env.NEXT_PUBLIC_APP_URL = 'https://staging.rallvo.com';
    requestHost = 'staging.rallvo.com';
    render(await OrganizerLayout({ children: <p>inner</p> }));
    expect(screen.getByText('inner')).toBeInTheDocument();
    expect(screen.queryByText(/isn.t available on previews/)).not.toBeInTheDocument();
  });

  it('renders children when the flag is on', async () => {
    env.ORGANIZER_APP_ENABLED = 'true';
    render(await OrganizerLayout({ children: <p>inner</p> }));
    expect(screen.getByText('inner')).toBeInTheDocument();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.queryByText('Rallvo')).not.toBeInTheDocument();
  });

  it('wraps in the home fonts on cream', async () => {
    env.ORGANIZER_APP_ENABLED = 'true';
    const { container } = render(await OrganizerLayout({ children: <p>inner</p> }));
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper).toHaveClass('font-home-sans', 'bg-cream');
  });
});

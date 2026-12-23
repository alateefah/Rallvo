import { render, screen } from '@testing-library/react';

const notFoundMock = jest.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});
jest.mock('next/navigation', () => ({ notFound: () => notFoundMock() }));

import OrganizerLayout, { dynamic } from './layout';

const env = process.env as Record<string, string | undefined>;

beforeEach(() => {
  notFoundMock.mockClear();
  delete env.ORGANIZER_APP_ENABLED;
  delete env.VERCEL_ENV;
});

describe('organizer layout', () => {
  it('is marked force-dynamic', () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('reads the flag on every call, not once at import time', () => {
    env.ORGANIZER_APP_ENABLED = 'true';
    expect(() => OrganizerLayout({ children: <p>inner</p> })).not.toThrow();
    env.ORGANIZER_APP_ENABLED = 'false';
    expect(() => OrganizerLayout({ children: <p>inner</p> })).toThrow('NEXT_NOT_FOUND');
  });

  it('calls notFound() when the flag is off', () => {
    expect(() => OrganizerLayout({ children: <p>inner</p> })).toThrow('NEXT_NOT_FOUND');
    expect(notFoundMock).toHaveBeenCalled();
  });

  it('calls notFound() when the flag is anything but "true"', () => {
    env.ORGANIZER_APP_ENABLED = '1';
    expect(() => OrganizerLayout({ children: <p>inner</p> })).toThrow('NEXT_NOT_FOUND');
  });

  it('shows a link to staging on a Vercel preview, without children', () => {
    env.ORGANIZER_APP_ENABLED = 'true';
    env.VERCEL_ENV = 'preview';
    render(OrganizerLayout({ children: <form aria-label="sign-in form" /> }));
    expect(screen.getByRole('link', { name: /staging\.rallvo\.com/ })).toHaveAttribute(
      'href',
      'https://staging.rallvo.com',
    );
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it('renders children when the flag is on', () => {
    env.ORGANIZER_APP_ENABLED = 'true';
    render(OrganizerLayout({ children: <p>inner</p> }));
    expect(screen.getByText('inner')).toBeInTheDocument();
    expect(screen.getByText('Rallvo')).toBeInTheDocument();
  });
});

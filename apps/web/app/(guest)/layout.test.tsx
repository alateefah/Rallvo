import { render, screen } from '@testing-library/react';

const notFoundMock = jest.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});
jest.mock('next/navigation', () => ({ notFound: () => notFoundMock() }));
let requestHost = 'staging.rallvo.com';
jest.mock('next/headers', () => ({
  headers: async () => new Headers({ host: requestHost }),
}));

import GuestLayout, { dynamic } from './layout';
import { metadata as joinMetadata } from './join/page';
import { generateMetadata as groupMetadata } from './g/[outingId]/page';

const env = process.env as Record<string, string | undefined>;
beforeEach(() => {
  delete env.ORGANIZER_APP_ENABLED;
  delete env.VERCEL_ENV;
  delete env.NEXT_PUBLIC_APP_URL;
  requestHost = 'staging.rallvo.com';
});

describe('guest layout', () => {
  it('is force-dynamic and 404s when the flag is off', async () => {
    expect(dynamic).toBe('force-dynamic');
    await expect(GuestLayout({ children: <p>inner</p> })).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('renders the page between the site header and footer, without organizer links', async () => {
    env.ORGANIZER_APP_ENABLED = 'true';
    render(await GuestLayout({ children: <p>inner</p> }));
    expect(screen.getByRole('main')).toHaveTextContent('inner');
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'My outings' })).toBeNull();
    expect(screen.queryByText(/Pool photograph/)).toBeNull();
  });

  it('shows guest copy on a preview host, with no link and no children', async () => {
    env.ORGANIZER_APP_ENABLED = 'true';
    env.VERCEL_ENV = 'preview';
    env.NEXT_PUBLIC_APP_URL = 'https://staging.rallvo.com';
    requestHost = 'rallvo-git-feature-x.vercel.app';
    render(await GuestLayout({ children: <p>inner</p> }));
    expect(
      screen.getByRole('heading', { level: 1, name: "Invites don't work on previews" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Open the invite link on the staging site, or ask the organizer for a link to it.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('inner')).toBeNull();
    expect(screen.queryByText(/Sign-in/)).toBeNull();
    expect(screen.queryByRole('link', { name: /staging\.rallvo\.com/ })).toBeNull();
  });

  it('titles both guest pages "Rallvo", and links the outing manifest', async () => {
    expect(joinMetadata).toEqual({ title: { absolute: 'Rallvo' } });
    const id = '0b7e6f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
    expect(await groupMetadata({ params: Promise.resolve({ outingId: id }) })).toEqual({
      title: { absolute: 'Rallvo' },
      manifest: `/g/${id}/manifest.webmanifest`,
    });
    expect(
      (await groupMetadata({ params: Promise.resolve({ outingId: 'nope' }) })).manifest,
    ).toBeUndefined();
  });
});

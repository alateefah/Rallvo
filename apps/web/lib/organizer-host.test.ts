import { organizerHostAllowed } from './organizer-host';

const APP = 'https://staging.rallvo.com';

describe('organizerHostAllowed', () => {
  it('allows any host outside a Vercel preview (production, local)', () => {
    expect(organizerHostAllowed('rallvo.com', 'https://rallvo.com', 'production')).toBe(true);
    expect(organizerHostAllowed('localhost:3100', undefined, undefined)).toBe(true);
  });

  it('allows a preview build reached on the configured app address (staging on Vercel Hobby)', () => {
    expect(organizerHostAllowed('staging.rallvo.com', APP, 'preview')).toBe(true);
    expect(organizerHostAllowed('Staging.Rallvo.com', APP, 'preview')).toBe(true);
  });

  it('blocks a preview build on its own vercel.app address', () => {
    expect(organizerHostAllowed('rallvo-git-feature-x.vercel.app', APP, 'preview')).toBe(false);
  });

  it('blocks a preview when the app address or the host is missing or invalid', () => {
    expect(organizerHostAllowed('staging.rallvo.com', undefined, 'preview')).toBe(false);
    expect(organizerHostAllowed(null, APP, 'preview')).toBe(false);
    expect(organizerHostAllowed('staging.rallvo.com', 'not a url', 'preview')).toBe(false);
  });
});

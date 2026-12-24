import { render, screen } from '@testing-library/react';
import PrivacyPage from './privacy/page';
import TermsPage from './terms/page';
import sitemap from './sitemap';

const BANNED = /\b(safe|safely|tracked|tracking|guaranteed|found|monitor|monitoring)\b/i;

describe.each([
  ['privacy', PrivacyPage],
  ['terms', TermsPage],
])('%s page', (_name, Page) => {
  it('renders an h1', () => {
    render(<Page />);
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('every "On this page" link targets an existing id', () => {
    const { container } = render(<Page />);
    const links = Array.from(container.querySelectorAll('nav[aria-label="On this page"] a'));
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      const id = link.getAttribute('href')?.replace('#', '') ?? '';
      expect(container.querySelector(`[id="${id}"]`)).not.toBeNull();
    }
  });

  it('uses no banned word', () => {
    const { container } = render(<Page />);
    expect(container.textContent).not.toMatch(BANNED);
  });

  it('links back home and to the contact email', () => {
    render(<Page />);
    expect(screen.getByRole('link', { name: /Back to home/ })).toHaveAttribute('href', '/');
    expect(screen.getAllByRole('link', { name: 'hello@rallvo.com' }).length).toBeGreaterThan(0);
  });
});

describe('Privacy content', () => {
  it('describes only what is live', () => {
    const { container } = render(<PrivacyPage />);
    expect(container.textContent).not.toMatch(/Stripe|organizer account|outing details/i);
  });
});

describe('sitemap', () => {
  it('includes /privacy and /terms', () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls.some((u) => u.endsWith('/privacy'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/terms'))).toBe(true);
    for (const entry of sitemap().filter((e) => /\/(privacy|terms)$/.test(e.url))) {
      expect(entry).toMatchObject({ changeFrequency: 'yearly', priority: 0.3 });
    }
  });
});

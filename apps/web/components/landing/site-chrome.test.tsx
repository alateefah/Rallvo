import { render, screen, within } from '@testing-library/react';
import { SiteFooter } from './site-footer';
import { SiteNav } from './site-nav';

describe('SiteFooter', () => {
  it("default footer renders today's markup", () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-06-01'));
    const { container } = render(<SiteFooter />);
    jest.useRealTimers();
    expect(container.innerHTML).toMatchSnapshot();
  });
  it('default footer is unchanged: tagline shown', () => {
    render(<SiteFooter />);
    expect(screen.getByText('Better experiences, together.')).toBeInTheDocument();
  });
  it('dark footer drops the tagline and keeps the links and copyright', () => {
    render(<SiteFooter tone="dark" />);
    expect(screen.queryByText('Better experiences, together.')).toBeNull();
    for (const name of ['Privacy', 'Terms', 'hello@rallvo.com'])
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    expect(screen.getByText(/© \d{4} Rallvo\. All rights reserved\./)).toBeInTheDocument();
  });
});

describe('SiteNav', () => {
  it("default nav renders today's markup", () => {
    const { container } = render(<SiteNav />);
    expect(container.innerHTML).toMatchSnapshot();
  });
  it('dark nav keeps the four links and Try the demo, on ink with a hairline', () => {
    const { container } = render(<SiteNav tone="dark" />);
    const bar = container.firstElementChild as HTMLElement;
    expect(bar.className).toContain('bg-ink');
    expect(bar.className).toContain('border-ink-rule');
    expect(bar).toContainElement(screen.getByRole('navigation', { name: 'Site' }));
    for (const name of [
      'How it works',
      'Families',
      'Resorts & attractions',
      'Pricing',
      'Try the demo',
    ])
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
  });
});

describe('dark tone focus ring', () => {
  it('every link in the dark nav and footer has the coral-light focus outline', () => {
    const { container } = render(
      <>
        <SiteNav tone="dark" />
        <SiteFooter tone="dark" />
      </>,
    );
    const links = within(container).getAllByRole('link');
    expect(links.length).toBeGreaterThanOrEqual(10);
    for (const link of links) expect(link.className).toContain('focus-visible:outline-coral-light');
  });
});

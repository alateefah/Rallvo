import { render, screen, within } from '@testing-library/react';
import { Brand } from '@/components/brand';
import { PHOTO_CREDIT } from './photo-credit';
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
  it('home footer drops the tagline and keeps the links and copyright', () => {
    render(<SiteFooter tone="home" />);
    expect(screen.queryByText('Better experiences, together.')).toBeNull();
    for (const name of ['Privacy', 'Terms', 'hello@rallvo.com'])
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    expect(screen.getByText(/© \d{4} Rallvo\. All rights reserved\./)).toBeInTheDocument();
  });
  it('home footer shows the photo credit with its two links', () => {
    render(<SiteFooter tone="home" />);
    const credit = screen.getByText(/Pool photograph/);
    expect(credit.textContent).toBe(
      'Pool photograph: \u201CSwimming Pool in a hotel in Tamil Nadu 03\u201D by Kritzolina, CC BY-SA 4.0, resized and colour-treated, via Wikimedia Commons',
    );
    expect(
      screen.getByRole('link', { name: '\u201CSwimming Pool in a hotel in Tamil Nadu 03\u201D' }),
    ).toHaveAttribute('href', PHOTO_CREDIT.fileUrl);
    expect(screen.getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute(
      'href',
      PHOTO_CREDIT.licenceUrl,
    );
  });
  it('home footer without the photo credit keeps the links and the copyright line', () => {
    render(<SiteFooter tone="home" photoCredit={false} />);
    expect(screen.queryByText(/Pool photograph/)).toBeNull();
    for (const name of ['Privacy', 'Terms', 'hello@rallvo.com'])
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    expect(screen.getByText(/© \d{4} Rallvo\. All rights reserved\./)).toBeInTheDocument();
  });
  it('default footer has no photo credit', () => {
    render(<SiteFooter />);
    expect(screen.queryByText(/Pool photograph/)).toBeNull();
  });
});

describe('SiteNav', () => {
  it("default nav renders today's markup", () => {
    const { container } = render(<SiteNav />);
    expect(container.innerHTML).toMatchSnapshot();
  });
  it('home nav keeps the four links and Try the demo, on cream with a hairline', () => {
    const { container } = render(<SiteNav tone="home" />);
    const bar = container.firstElementChild as HTMLElement;
    expect(bar.className).toContain('bg-cream');
    expect(bar.className).toContain('border-rule');
    expect(bar.className).not.toContain('bg-ink');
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

describe('SiteNav on /demo', () => {
  it('home nav on the homepage keeps same-page section links and a quiet demo button', () => {
    render(<SiteNav tone="home" />);
    expect(screen.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '#pricing');
    const demo = screen.getByRole('link', { name: 'Try the demo' });
    expect(demo).not.toHaveAttribute('aria-current');
    expect(demo).toHaveClass('bg-transparent');
  });
  it('current="demo" points section links at the homepage and marks the demo link current', () => {
    render(<SiteNav tone="home" current="demo" />);
    expect(screen.getByRole('link', { name: 'How it works' })).toHaveAttribute('href', '/#how');
    expect(screen.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/#pricing');
    const demo = screen.getByRole('link', { name: 'Try the demo' });
    expect(demo).toHaveAttribute('aria-current', 'page');
    expect(demo).toHaveClass('bg-ink', 'text-cream');
    expect(demo).not.toHaveClass('bg-transparent');
    expect(demo.className).toContain('focus-visible:outline-coral-ink');
  });
});

describe('SiteNav homeLinks', () => {
  it('points section links at the homepage with no aria-current', () => {
    render(<SiteNav tone="home" homeLinks />);
    expect(screen.getByRole('link', { name: 'How it works' })).toHaveAttribute('href', '/#how');
    expect(screen.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/#pricing');
    const demo = screen.getByRole('link', { name: 'Try the demo' });
    expect(demo).not.toHaveAttribute('aria-current');
    expect(demo).toHaveClass('bg-transparent');
  });
});

describe('home tone', () => {
  it('every link in the home nav and footer has the coral-ink focus outline', () => {
    const { container } = render(
      <>
        <SiteNav tone="home" />
        <SiteFooter tone="home" />
      </>,
    );
    const links = within(container).getAllByRole('link');
    expect(links.length).toBeGreaterThanOrEqual(10);
    for (const link of links) expect(link.className).toContain('focus-visible:outline-coral-ink');
  });
  it('home nav and footer use no bold weight', () => {
    const { container } = render(
      <>
        <SiteNav tone="home" />
        <SiteFooter tone="home" />
      </>,
    );
    expect(container.querySelector('.font-bold, .font-semibold')).toBeNull();
  });
  it('Brand keeps font-bold by default', () => {
    const { container } = render(<Brand />);
    expect(container.querySelector('.font-bold')).not.toBeNull();
  });
});

describe('SiteNav sticky', () => {
  it.each([
    ['home', <SiteNav key="a" tone="home" />],
    ['home on the demo', <SiteNav key="b" tone="home" current="demo" />],
    ['home with homeLinks', <SiteNav key="c" tone="home" homeLinks />],
  ])('%s bar is pinned to the top', (_n, el) => {
    const { container } = render(el);
    expect(container.firstElementChild).toHaveClass('sticky', 'top-0', 'z-40', 'bg-cream');
  });
  it('default tone is not sticky', () => {
    const { container } = render(<SiteNav />);
    expect(container.firstElementChild).not.toHaveClass('sticky');
  });
});

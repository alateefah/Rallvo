import { render, screen, within } from '@testing-library/react';
import DemoPage, { metadata, viewport } from './page';
import config from '../../tailwind.config';

jest.mock('react-dom', () => ({
  ...jest.requireActual('react-dom'),
  preload: jest.fn(),
}));
jest.mock('@/components/demo-player', () => ({
  DemoPlayer: () => <div data-testid="player-stub" />,
}));

describe('DemoPage', () => {
  it('wraps the demo in the homepage fonts and chrome', () => {
    render(<DemoPage />);
    const wrapper = screen.getByTestId('demo');
    expect(wrapper).toHaveClass('font-home-sans', 'bg-cream');
    expect(
      within(screen.getByRole('navigation', { name: 'Site' })).getByRole('link', {
        name: 'Rallvo home',
      }),
    ).toHaveAttribute('href', '/');
    expect(screen.queryByRole('link', { name: 'Back to Rallvo' })).toBeNull();
    expect(screen.getByTestId('player-stub')).toBeInTheDocument();
    expect(viewport.themeColor).toBe('#FBFAF6');
    expect(metadata.title).toBe('How Rallvo works');
  });

  it('uses the homepage site nav, with the section links pointing back to the homepage', () => {
    render(<DemoPage />);
    const nav = screen.getByRole('navigation', { name: 'Site' });
    const hrefs: Record<string, string> = {
      'How it works': '/#how',
      Families: '/#families',
      'Resorts & attractions': '/#partners',
      Pricing: '/#pricing',
    };
    for (const [name, href] of Object.entries(hrefs))
      expect(within(nav).getByRole('link', { name })).toHaveAttribute('href', href);
    const demo = within(nav).getByRole('link', { name: 'Try the demo' });
    expect(demo).toHaveAttribute('aria-current', 'page');
    expect(demo).toHaveClass('bg-ink', 'text-cream');
  });

  it('ends with the homepage footer, without the photo credit', () => {
    render(<DemoPage />);
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
    expect(screen.queryByText(/Pool photograph/)).toBeNull();
  });

  it('defines the on-ink-soft token', () => {
    const colors = config.theme?.extend?.colors as unknown as Record<string, string>;
    expect(colors['on-ink-soft']).toBe('#B9C8C2');
  });
});

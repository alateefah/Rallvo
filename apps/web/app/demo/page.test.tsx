import { render, screen } from '@testing-library/react';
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
    expect(screen.getByRole('link', { name: 'Rallvo home' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Back to Rallvo' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Back to Rallvo' })).toHaveClass('min-h-11');
    expect(screen.getByTestId('player-stub')).toBeInTheDocument();
    expect(viewport.themeColor).toBe('#FBFAF6');
    expect(metadata.title).toBe('How Rallvo works');
  });

  it('defines the on-ink-soft token', () => {
    const colors = config.theme?.extend?.colors as unknown as Record<string, string>;
    expect(colors['on-ink-soft']).toBe('#B9C8C2');
  });
});

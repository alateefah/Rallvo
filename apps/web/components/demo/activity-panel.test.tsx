import { render, screen, within } from '@testing-library/react';
import type { TimelineEntry } from '@/lib/demo/engine';
import { ActivityPanel } from './activity-panel';

const timeline: TimelineEntry[] = [
  {
    id: 'a',
    clock: '2:10 pm',
    text: 'Aunt Maya can see Mia, by the steps',
    quote: "I'm on the bench",
    tone: 'with',
  },
  { id: 'b', clock: '', text: 'Earlier: water park', quote: null, tone: 'none' },
  { id: 'c', clock: '1:00 pm', text: 'Priya: I’m in', quote: null, tone: 'seen' },
];

describe('ActivityPanel', () => {
  it('is the ink band with the timeline list', () => {
    render(<ActivityPanel timeline={timeline} />);
    expect(screen.getByTestId('activity')).toHaveClass('bg-ink');
    expect(screen.getByRole('heading', { name: 'Activity' })).toBeInTheDocument();
    expect(screen.getByTestId('timeline')).toBeInTheDocument();
  });

  it('shows the clock, the text and the quote on its own element', () => {
    render(<ActivityPanel timeline={timeline} />);
    const clocks = screen.getAllByTestId('activity-clock');
    expect(clocks).toHaveLength(2);
    expect(clocks[0]).toHaveTextContent('2:10 pm');
    expect(clocks[0]).toHaveClass('font-home-mono');
    const item = within(screen.getByTestId('timeline')).getAllByRole('listitem')[0]!;
    expect(item).toHaveTextContent('Aunt Maya can see Mia, by the steps');
    const quote = screen.getByText("“I'm on the bench”");
    expect(quote.tagName).toBe('P');
    expect(item).toContainElement(quote);
  });

  it('renders the divider in sentence case, with no dots', () => {
    const { container } = render(<ActivityPanel timeline={timeline} />);
    const divider = screen.getByText('Earlier: water park');
    expect(divider.closest('li')).not.toHaveClass('border-t');
    expect(container.querySelector('.uppercase')).toBeNull();
    expect(container.querySelector('.rounded-full')).toBeNull();
  });
});

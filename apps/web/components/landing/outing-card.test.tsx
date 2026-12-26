import { render, screen, within } from '@testing-library/react';
import { OutingCard } from './outing-card';

describe('OutingCard', () => {
  it('is exposed to assistive technology as a labelled region with a list', () => {
    render(<OutingCard />);
    const region = screen.getByRole('region', { name: 'Example outing (fictional)' });
    expect(region.closest('[aria-hidden="true"]')).toBeNull();
    expect(within(region).getAllByRole('listitem')).toHaveLength(3);
  });

  it('shows the heading line, and no note under the card', () => {
    render(<OutingCard />);
    expect(screen.getByText('Palm Cove, Saturday')).toBeInTheDocument();
    expect(screen.getByText('5 adults in this outing')).toBeInTheDocument();
    expect(screen.queryByText(/A fictional outing/)).toBeNull();
  });

  it('uses one stacked row layout at every width', () => {
    const { container } = render(<OutingCard />);
    expect(container.innerHTML).not.toMatch(/md:grid-cols-/);
  });

  it.each([
    ['Mia', 'With you, at the pool deck', 'Shared by you', '2 min ago'],
    ['Theo', 'With Aunt Maya, at the snack bar', 'Shared by Aunt Maya', '6 min ago'],
    ['Ellie', 'Was with Uncle Daniel, at the wave pool', 'Shared by Uncle Daniel', '40 min ago'],
  ])('row %s says who has them, who shared it and how long ago', (child, status, shared, age) => {
    render(<OutingCard />);
    const row = screen.getAllByRole('listitem').find((li) => li.textContent?.startsWith(child))!;
    for (const text of [status, shared, age])
      expect(within(row).getByText(text)).toBeInTheDocument();
  });

  it("Ellie's older update shows only its time, in the neutral tone, with no warning styling", () => {
    const { container } = render(<OutingCard />);
    const tag = screen.getByText('40 min ago');
    expect(tag).toHaveClass('bg-mist', 'text-slate');
    expect(tag.closest('li')!.className).not.toContain('border-dashed');
    expect(tag.querySelector('svg')).toBeNull();
    expect(container.innerHTML).not.toMatch(/out of date|stale|dashed/i);
  });

  it('the recent age tags are teal', () => {
    render(<OutingCard />);
    for (const age of ['2 min ago', '6 min ago']) {
      const tag = screen.getByText(age);
      expect(tag).toHaveClass('text-teal-deep');
      expect(tag).toHaveClass('bg-teal-tint');
    }
  });

  it('sets the heading in Sentient light with a hairline ink rule, no coral', () => {
    const { container } = render(<OutingCard />);
    const title = screen.getByText('Palm Cove, Saturday');
    expect(title).toHaveClass('font-home-display', 'font-light');
    expect(title.parentElement).toHaveClass('border-b', 'border-ink');
    expect(container.innerHTML).not.toContain('border-coral');
  });
});

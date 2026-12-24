import { render, screen, within } from '@testing-library/react';
import { DaySheet } from './day-sheet';

describe('DaySheet', () => {
  it('is exposed to assistive technology as a labelled region with a list', () => {
    render(<DaySheet />);
    const region = screen.getByRole('region', { name: 'Example outing (fictional)' });
    expect(region.closest('[aria-hidden="true"]')).toBeNull();
    expect(within(region).getAllByRole('listitem')).toHaveLength(3);
  });

  it('shows the heading line and the note', () => {
    render(<DaySheet />);
    expect(screen.getByText('Palm Cove, Saturday')).toBeInTheDocument();
    expect(screen.getByText('5 adults in this outing')).toBeInTheDocument();
    expect(
      screen.getByText('A fictional outing. Every line is what an adult shared, with its age.'),
    ).toBeInTheDocument();
  });

  it.each([
    ['Mia', 'With you, at the pool deck', 'Shared by you', '2 min ago'],
    ['Theo', 'With Aunt Maya, at the snack bar', 'Shared by Aunt Maya', '6 min ago'],
    [
      'Ellie',
      'Was with Uncle Daniel, at the wave pool',
      'Shared by Uncle Daniel',
      'Out of date · 40 min ago',
    ],
  ])('row %s says who has them, who shared it and how long ago', (child, status, shared, age) => {
    render(<DaySheet />);
    const row = screen.getAllByRole('listitem').find((li) => li.textContent?.startsWith(child))!;
    for (const text of [status, shared, age])
      expect(within(row).getByText(text)).toBeInTheDocument();
  });

  it('only Ellie is out of date, with a hidden clock icon and a dashed tag', () => {
    render(<DaySheet />);
    const stale = screen.getByText('Out of date · 40 min ago');
    const tag = stale.closest('[class*="border-dashed"]');
    expect(tag).not.toBeNull();
    expect(tag!.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getAllByText(/Out of date/)).toHaveLength(1);
  });
});

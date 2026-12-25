import { render, screen } from '@testing-library/react';
import type { ChildCard, PersonCard } from '@/lib/demo/engine';
import { ChildrenCard } from './children-card';

const mia: ChildCard = {
  id: 'mia',
  name: 'Mia',
  age: 6,
  badge: 'With you and Aunt Maya',
  tone: 'with',
  report: 'Aunt Maya is with her, by the steps',
  reportAge: 'just now',
  askForUpdate: false,
};
const ellie: ChildCard = {
  id: 'ellie',
  name: 'Ellie',
  age: 8,
  badge: 'Out of date · 25 min ago',
  tone: 'stale',
  report: 'Uncle Daniel was with her, courtyard',
  reportAge: '25 min ago',
  askForUpdate: true,
};
const noReport: ChildCard = {
  id: 'theo',
  name: 'Theo',
  age: 4,
  badge: 'No one has said',
  tone: 'none',
  report: 'No update yet in this outing',
  reportAge: null,
  askForUpdate: false,
};

/** The text a screen reader reads: aria-hidden nodes removed, whitespace normalised. */
function accessibleText(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('ChildrenCard', () => {
  it('shows a fresh child with badge, report and a report-age tag', () => {
    render(<ChildrenCard childCards={[mia]} people={[]} />);
    expect(screen.getByText('Mia')).toBeInTheDocument();
    expect(screen.getByText('age 6')).toBeInTheDocument();
    expect(screen.getByTestId('status-mia')).toHaveTextContent('With you and Aunt Maya');
    expect(screen.getByTestId('report-mia').textContent).toBe(
      'Aunt Maya is with her, by the steps, just now.',
    );
    const visible = screen.getByTestId('report-mia').cloneNode(true) as Element;
    visible.querySelectorAll('.sr-only').forEach((n) => n.remove());
    expect(visible.textContent).toBe('Aunt Maya is with her, by the steps');
    const tag = screen.getByTestId('report-age-mia');
    expect(tag).toHaveTextContent('just now');
    expect(tag).toHaveAttribute('aria-hidden', 'true');
    expect(tag).toHaveClass('font-home-mono');
  });

  it('shows a stale child with one tag, a dashed row and an Ask for an update line', () => {
    render(<ChildrenCard childCards={[ellie]} people={[]} />);
    const status = screen.getByTestId('status-ellie');
    expect(status.textContent).toContain('Out of date · 25 min ago');
    expect(status).toHaveClass('font-home-mono', 'text-stale');
    expect(accessibleText(status)).toBe('Out of date');
    expect(screen.queryByTestId('report-age-ellie')).not.toBeInTheDocument();
    const row = status.closest('li')!;
    expect(row).toHaveClass('border-dashed', 'border-stale-border', 'bg-stale-tint');
    expect(screen.getByTestId('report-ellie').textContent).toBe(
      'Uncle Daniel was with her, courtyard, 25 min ago. Ask for an update.',
    );
    expect(accessibleText(row)).toBe(
      'Ellie age 8 Out of date Uncle Daniel was with her, courtyard, 25 min ago. Ask for an update.',
    );
  });

  it('shows the visible full stop before Ask for an update on a non-stale card too', () => {
    render(<ChildrenCard childCards={[{ ...mia, askForUpdate: true }]} people={[]} />);
    const clone = screen.getByTestId('report-mia').cloneNode(true) as Element;
    clone.querySelectorAll('.sr-only').forEach((n) => n.remove());
    expect(clone.textContent).toBe('Aunt Maya is with her, by the steps. Ask for an update.');
    expect(screen.getByTestId('report-mia').textContent).toBe(
      'Aunt Maya is with her, by the steps, just now. Ask for an update.',
    );
  });

  it('shows a child with no report as just the report text', () => {
    render(<ChildrenCard childCards={[noReport]} people={[]} />);
    expect(screen.getByTestId('report-theo').textContent).toBe('No update yet in this outing');
    expect(screen.queryByTestId('report-age-theo')).not.toBeInTheDocument();
  });

  it('is the shadowed card, with a heading and footnote', () => {
    const { container } = render(<ChildrenCard childCards={[mia]} people={[]} />);
    expect(container.firstElementChild).toHaveClass('shadow-lift');
    expect(screen.getByRole('heading', { name: 'Children' })).toBeInTheDocument();
    expect(
      screen.getByText('Updates older than 15 min are marked out of date.'),
    ).toBeInTheDocument();
  });

  it('shows People and no footnote when there are no children', () => {
    const people: PersonCard[] = [
      { name: 'Sam', badge: 'No reply yet', tone: 'none', note: 'On my way' },
    ];
    render(<ChildrenCard childCards={[]} people={people} />);
    expect(screen.getByRole('heading', { name: 'People' })).toBeInTheDocument();
    expect(screen.getByTestId('person-Sam')).toHaveTextContent('No reply yet');
    expect(screen.getByText('“On my way”')).toBeInTheDocument();
    const avatar = screen.getByText('S');
    expect(avatar).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByText(/marked out of date/)).not.toBeInTheDocument();
  });
});

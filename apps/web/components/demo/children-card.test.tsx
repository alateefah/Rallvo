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
};
const ellie: ChildCard = {
  id: 'ellie',
  name: 'Ellie',
  age: 8,
  badge: 'Uncle Daniel was with them · 25 min ago',
  tone: 'none',
  report: 'Uncle Daniel was with her, courtyard',
  reportAge: '25 min ago',
};
const noReport: ChildCard = {
  id: 'theo',
  name: 'Theo',
  age: 4,
  badge: 'No one has said',
  tone: 'none',
  report: 'No update yet in this outing',
  reportAge: null,
};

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

  it('shows a past child with a neutral badge, no label and no Ask for an update line', () => {
    render(<ChildrenCard childCards={[ellie]} people={[]} />);
    const status = screen.getByTestId('status-ellie');
    expect(status.textContent).toBe('Uncle Daniel was with them · 25 min ago');
    expect(status).toHaveClass('bg-mist', 'text-slate');
    const row = status.closest('li')!;
    expect(row.className).not.toMatch(/dashed|stale/);
    expect(row.innerHTML).not.toMatch(/out of date|stale/i);
    expect(row.querySelector('svg')).toBeNull();
    expect(screen.getByTestId('report-ellie').textContent).toBe(
      'Uncle Daniel was with her, courtyard, 25 min ago.',
    );
    expect(screen.queryByTestId('report-age-ellie')).not.toBeInTheDocument();
    expect(row.textContent).not.toMatch(/ask for an update/i);
  });

  it('shows a child with no report as just the report text', () => {
    render(<ChildrenCard childCards={[noReport]} people={[]} />);
    expect(screen.getByTestId('report-theo').textContent).toBe('No update yet in this outing');
    expect(screen.queryByTestId('report-age-theo')).not.toBeInTheDocument();
  });

  it('is the shadowed card, with a heading and no footnote', () => {
    const { container } = render(<ChildrenCard childCards={[mia]} people={[]} />);
    expect(container.firstElementChild).toHaveClass('shadow-lift');
    expect(screen.getByRole('heading', { name: 'Children' })).toBeInTheDocument();
    expect(screen.queryByText(/15 min/)).not.toBeInTheDocument();
  });

  it('shows People when there are no children', () => {
    const people: PersonCard[] = [
      { name: 'Sam', badge: 'No reply yet', tone: 'none', note: 'On my way' },
    ];
    render(<ChildrenCard childCards={[]} people={people} />);
    expect(screen.getByRole('heading', { name: 'People' })).toBeInTheDocument();
    expect(screen.getByTestId('person-Sam')).toHaveTextContent('No reply yet');
    expect(screen.getByText('“On my way”')).toBeInTheDocument();
    const avatar = screen.getByText('S');
    expect(avatar).toHaveAttribute('aria-hidden', 'true');
  });
});

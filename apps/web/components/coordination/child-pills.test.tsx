import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { makeChild, makeStatement, minsAgo, NOW } from '@/testing/coordination';
import { ChildPills } from './child-pills';

const render1 = (items = [makeChild()], selectedId = 'c1', onSelect = jest.fn()) =>
  render(
    <ChildPills
      items={items}
      selectedId={selectedId}
      viewerId="p-me"
      now={NOW}
      onSelect={onSelect}
    />,
  );

describe('ChildPills', () => {
  it('shows the short status for each state', () => {
    render1([
      makeChild({
        id: 'a',
        name: 'Ana',
        state: 'with',
        withNow: [{ participantId: 'p-me', displayName: 'Priya', since: minsAgo(2) }],
        latest: makeStatement({
          kind: 'with_me',
          at: minsAgo(2),
          by: { participantId: 'p-me', displayName: 'Priya', left: false },
        }),
      }),
      makeChild({
        id: 'b',
        name: 'Bea',
        state: 'with',
        withNow: [{ participantId: 'p-sam', displayName: 'Sam', since: minsAgo(2) }],
        latest: makeStatement({ kind: 'with_me', at: minsAgo(2) }),
      }),
      makeChild({ id: 'c', name: 'Cy', state: 'seen', latest: makeStatement() }),
      makeChild({
        id: 'd',
        name: 'Di',
        state: 'earlier',
        latest: makeStatement({ kind: 'saw_earlier' }),
      }),
      makeChild({
        id: 'e',
        name: 'Eli',
        state: 'stale',
        latest: makeStatement({ at: minsAgo(40) }),
      }),
      makeChild({ id: 'f', name: 'Flo' }),
    ]);
    const text = (id: string) => screen.getByTestId(`pill-${id}`).textContent;
    expect(text('a')).toBe('AnaWith you');
    expect(text('b')).toBe('BeaWith Sam');
    expect(text('c')).toBe('CySam can see them');
    expect(text('d')).toBe('DiSaw earlier');
    expect(text('e')).toBe('EliOut of date');
    expect(text('f')).toBe('FloNo update yet');
  });

  it('the selected pill has aria-pressed and is ink; tapping selects', async () => {
    const onSelect = jest.fn();
    render1([makeChild(), makeChild({ id: 'c2', name: 'Leo' })], 'c1', onSelect);
    expect(screen.getByRole('button', { name: /Mia/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Mia/ })).toHaveClass('bg-ink');
    const leo = screen.getByRole('button', { name: /Leo/ });
    expect(leo).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(leo);
    expect(onSelect).toHaveBeenCalledWith('c2');
  });

  it('a child with an open alert shows "Urgent alert" with a coral dot', () => {
    render1([makeChild({ openAlertId: 'al1', state: 'seen', latest: makeStatement() })]);
    const pill = screen.getByTestId('pill-c1');
    expect(pill).toHaveTextContent('MiaUrgent alert');
    expect(pill.querySelector('[aria-hidden="true"]')).toHaveClass('bg-coral-ink');
  });

  it('pills are at least 44 px and the copy passes BANNED_COPY', () => {
    const { container } = render1();
    expect(screen.getByRole('button', { name: /Mia/ })).toHaveClass('min-h-12');
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });
});

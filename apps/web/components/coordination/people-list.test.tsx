import { render, screen, within } from '@testing-library/react';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { ME, SAM, makePerson, minsAgo } from '@/testing/coordination';
import { PeopleList } from './people-list';

const JO = { participantId: 'p-jo', displayName: 'Jo', left: false };
const reply = (
  kind: 'in' | 'not_me' | 'on_my_way' | 'at_meeting_point',
  note: string | null = null,
) => ({
  kind,
  note,
  at: minsAgo(2),
  late: false,
});

describe('PeopleList', () => {
  it('shows each state: posted, replied (with note quoted), not me, silent, idle', () => {
    const { container } = render(
      <PeopleList
        viewerId="p-me"
        people={[
          makePerson({ participant: SAM, state: 'posted' }),
          makePerson({
            participant: ME,
            role: 'co_organizer',
            state: 'replied',
            reply: reply('on_my_way', 'two minutes out'),
          }),
          makePerson({
            participant: JO,
            role: 'co_organizer',
            state: 'replied',
            reply: reply('not_me'),
          }),
          makePerson({
            participant: { participantId: 'p-al', displayName: 'Al', left: false },
            role: 'co_organizer',
            state: 'waiting',
          }),
        ]}
      />,
    );
    const items = screen.getAllByRole('listitem') as [
      HTMLElement,
      HTMLElement,
      HTMLElement,
      HTMLElement,
    ];
    expect(items).toHaveLength(4);
    expect(within(items[0]).getByText('Sam')).toBeInTheDocument();
    expect(within(items[0]).getByText('Posted the update')).toBeInTheDocument();
    expect(within(items[1]).getByText('You')).toBeInTheDocument();
    expect(within(items[1]).getByText('On my way')).toBeInTheDocument();
    expect(within(items[1]).getByText('two minutes out').tagName).toBe('Q');
    expect(within(items[2]).getByText('Not me')).toHaveClass('bg-mist');
    const silent = within(items[3]).getByText('No reply yet');
    expect(silent).toHaveClass('italic');
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });

  it('idle people read In the group', () => {
    render(<PeopleList viewerId="p-me" people={[makePerson({ state: 'idle' })]} />);
    expect(screen.getByText('In the group')).toBeInTheDocument();
  });

  it('renders nothing for an empty list', () => {
    const { container } = render(<PeopleList viewerId="p-me" people={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

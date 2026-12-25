import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { GroupAdult } from '@rallvo/shared';
import { makeGroup } from '@/testing/group';
import { AdultsList } from './adults-list';

const call = jest.fn();
const onChanged = jest.fn();
beforeEach(() => {
  call.mockReset();
  call.mockResolvedValue(makeGroup());
  onChanged.mockReset();
});

const adult = (
  id: string,
  displayName: string,
  role: GroupAdult['role'] = 'guest',
): GroupAdult => ({
  id,
  displayName,
  role,
  approvedAt: '2026-12-26T10:00:00.000Z',
});
const renderList = (adults: GroupAdult[], overrides = {}, youLabel?: string) =>
  render(
    <AdultsList
      outingId="out-1"
      group={makeGroup({ adults, ...overrides })}
      call={call}
      onChanged={onChanged}
      youLabel={youLabel}
    />,
  );

describe('AdultsList', () => {
  it('marks the viewer\'s own row "You" with no Remove or co-organizer controls', () => {
    render(
      <AdultsList
        outingId="out-1"
        group={makeGroup({ adults: [adult('a', 'Sam', 'co_organizer'), adult('b', 'Lee')] })}
        call={call}
        onChanged={onChanged}
        selfId="a"
      />,
    );
    const own = screen.getByText('Sam').closest('li')!;
    expect(within(own).getByText('You')).toBeInTheDocument();
    expect(within(own).queryByRole('button')).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove Lee' })).toBeInTheDocument();
  });

  it('lists "You (organizer)" first, then adults, with a Co-organizer tag', () => {
    renderList([adult('a', 'Sam'), adult('b', 'Lee', 'co_organizer')]);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('You (organizer)');
    expect(items[1]).toHaveTextContent('Sam');
    expect(items[2]).toHaveTextContent('Lee');
    expect(within(items[2]!).getByText('Co-organizer')).toBeInTheDocument();
    expect(within(items[1]!).queryByText('Co-organizer')).not.toBeInTheDocument();
  });

  it('uses a custom youLabel', () => {
    renderList([], {}, 'Amara (organizer)');
    expect(screen.getByText('Amara (organizer)')).toBeInTheDocument();
  });

  it('removes an adult after an inline confirm', async () => {
    const user = userEvent.setup();
    renderList([adult('a', 'Sam')]);
    await user.click(screen.getByRole('button', { name: 'Remove Sam' }));
    expect(call).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole('group')).getByRole('button', { name: 'Remove' }));
    expect(call).toHaveBeenCalledWith('/outings/out-1/members/a', { method: 'DELETE' });
  });

  it('makes and removes a co-organizer only when canSetCoOrganizer', async () => {
    const user = userEvent.setup();
    const view = renderList([adult('a', 'Sam'), adult('b', 'Lee', 'co_organizer')]);
    await user.click(screen.getByRole('button', { name: 'Make Sam co-organizer' }));
    expect(call).toHaveBeenCalledWith('/outings/out-1/co-organizer', {
      method: 'PUT',
      body: JSON.stringify({ memberId: 'a' }),
    });
    await user.click(screen.getByRole('button', { name: 'Remove Lee as co-organizer' }));
    expect(call).toHaveBeenCalledWith('/outings/out-1/co-organizer', {
      method: 'PUT',
      body: JSON.stringify({ memberId: null }),
    });
    view.unmount();
    renderList([adult('a', 'Sam')], { canSetCoOrganizer: false });
    expect(screen.queryByRole('button', { name: /co-organizer/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Sam' })).toBeInTheDocument();
  });

  it('has no buttons when the group is read-only', () => {
    renderList([adult('a', 'Sam')], {
      open: false,
      canManage: false,
      canSetCoOrganizer: false,
      closedReason: 'ended',
    });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('Sam')).toBeInTheDocument();
  });

  it('returns focus to Remove Sam when the confirm is cancelled', async () => {
    const user = userEvent.setup();
    renderList([adult('a', 'Sam')]);
    await user.click(screen.getByRole('button', { name: 'Remove Sam' }));
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove Sam' })).toHaveFocus());
  });

  it('moves focus to the Adults heading after a confirmed removal', async () => {
    const user = userEvent.setup();
    renderList([adult('a', 'Sam')]);
    await user.click(screen.getByRole('button', { name: 'Remove Sam' }));
    await user.click(within(screen.getByRole('group')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Adults' })).toHaveFocus());
  });
});

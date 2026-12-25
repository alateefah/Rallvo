import '@testing-library/jest-dom';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/api';
import { makeGroup } from '@/testing/group';
import { InviteLinkCard } from './invite-link-card';

const invitation = { token: 'tok123', expiresAt: '2027-01-12T00:00:00.000Z' };
const call = jest.fn();
const onChanged = jest.fn();

afterEach(() => jest.useRealTimers());

beforeEach(() => {
  call.mockReset();
  onChanged.mockReset();
  Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
});

const renderCard = (group = makeGroup({ invitation })) =>
  render(<InviteLinkCard outingId="out-1" group={group} call={call} onChanged={onChanged} />);

describe('InviteLinkCard', () => {
  it('offers Create invite link when there is no link, and posts to the invitation route', async () => {
    const fresh = makeGroup({ invitation });
    call.mockResolvedValue(fresh);
    const user = userEvent.setup();
    renderCard(makeGroup());
    expect(screen.queryByRole('button', { name: 'Copy link' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create invite link' }));
    expect(call).toHaveBeenCalledWith('/outings/out-1/invitation', { method: 'POST' });
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(fresh));
  });

  it('shows the link with a fragment in a read-only field, and the helper text', () => {
    renderCard();
    const field = screen.getByLabelText('Invite link');
    expect(field).toHaveAttribute('readonly');
    expect((field as HTMLInputElement).value).toBe(`${window.location.origin}/join#tok123`);
    expect(
      screen.getByText('Anyone with this link can ask to join. You approve each person.'),
    ).toBeInTheDocument();
  });

  it('hides Share without navigator.share and shows it with it', () => {
    const first = renderCard();
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument();
    first.unmount();
    Object.defineProperty(navigator, 'share', { configurable: true, value: jest.fn() });
    renderCard();
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument();
  });

  it('shares a fixed title (never the outing name) and the URL', async () => {
    const share = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    const user = userEvent.setup();
    renderCard(makeGroup({ invitation }));
    await user.click(screen.getByRole('button', { name: 'Share' }));
    expect(share).toHaveBeenCalledWith({
      title: 'Join an outing on Rallvo',
      url: `${window.location.origin}/join#tok123`,
    });
  });

  it('copies the link and shows "Link copied" for 3 seconds', async () => {
    jest.useFakeTimers();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    // user-event installs its own clipboard stub, so spy on that one.
    const spy = jest.spyOn(navigator.clipboard, 'writeText');
    renderCard();
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(spy).toHaveBeenCalledWith(`${window.location.origin}/join#tok123`);
    expect(await screen.findByRole('status')).toHaveTextContent('Link copied');
    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(screen.queryByText('Link copied')).not.toBeInTheDocument();
  });

  it('asks before making a new link, with the spec wording, then rotates', async () => {
    call.mockResolvedValue(makeGroup({ invitation }));
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: 'Make a new link' }));
    expect(
      screen.getByText('The old link will stop working and its waiting requests will be declined.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Make new link' }));
    expect(call).toHaveBeenCalledWith('/outings/out-1/invitation', { method: 'POST' });
  });

  it('asks before turning the link off, then turns it off', async () => {
    call.mockResolvedValue(makeGroup());
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: 'Turn off link' }));
    expect(call).not.toHaveBeenCalled();
    expect(
      screen.getByText('The link will stop working and its waiting requests will be declined.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep the link' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Turn off link' })).toHaveFocus(),
    );
    await user.click(screen.getByRole('button', { name: 'Turn off link' }));
    await user.click(
      within(screen.getByRole('group')).getByRole('button', { name: 'Turn off link' }),
    );
    expect(call).toHaveBeenCalledWith('/outings/out-1/invitation', { method: 'DELETE' });
  });

  it('says so when the link cannot be copied', async () => {
    const user = userEvent.setup();
    jest.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    renderCard();
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "We couldn't copy the link. Select it and copy it yourself.",
    );
  });

  it('shows a plain message when the call fails', async () => {
    call.mockRejectedValue(new ApiError(409, 'raw api text', 'group_closed'));
    const user = userEvent.setup();
    renderCard(makeGroup());
    await user.click(screen.getByRole('button', { name: 'Create invite link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Group setup is closed for this outing.',
    );
  });

  it('renders nothing when the group is closed or the viewer cannot manage', () => {
    const closed = renderCard(makeGroup({ open: false, canManage: false, closedReason: 'ended' }));
    expect(closed.container).toBeEmptyDOMElement();
  });
});

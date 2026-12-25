import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makeGroup } from '@/testing/group';
import { RequestsList } from './requests-list';

const call = jest.fn();
const onChanged = jest.fn();
beforeEach(() => {
  call.mockReset();
  call.mockResolvedValue(makeGroup());
  onChanged.mockReset();
});

const request = (id: string, displayName: string, minutesAgo: number, sameNameAsOther = false) => ({
  id,
  displayName,
  requestedAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  sameNameAsOther,
});
const renderList = (requests: ReturnType<typeof request>[], overrides = {}) =>
  render(
    <RequestsList
      outingId="out-1"
      group={makeGroup({ requests, ...overrides })}
      call={call}
      onChanged={onChanged}
    />,
  );

describe('RequestsList', () => {
  it('renders nothing without requests', () => {
    const { container } = renderList([]);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the name, the age in Plex Mono, the warning line and the same-name hint', () => {
    renderList([request('m1', 'Sam', 2), request('m2', 'Sam', 5, true)]);
    expect(screen.getByRole('heading', { name: 'Waiting for approval' })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Only approve people you recognise. If you're not sure, check with them outside Rallvo.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('asked 2 min ago')).toHaveClass('font-home-mono');
    expect(screen.getAllByText('Another adult uses this name')).toHaveLength(1);
  });

  it('approves and declines with the right routes', async () => {
    const user = userEvent.setup();
    renderList([request('m1', 'Sam', 2)]);
    await user.click(screen.getByRole('button', { name: 'Approve Sam' }));
    expect(call).toHaveBeenCalledWith('/outings/out-1/members/m1/approve', { method: 'POST' });
    await user.click(screen.getByRole('button', { name: 'Decline Sam' }));
    expect(call).toHaveBeenCalledWith('/outings/out-1/members/m1/decline', { method: 'POST' });
  });

  it('offers Decline all only for two or more, behind an inline confirm', async () => {
    const user = userEvent.setup();
    const one = renderList([request('m1', 'Sam', 2)]);
    expect(screen.queryByRole('button', { name: 'Decline all' })).not.toBeInTheDocument();
    one.unmount();
    renderList([request('m1', 'Sam', 2), request('m2', 'Lee', 3)]);
    await user.click(screen.getByRole('button', { name: 'Decline all' }));
    const confirm = screen.getByRole('group');
    expect(call).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole('button', { name: 'Decline all' }));
    expect(call).toHaveBeenCalledWith('/outings/out-1/requests/decline-all', { method: 'POST' });
  });

  it('renders nothing when the viewer cannot manage', () => {
    const { container } = renderList([request('m1', 'Sam', 2)], {
      canManage: false,
      open: false,
    });
    expect(container).toBeEmptyDOMElement();
  });
});

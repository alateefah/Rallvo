import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/api';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { makeOuting } from '@/testing/outing';
import { EndOuting } from './end-outing';

const active = makeOuting({ status: 'active', isPaid: true, hasEntitlement: true });
const QUESTION =
  "Ending closes the group for everyone now. Open alerts and questions are recorded as unresolved. You can't reopen or extend it.";

describe('EndOuting', () => {
  it('opens in place with the spec text, posts the end and reports the outing', async () => {
    const user = userEvent.setup();
    const ended = makeOuting({ status: 'completed', closedAt: '2027-01-10T12:00:00.000Z' });
    const call = jest.fn().mockResolvedValue(ended);
    const onEnded = jest.fn();
    render(<EndOuting outing={active} call={call} onEnded={onEnded} />);
    await user.click(screen.getByRole('button', { name: 'End outing now' }));
    expect(screen.getByText(QUESTION)).toBeInTheDocument();
    expect(QUESTION).not.toMatch(BANNED_COPY);
    await user.click(screen.getByRole('button', { name: 'End outing' }));
    expect(call).toHaveBeenCalledWith('/outings/out-1/end', { method: 'POST' });
    await waitFor(() => expect(onEnded).toHaveBeenCalledWith(ended));
  });

  it('Cancel closes the row without calling the API', async () => {
    const user = userEvent.setup();
    const call = jest.fn();
    render(<EndOuting outing={active} call={call} onEnded={jest.fn()} />);
    await user.click(screen.getByRole('button', { name: 'End outing now' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(call).not.toHaveBeenCalled();
  });

  it('shows a plain error when the API says it is not active', async () => {
    const user = userEvent.setup();
    const call = jest.fn().mockRejectedValue(new ApiError(409, 'x', 'outing_not_active'));
    const onEnded = jest.fn();
    render(<EndOuting outing={active} call={call} onEnded={onEnded} />);
    await user.click(screen.getByRole('button', { name: 'End outing now' }));
    await user.click(screen.getByRole('button', { name: 'End outing' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("can't be ended now");
    expect(onEnded).not.toHaveBeenCalled();
  });

  it('refreshes the page on a 409 so it shows the latest state', async () => {
    const user = userEvent.setup();
    const call = jest.fn().mockRejectedValue(new ApiError(409, 'x', 'outing_not_active'));
    const onStale = jest.fn();
    render(<EndOuting outing={active} call={call} onEnded={jest.fn()} onStale={onStale} />);
    await user.click(screen.getByRole('button', { name: 'End outing now' }));
    await user.click(screen.getByRole('button', { name: 'End outing' }));
    await waitFor(() => expect(onStale).toHaveBeenCalledTimes(1));
  });

  it('is not left disabled after a successful end', async () => {
    const user = userEvent.setup();
    const call = jest.fn().mockResolvedValue(makeOuting({ status: 'completed' }));
    render(<EndOuting outing={active} call={call} onEnded={jest.fn()} />);
    await user.click(screen.getByRole('button', { name: 'End outing now' }));
    await user.click(screen.getByRole('button', { name: 'End outing' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'End outing' })).toBeEnabled());
  });

  it.each([
    ['scheduled', { status: 'scheduled' as const }],
    ['ended', { status: 'completed' as const }],
    ['unpaid', { isPaid: false }],
  ])('shows nothing when %s', (_n, over) => {
    const { container } = render(
      <EndOuting outing={{ ...active, ...over }} call={jest.fn()} onEnded={jest.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

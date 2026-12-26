import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/api';
import { DeleteReportRow } from './delete-report-row';

const QUESTION =
  "This deletes the report and the outing's group details now. Downloaded copies aren't affected.";

describe('DeleteReportRow', () => {
  it('opens with the spec text, deletes and calls onDeleted', async () => {
    const user = userEvent.setup();
    const call = jest.fn().mockResolvedValue(undefined);
    const onDeleted = jest.fn();
    render(<DeleteReportRow outingId="o1" call={call} onDeleted={onDeleted} />);
    await user.click(screen.getByRole('button', { name: 'Delete report now' }));
    expect(screen.getByText(QUESTION)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete now' }));
    expect(call).toHaveBeenCalledWith('/outings/o1/report', { method: 'DELETE' });
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
  });

  it('uses no banned copy', () => {
    expect(QUESTION).not.toMatch(BANNED_COPY);
  });

  it('Cancel leaves everything as it was', async () => {
    const user = userEvent.setup();
    const call = jest.fn();
    render(<DeleteReportRow outingId="o1" call={call} onDeleted={jest.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Delete report now' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(call).not.toHaveBeenCalled();
  });

  it('shows an alert when the delete fails and keeps the row open', async () => {
    const user = userEvent.setup();
    const call = jest.fn().mockRejectedValue(new ApiError(500, 'raw'));
    const onDeleted = jest.fn();
    render(<DeleteReportRow outingId="o1" call={call} onDeleted={onDeleted} />);
    await user.click(screen.getByRole('button', { name: 'Delete report now' }));
    await user.click(screen.getByRole('button', { name: 'Delete now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(onDeleted).not.toHaveBeenCalled();
  });
});

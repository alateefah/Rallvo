import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/api';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { FeedbackForm } from './feedback-form';

describe('FeedbackForm', () => {
  it('asks the question with three choices and an optional comment capped at 500', () => {
    render(<FeedbackForm outingId="o1" call={jest.fn()} />);
    expect(screen.getByText('How did coordinating go?')).toBeInTheDocument();
    for (const label of ['Went well', 'Mixed', "Didn't work"]) {
      expect(screen.getByRole('radio', { name: label })).toBeInTheDocument();
    }
    const comment = screen.getByLabelText('Comment (optional)');
    expect(comment).toHaveAttribute('maxlength', '500');
    expect(screen.getByText(/Please don't include children's names\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('sends the rating and trimmed comment, then thanks', async () => {
    const user = userEvent.setup();
    const call = jest.fn().mockResolvedValue(undefined);
    render(<FeedbackForm outingId="o1" call={call} />);
    await user.click(screen.getByRole('radio', { name: 'Mixed' }));
    await user.type(screen.getByLabelText('Comment (optional)'), '  Needed more time  ');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(call).toHaveBeenCalledWith('/outings/o1/feedback', {
      method: 'POST',
      body: JSON.stringify({ rating: 'mixed', comment: 'Needed more time' }),
    });
    const thanks = await screen.findByRole('status');
    expect(thanks).toHaveTextContent('Thanks. This helps us improve Rallvo.');
    expect(thanks.textContent).not.toMatch(BANNED_COPY);
  });

  it('omits an empty comment', async () => {
    const user = userEvent.setup();
    const call = jest.fn().mockResolvedValue(undefined);
    render(<FeedbackForm outingId="o1" call={call} />);
    await user.click(screen.getByRole('radio', { name: 'Went well' }));
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(call).toHaveBeenCalledWith('/outings/o1/feedback', {
      method: 'POST',
      body: JSON.stringify({ rating: 'went_well' }),
    });
  });

  it('shows an alert on failure and keeps the form', async () => {
    const user = userEvent.setup();
    const call = jest.fn().mockRejectedValue(new ApiError(404, 'x'));
    render(<FeedbackForm outingId="o1" call={call} />);
    await user.click(screen.getByRole('radio', { name: "Didn't work" }));
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('no longer available');
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  });
});

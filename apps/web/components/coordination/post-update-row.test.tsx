import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/api';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { makeCoordination, makeCtx } from '@/testing/coordination';
import { PostUpdateRow } from './post-update-row';

const open = () => userEvent.click(screen.getByRole('button', { name: 'Post a new update' }));

describe('PostUpdateRow', () => {
  it('opens Your update (200 characters), the explanation, Post update and Cancel', async () => {
    const { container } = render(<PostUpdateRow ctx={makeCtx()} />);
    await open();
    expect(screen.getByLabelText('Your update')).toHaveAttribute('maxlength', '200');
    expect(
      screen.getByText(
        'Everyone else in the group sees it and gets a notification. It replaces the current update; that one stays in Activity.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Post update' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });

  it('posts the trimmed text and applies the answer', async () => {
    const call = jest.fn().mockResolvedValue(makeCoordination());
    const ctx = makeCtx({ call });
    render(<PostUpdateRow ctx={ctx} />);
    await open();
    await userEvent.type(screen.getByLabelText('Your update'), '  Fireworks at 9:15 ');
    await userEvent.click(screen.getByRole('button', { name: 'Post update' }));
    expect(call.mock.calls[0][0]).toBe('/outings/out-1/coordination/updates');
    expect(JSON.parse(call.mock.calls[0][1].body)).toMatchObject({ text: 'Fireworks at 9:15' });
    expect(ctx.apply).toHaveBeenCalled();
    expect(screen.queryByLabelText('Your update')).toBeNull();
  });

  it('a failure shows Not sent. Try again., locks the text and is never queued', async () => {
    const ctx = makeCtx({ call: jest.fn().mockRejectedValue(new TypeError('network')) });
    render(<PostUpdateRow ctx={ctx} />);
    await open();
    await userEvent.type(screen.getByLabelText('Your update'), 'Hello');
    await userEvent.click(screen.getByRole('button', { name: 'Post update' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not sent. Try again.');
    expect(screen.getByLabelText('Your update')).toHaveAttribute('readonly');
    expect(ctx.enqueue).not.toHaveBeenCalled();
  });

  it('an answered failure (too_many_updates) shows its message', async () => {
    const ctx = makeCtx({
      call: jest
        .fn()
        .mockRejectedValue(
          new ApiError(
            429,
            'You have posted a lot of updates. Try again later.',
            'too_many_updates',
          ),
        ),
    });
    render(<PostUpdateRow ctx={ctx} />);
    await open();
    await userEvent.type(screen.getByLabelText('Your update'), 'Hello');
    await userEvent.click(screen.getByRole('button', { name: 'Post update' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('a lot of updates');
    expect(screen.getByLabelText('Your update')).not.toHaveAttribute('readonly');
  });

  it('renders nothing when the board is read-only', () => {
    const { container } = render(<PostUpdateRow ctx={makeCtx({ canAct: false })} />);
    expect(container).toBeEmptyDOMElement();
  });
});

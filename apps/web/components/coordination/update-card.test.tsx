import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/api';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { ME, SAM, makeCoordination, makeCtx, makeUpdate, minsAgo } from '@/testing/coordination';
import { UpdateCard } from './update-card';

const renderCard = (u = makeUpdate(), ctx = makeCtx(), hasChildren = false) =>
  render(
    <ul>
      <UpdateCard update={u} ctx={ctx} hasChildren={hasChildren} />
    </ul>,
  );

describe('UpdateCard', () => {
  it('is compact: text, poster, time and replied count, with Reply', () => {
    renderCard(makeUpdate({ at: minsAgo(5) }));
    expect(screen.getByText('Fireworks at 9:15 by the lake').tagName).toBe('P');
    expect(screen.getByText('Fireworks at 9:15 by the lake')).toHaveClass('font-medium');
    expect(screen.getByText(/^Sam · .*· 0 of 1 replied$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reply', expanded: false })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: "I'm in" })).toBeNull();
  });

  it('Reply opens the four replies; each opens a 140-character note with Send and Cancel', async () => {
    renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
    for (const name of ["I'm in", 'Not me', 'On my way', 'At the meeting point']) {
      expect(screen.getByRole('button', { name, expanded: false })).toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: 'Close update' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: "I'm in" }));
    expect(screen.getByLabelText('Add a note (optional)')).toHaveAttribute('maxlength', '140');
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('sends the reply with its note to the update', async () => {
    const call = jest.fn().mockResolvedValue(makeCoordination());
    const ctx = makeCtx({ call });
    renderCard(makeUpdate({ id: 'u9' }), ctx);
    await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
    await userEvent.click(screen.getByRole('button', { name: 'On my way' }));
    await userEvent.type(screen.getByLabelText('Add a note (optional)'), '  5 minutes ');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(call.mock.calls[0][0]).toBe('/outings/out-1/coordination/updates/u9/replies');
    expect(JSON.parse(call.mock.calls[0][1].body)).toMatchObject({
      kind: 'on_my_way',
      note: '5 minutes',
    });
    expect(ctx.apply).toHaveBeenCalled();
  });

  it('a reply that fails without an answer is queued with childId null and its updateId', async () => {
    const ctx = makeCtx({ call: jest.fn().mockRejectedValue(new TypeError('network')) });
    renderCard(makeUpdate({ id: 'u9' }), ctx);
    await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
    await userEvent.click(screen.getByRole('button', { name: 'Not me' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(ctx.enqueue).toHaveBeenCalledTimes(1);
    const item = (ctx.enqueue as jest.Mock).mock.calls[0][0];
    expect(item).toMatchObject({
      kind: 'update_reply',
      childId: null,
      questionId: null,
      updateId: 'u9',
      body: { kind: 'not_me' },
    });
    expect(item.label).toMatch(/^Not me · tapped \d/);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('an answered failure (update_closed) shows the message and is not queued', async () => {
    const ctx = makeCtx({
      call: jest
        .fn()
        .mockRejectedValue(
          new ApiError(409, 'That update was replaced or closed.', 'update_closed'),
        ),
    });
    renderCard(makeUpdate(), ctx);
    await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
    await userEvent.click(screen.getByRole('button', { name: "I'm in" }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('replaced or closed');
    expect(ctx.enqueue).not.toHaveBeenCalled();
  });

  it('the poster sees Open, no reply rows, and Close update', async () => {
    renderCard(makeUpdate({ postedBy: ME, viewerCanReply: false, viewerCanClose: true }));
    expect(screen.queryByRole('button', { name: 'Reply' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.queryByRole('button', { name: "I'm in" })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close update' })).toBeInTheDocument();
  });

  it('Close update posts the close and applies the answer', async () => {
    const call = jest.fn().mockResolvedValue(makeCoordination());
    const ctx = makeCtx({ call });
    renderCard(makeUpdate({ id: 'u9', viewerCanClose: true }), ctx);
    await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close update' }));
    expect(call.mock.calls[0][0]).toBe('/outings/out-1/coordination/updates/u9/close');
    expect(ctx.apply).toHaveBeenCalled();
  });

  it('read-only: Details, no reply or close rows', async () => {
    renderCard(
      makeUpdate({ viewerCanReply: false, viewerCanClose: false }),
      makeCtx({ canAct: false }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.queryByRole('button', { name: "I'm in" })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close update' })).toBeNull();
  });

  it('with children it lists who was asked: the latest reply with its note, or italic No reply yet', async () => {
    renderCard(
      makeUpdate({
        asked: [
          {
            by: SAM,
            latest: { kind: 'in', note: 'with the kids', at: minsAgo(1), late: false },
          },
          { by: { participantId: 'p-jo', displayName: 'Jo', left: false }, latest: null },
        ],
        askedCount: 2,
        repliedCount: 1,
      }),
      makeCtx(),
      true,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
    expect(screen.getByText(/I'm in · /)).toBeInTheDocument();
    expect(screen.getByText('with the kids').tagName).toBe('Q');
    const none = screen.getByText('No reply yet');
    expect(none.tagName).toBe('EM');
  });

  it('without children it does not repeat the asked list (people cards show it)', async () => {
    renderCard(makeUpdate(), makeCtx(), false);
    await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
    expect(screen.queryByText('No reply yet')).toBeNull();
  });

  it('rendered text passes BANNED_COPY', async () => {
    const { container } = renderCard(makeUpdate({ viewerCanClose: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Reply' }));
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });
});

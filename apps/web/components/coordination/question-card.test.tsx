import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/api';
import { URGENT_HELP } from '@/lib/coordination';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import {
  ME,
  SAM,
  makeCoordination,
  makeCtx,
  makeQuestion,
  makeStatement,
  minsAgo,
} from '@/testing/coordination';
import { QuestionCard } from './question-card';

const renderCard = (q = makeQuestion(), ctx = makeCtx(), focused = false) =>
  render(
    <ul>
      <QuestionCard question={q} ctx={ctx} focused={focused} />
    </ul>,
  );
/** Taps Reply (or Open for the asker) so the question's rows show. */
const expand = async (name = 'Open') =>
  userEvent.click(screen.getByRole('button', { name, expanded: false }));

describe('QuestionCard', () => {
  it('is compact: summary, quote and Reply; the rows show after tapping Reply', async () => {
    renderCard(makeQuestion({ text: 'At the pool?', askedBy: SAM }));
    expect(screen.queryByRole('button', { name: 'Checking' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Reply' })).toHaveAttribute('aria-expanded', 'false');
    await expand('Reply');
    expect(screen.getByRole('button', { name: 'Reply' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Where is Mia? · asked by Sam · 0 of 2 replied')).toBeInTheDocument();
    expect(screen.getByText('At the pool?').tagName).toBe('BLOCKQUOTE');
    for (const name of [
      'With me now',
      'I can see them',
      'Saw them earlier',
      'Not with me',
      'Checking',
      'Unable to check',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('the asker sees Open instead of Reply', async () => {
    renderCard(makeQuestion({ askedBy: ME }));
    expect(screen.queryByRole('button', { name: 'Reply' })).toBeNull();
    await expand('Open');
    expect(screen.getByRole('button', { name: 'Mark as sorted' })).toBeInTheDocument();
  });

  it('asked list: "No reply yet" in italics (never "No"), or the latest reply', async () => {
    renderCard(
      makeQuestion({
        asked: [
          {
            by: SAM,
            latest: makeStatement({ source: 'reply', kind: 'not_with_me', at: minsAgo(1) }),
          },
          { by: { participantId: 'p-jo', displayName: 'Jo', left: false }, latest: null },
        ],
      }),
    );
    await expand();
    const none = screen.getByText('No reply yet');
    expect(none.tagName).toBe('EM');
    expect(none).toHaveClass('text-slate');
    expect(screen.queryByText('No', { exact: true })).toBeNull();
    expect(screen.getByText(/Sam isn't with Mia/)).toBeInTheDocument();
  });

  it('Mark as sorted is disabled with the hint when nobody has said they are with the child', async () => {
    renderCard(makeQuestion({ canMarkSorted: false }));
    await expand();
    const button = screen.getByRole('button', { name: 'Mark as sorted' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Someone needs to tap With me now first.');
  });

  it('Mark as sorted is enabled and posts a resolved close', async () => {
    const response = makeCoordination();
    const call = jest.fn().mockResolvedValue(response);
    const ctx = makeCtx({ call });
    renderCard(makeQuestion(), ctx);
    await expand();
    await userEvent.click(screen.getByRole('button', { name: 'Mark as sorted' }));
    expect(call.mock.calls[0][0]).toBe('/outings/out-1/coordination/questions/q1/close');
    expect(JSON.parse(call.mock.calls[0][1].body).outcome).toBe('resolved');
    expect(ctx.apply).toHaveBeenCalledWith(response, expect.any(String));
  });

  it('Remind: hidden when nobody is remindable or no reminders are left', async () => {
    const { unmount } = renderCard(makeQuestion({ remindableCount: 0 }));
    await expand();
    expect(screen.queryByRole('button', { name: /^Remind/ })).toBeNull();
    unmount();
    renderCard(makeQuestion({ remindersLeft: 0 }));
    await expand();
    expect(screen.queryByRole('button', { name: /^Remind/ })).toBeNull();
  });

  it('Remind: disabled with the wait while remindRetryAfterSeconds is set', async () => {
    renderCard(makeQuestion({ remindRetryAfterSeconds: 50 }));
    await expand();
    const button = screen.getByRole('button', { name: "Remind the 2 who haven't replied" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('You can remind again in 1 min');
  });

  it('Remind: enabled and posts a reminder', async () => {
    const call = jest.fn().mockResolvedValue(makeCoordination());
    renderCard(makeQuestion(), makeCtx({ call }));
    await expand();
    await userEvent.click(screen.getByRole('button', { name: "Remind the 2 who haven't replied" }));
    expect(call.mock.calls[0][0]).toBe('/outings/out-1/coordination/questions/q1/reminders');
  });

  it('Close without an answer and Cancel question show only when viewerCanCancel', async () => {
    const { unmount } = renderCard(makeQuestion());
    await expand();
    expect(screen.queryByRole('button', { name: 'Cancel question' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close without an answer' })).toBeNull();
    unmount();
    renderCard(makeQuestion({ viewerCanCancel: true }));
    await expand();
    expect(screen.getByRole('button', { name: 'Cancel question' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close without an answer' })).toBeInTheDocument();
  });

  it('a whereabouts reply asks for place and posts the reply', async () => {
    const call = jest.fn().mockResolvedValue(makeCoordination());
    renderCard(makeQuestion(), makeCtx({ call }));
    await expand();
    await userEvent.click(screen.getByRole('button', { name: 'I can see them' }));
    await userEvent.type(screen.getByLabelText('Where? (optional)'), 'slide');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(call.mock.calls[0][0]).toBe('/outings/out-1/coordination/questions/q1/replies');
    expect(JSON.parse(call.mock.calls[0][1].body)).toMatchObject({
      kind: 'can_see',
      place: 'slide',
    });
  });

  it('a reply in the timeline shows its age once', () => {
    renderCard(
      makeQuestion({
        timeline: [
          { kind: 'asked', at: minsAgo(6), by: ME, text: null },
          {
            kind: 'reply',
            at: minsAgo(4),
            by: SAM,
            reply: makeStatement({ source: 'reply', kind: 'checking', at: minsAgo(4) }),
          },
        ],
      }),
      makeCtx(),
      true,
    );
    const entry = screen.getByText(/Sam is checking/);
    expect(entry.textContent?.match(/4 min ago/g)).toHaveLength(1);
    expect(screen.getByText(/asked · 6 min ago/)).toBeInTheDocument();
  });

  it('the timeline row has aria-expanded', async () => {
    renderCard(makeQuestion());
    await expand();
    const toggle = screen.getByRole('button', { name: 'Timeline' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/You asked · 3 min ago/)).toBeInTheDocument();
  });

  it('a closed question is collapsed with its outcome and no actions', () => {
    renderCard(
      makeQuestion({
        status: 'resolved',
        closedAt: minsAgo(1),
        timeline: [
          { kind: 'asked', at: minsAgo(3), by: ME, text: null },
          { kind: 'closed', at: minsAgo(1), by: ME, outcome: 'resolved', sortedWith: 'Sam' },
        ],
      }),
    );
    expect(screen.getByText('Sorted: with Sam')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark as sorted' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Checking' })).toBeNull();
  });

  it('read-only: no action rows on an open question, only Timeline', async () => {
    renderCard(makeQuestion({ viewerCanCancel: true }), makeCtx({ canAct: false }));
    await expand('Details');
    expect(screen.getByRole('button', { name: 'Timeline' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark as sorted' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Checking' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel question' })).toBeNull();
  });

  it('opening one reply row closes the other; every reply row opens a note and needs Send', async () => {
    const call = jest.fn().mockResolvedValue(makeCoordination());
    renderCard(makeQuestion(), makeCtx({ call }));
    await expand();
    await userEvent.click(screen.getByRole('button', { name: 'With me now' }));
    await userEvent.click(screen.getByRole('button', { name: 'I can see them' }));
    expect(screen.getByRole('button', { name: 'With me now' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Checking' }));
    expect(call).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Add a note (optional)'), 'checking the pool');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(JSON.parse(call.mock.calls[0][1].body)).toMatchObject({
      kind: 'checking',
      note: 'checking the pool',
    });
  });

  it.each([
    'With me now',
    'I can see them',
    'Saw them earlier',
    'Not with me',
    'Checking',
    'Unable to check',
  ])('%s opens "Add a note (optional)" (140) and one Send', async (name) => {
    renderCard(makeQuestion());
    await expand();
    await userEvent.click(screen.getByRole('button', { name }));
    expect(screen.getByLabelText('Add a note (optional)')).toHaveAttribute('maxlength', '140');
    expect(screen.getAllByRole('button', { name: 'Send' })).toHaveLength(1);
  });

  it('whereabouts replies keep place (60) before the note; the others have the note only', async () => {
    renderCard(makeQuestion());
    await expand();
    await userEvent.click(screen.getByRole('button', { name: 'With me now' }));
    expect(screen.getByLabelText('Where? (optional)')).toHaveAttribute('maxlength', '60');
    await userEvent.click(screen.getByRole('button', { name: 'Not with me' }));
    expect(screen.queryByLabelText('Where? (optional)')).toBeNull();
  });

  it('shows a reply note quoted in the asked list and the timeline', async () => {
    renderCard(
      makeQuestion({
        asked: [
          {
            by: SAM,
            latest: makeStatement({ source: 'reply', kind: 'not_with_me', note: 'try the gate' }),
          },
        ],
        timeline: [
          {
            kind: 'reply',
            at: minsAgo(1),
            by: SAM,
            reply: makeStatement({ source: 'reply', kind: 'not_with_me', note: 'try the gate' }),
          },
        ],
      }),
    );
    await expand();
    expect(screen.getAllByText('try the gate').every((n) => n.tagName === 'Q')).toBe(true);
    expect(screen.getAllByText('try the gate').length).toBeGreaterThanOrEqual(1);
  });

  it('a read-only open question says Details, not Reply', () => {
    renderCard(makeQuestion({ askedBy: SAM }), makeCtx({ canAct: false }));
    expect(screen.queryByRole('button', { name: 'Reply' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Details' })).toBeInTheDocument();
  });

  it('Make this urgent is not shown in this phase', async () => {
    renderCard(makeQuestion({ viewerCanCancel: true }));
    await expand();
    expect(screen.queryByRole('button', { name: /urgent/i })).toBeNull();
  });

  it('rows are 48 px tall', async () => {
    renderCard(makeQuestion());
    await expand();
    expect(screen.getByRole('button', { name: 'Checking' })).toHaveClass('min-h-12');
  });

  it('rendered text passes BANNED_COPY', async () => {
    const { container } = renderCard(makeQuestion({ text: 'At the pool?', viewerCanCancel: true }));
    await expand();
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });
});

describe('QuestionCard urgent alert and the waiting list', () => {
  it('Make this urgent sits after Mark as sorted when alerts are on, and opens the raise form', async () => {
    renderCard(makeQuestion({ askedBy: SAM }), makeCtx({ alertsEnabled: true }));
    await expand('Reply');
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names.indexOf('Make this urgent')).toBe(names.indexOf('Mark as sorted') + 1);
    await userEvent.click(screen.getByRole('button', { name: 'Make this urgent' }));
    expect(screen.getByTestId('urgent-help')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send urgent alert' })).toBeInTheDocument();
  });

  it('Make this urgent sends the question id', async () => {
    const call = jest.fn().mockResolvedValue(makeCoordination());
    renderCard(makeQuestion({ id: 'q7' }), makeCtx({ call, alertsEnabled: true }));
    await expand();
    await userEvent.click(screen.getByRole('button', { name: 'Make this urgent' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send urgent alert' }));
    expect(JSON.parse(call.mock.calls[0][1].body)).toMatchObject({
      childId: 'c1',
      questionId: 'q7',
    });
  });

  it('is hidden when alerts are off, when the child has an open alert, and on closed questions', async () => {
    const { unmount } = renderCard(makeQuestion(), makeCtx());
    await expand();
    expect(screen.queryByRole('button', { name: 'Make this urgent' })).toBeNull();
    unmount();
    const second = renderCard(
      makeQuestion(),
      makeCtx({ alertsEnabled: true, openAlertId: () => 'al1' }),
    );
    await expand();
    expect(screen.queryByRole('button', { name: 'Make this urgent' })).toBeNull();
    second.unmount();
    renderCard(makeQuestion({ status: 'resolved' }), makeCtx({ alertsEnabled: true }));
    expect(screen.queryByRole('button', { name: 'Make this urgent' })).toBeNull();
  });

  it('a Checking reply that fails without an answer is queued and does not say "Sent"', async () => {
    const ctx = makeCtx({ call: jest.fn().mockRejectedValue(new TypeError('network')) });
    renderCard(makeQuestion(), ctx);
    await expand();
    await userEvent.click(screen.getByRole('button', { name: 'Checking' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(ctx.enqueue).toHaveBeenCalledTimes(1);
    expect((ctx.enqueue as jest.Mock).mock.calls[0][0]).toMatchObject({
      kind: 'reply',
      childId: 'c1',
      questionId: 'q1',
      body: { kind: 'checking' },
    });
    expect((ctx.enqueue as jest.Mock).mock.calls[0][0].label).toMatch(
      /^Checking · Mia · tapped \d/,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Sent:/ })).toBeNull();
  });

  it('a reply with a place that fails is queued and the row closes', async () => {
    const ctx = makeCtx({
      call: jest.fn().mockRejectedValue(new ApiError(503, 'Request failed (503)')),
    });
    renderCard(makeQuestion(), ctx);
    await expand();
    await userEvent.click(screen.getByRole('button', { name: 'I can see them' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(ctx.enqueue).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'I can see them' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('a reply about a child with an open alert is urgent and never queued', async () => {
    const ctx = makeCtx({
      call: jest.fn().mockRejectedValue(new TypeError('network')),
      openAlertId: () => 'al1',
    });
    renderCard(makeQuestion(), ctx);
    await expand();
    await userEvent.click(screen.getByRole('button', { name: 'Checking' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Not sent.');
    expect(alert).toHaveTextContent(URGENT_HELP);
    expect(ctx.enqueue).not.toHaveBeenCalled();
  });

  it('a reminder that fails shows the manual "Not sent. Try again." and is never queued', async () => {
    const ctx = makeCtx({ call: jest.fn().mockRejectedValue(new TypeError('network')) });
    renderCard(makeQuestion(), ctx);
    await expand();
    await userEvent.click(screen.getByRole('button', { name: /^Remind the/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not sent. Try again.');
    expect(ctx.enqueue).not.toHaveBeenCalled();
  });

  it('a question close that fails shows the manual "Not sent. Try again." and is never queued', async () => {
    const ctx = makeCtx({ call: jest.fn().mockRejectedValue(new TypeError('network')) });
    renderCard(makeQuestion({ viewerCanCancel: true }), ctx);
    await expand();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel question' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not sent. Try again.');
    expect(ctx.enqueue).not.toHaveBeenCalled();
  });
});

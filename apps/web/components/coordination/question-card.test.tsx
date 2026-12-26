import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

describe('QuestionCard', () => {
  it('shows the summary, the quoted question and the six reply buttons', () => {
    renderCard(makeQuestion({ text: 'At the pool?' }));
    expect(screen.getByText('Where is Mia? · asked by Priya · 0 of 2 replied')).toBeInTheDocument();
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

  it('asked list: "No reply yet" in italics (never "No"), or the latest reply', () => {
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
    const none = screen.getByText('No reply yet');
    expect(none.tagName).toBe('EM');
    expect(none).toHaveClass('text-slate');
    expect(screen.queryByText('No', { exact: true })).toBeNull();
    expect(screen.getByText(/Sam isn't with Mia/)).toBeInTheDocument();
  });

  it('Mark as sorted is disabled with the hint when nobody has said they are with the child', () => {
    renderCard(makeQuestion({ canMarkSorted: false }));
    const button = screen.getByRole('button', { name: 'Mark as sorted' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Someone needs to tap With me now first.');
  });

  it('Mark as sorted is enabled and posts a resolved close', async () => {
    const response = makeCoordination();
    const call = jest.fn().mockResolvedValue(response);
    const ctx = makeCtx({ call });
    renderCard(makeQuestion(), ctx);
    await userEvent.click(screen.getByRole('button', { name: 'Mark as sorted' }));
    expect(call.mock.calls[0][0]).toBe('/outings/out-1/coordination/questions/q1/close');
    expect(JSON.parse(call.mock.calls[0][1].body).outcome).toBe('resolved');
    expect(ctx.apply).toHaveBeenCalledWith(response, expect.any(String));
  });

  it('Remind: hidden when nobody is remindable or no reminders are left', () => {
    const { unmount } = renderCard(makeQuestion({ remindableCount: 0 }));
    expect(screen.queryByRole('button', { name: /^Remind/ })).toBeNull();
    unmount();
    renderCard(makeQuestion({ remindersLeft: 0 }));
    expect(screen.queryByRole('button', { name: /^Remind/ })).toBeNull();
  });

  it('Remind: disabled with the wait while remindRetryAfterSeconds is set', () => {
    renderCard(makeQuestion({ remindRetryAfterSeconds: 50 }));
    const button = screen.getByRole('button', { name: "Remind the 2 who haven't replied" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('You can remind again in 1 min');
  });

  it('Remind: enabled and posts a reminder', async () => {
    const call = jest.fn().mockResolvedValue(makeCoordination());
    renderCard(makeQuestion(), makeCtx({ call }));
    await userEvent.click(screen.getByRole('button', { name: "Remind the 2 who haven't replied" }));
    expect(call.mock.calls[0][0]).toBe('/outings/out-1/coordination/questions/q1/reminders');
  });

  it('Close without an answer and Cancel question show only when viewerCanCancel', () => {
    const { unmount } = renderCard(makeQuestion());
    expect(screen.queryByRole('button', { name: 'Cancel question' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close without an answer' })).toBeNull();
    unmount();
    renderCard(makeQuestion({ viewerCanCancel: true }));
    expect(screen.getByRole('button', { name: 'Cancel question' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close without an answer' })).toBeInTheDocument();
  });

  it('a whereabouts reply asks for place and posts the reply', async () => {
    const call = jest.fn().mockResolvedValue(makeCoordination());
    renderCard(makeQuestion(), makeCtx({ call }));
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

  it('the timeline toggle has aria-expanded', async () => {
    renderCard(makeQuestion());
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

  it('read-only: no action buttons on an open question', () => {
    renderCard(makeQuestion({ viewerCanCancel: true }), makeCtx({ canAct: false }));
    expect(screen.queryByRole('button', { name: 'Mark as sorted' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Checking' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel question' })).toBeNull();
  });

  it('rendered text passes BANNED_COPY', () => {
    const { container } = renderCard(makeQuestion({ text: 'At the pool?', viewerCanCancel: true }));
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });
});

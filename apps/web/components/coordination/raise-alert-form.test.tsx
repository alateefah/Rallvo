import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/api';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { URGENT_HELP } from '@/lib/coordination';
import { makeAlert, makeCoordination, makeCtx } from '@/testing/coordination';
import { RaiseAlertForm, cleanNote } from './raise-alert-form';

function setup(ctxOver = {}, questionId?: string) {
  const ctx = makeCtx({ alertsEnabled: true, ...ctxOver });
  const onDone = jest.fn();
  const onCancel = jest.fn();
  const { container } = render(
    <RaiseAlertForm
      childId="c1"
      childName="Mia"
      questionId={questionId}
      ctx={ctx}
      onCancel={onCancel}
      onDone={onDone}
    />,
  );
  return { ctx, onDone, onCancel, container };
}
const bodyOf = (ctx: ReturnType<typeof makeCtx>, n = 0) =>
  JSON.parse(String(((ctx.call as jest.Mock).mock.calls[n] as [string, RequestInit])[1].body));

describe('RaiseAlertForm', () => {
  it('shows the guidance first, the note field, the coral send button, Cancel and the audience line', () => {
    const { container } = setup();
    expect(screen.getByTestId('urgent-help')).toHaveTextContent(URGENT_HELP);
    expect(screen.getByLabelText("What's happening? (optional)")).toHaveAttribute(
      'maxlength',
      '140',
    );
    expect(screen.getByRole('button', { name: 'Send urgent alert' })).toHaveClass('bg-coral-ink');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Everyone else gets an urgent notification and the alert shows at the top for the whole group.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/You're offline/)).toBeNull();
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });

  it('offline: leads with the offline line above the guidance, and the button still tries', () => {
    setup({ offline: true });
    const line = screen.getByText("You're offline. This alert can't be sent now.");
    const help = screen.getByTestId('urgent-help');
    expect(line.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send urgent alert' })).toBeEnabled();
  });

  it('sends the trimmed note, applies the response, goes to the alert and closes', async () => {
    const created = makeCoordination({ alerts: [makeAlert({ id: 'al9' })] });
    const call = jest.fn().mockResolvedValue(created);
    const { ctx, onDone } = setup({ call });
    await userEvent.type(screen.getByLabelText("What's happening? (optional)"), '  by the pool ');
    await userEvent.click(screen.getByRole('button', { name: 'Send urgent alert' }));
    expect(call).toHaveBeenCalledWith(
      '/outings/out-1/coordination/alerts',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(bodyOf(ctx)).toMatchObject({ childId: 'c1', note: 'by the pool' });
    expect(bodyOf(ctx)).not.toHaveProperty('questionId');
    expect(ctx.apply).toHaveBeenCalledWith(created, 'Urgent alert sent about Mia.');
    expect(ctx.goToAlert).toHaveBeenCalledWith('al9');
    expect(onDone).toHaveBeenCalled();
  });

  it('sends no note when empty, and the question id for "Make this urgent"', async () => {
    const call = jest.fn().mockResolvedValue(makeCoordination());
    const { ctx } = setup({ call }, 'q1');
    await userEvent.click(screen.getByRole('button', { name: 'Send urgent alert' }));
    expect(bodyOf(ctx)).toMatchObject({ childId: 'c1', questionId: 'q1' });
    expect(bodyOf(ctx)).not.toHaveProperty('note');
  });

  it('a failure that may have been saved shows the urgent text, the guidance and Try again with the same clientRef', async () => {
    const call = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValue(makeCoordination());
    const { ctx, onDone } = setup({ call });
    await userEvent.click(screen.getByRole('button', { name: 'Send urgent alert' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Not sent. Your alert didn't reach Rallvo.");
    expect(alert).toHaveTextContent(URGENT_HELP);
    expect(ctx.enqueue).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(bodyOf(ctx, 1).clientRef).toBe(bodyOf(ctx, 0).clientRef);
    expect(onDone).toHaveBeenCalled();
  });

  it('429 too_many_alerts shows the message and the guidance', async () => {
    const call = jest
      .fn()
      .mockRejectedValue(new ApiError(429, 'Too many alerts. Try again soon.', 'too_many_alerts'));
    setup({ call });
    await userEvent.click(screen.getByRole('button', { name: 'Send urgent alert' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Too many alerts. Try again soon.');
    expect(alert).toHaveTextContent(URGENT_HELP);
  });

  it('a double press sends one request, and a second one would carry the same clientRef', async () => {
    let release: (r: ReturnType<typeof makeCoordination>) => void = () => undefined;
    const call = jest.fn(() => new Promise((res) => (release = res)));
    const { ctx } = setup({ call });
    const button = screen.getByRole('button', { name: 'Send urgent alert' });
    await userEvent.click(button);
    await userEvent.click(button);
    expect(call).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    release(makeCoordination());
    expect(bodyOf(ctx).clientRef).toEqual(expect.any(String));
  });

  it('Cancel closes the row', async () => {
    const { onCancel } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });
});

describe('cleanNote', () => {
  it('removes control characters and trims', () => {
    expect(cleanNote('  a\u0000b\nc \u007f')).toBe('abc');
    expect(cleanNote('   ')).toBe('');
  });
});

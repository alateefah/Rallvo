import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/api';
import { RequestTimeoutError, type Tap } from '@/lib/coordination-api';
import { URGENT_HELP } from '@/lib/coordination';
import '@/testing/coordination';
import { ActionButton } from './action-button';

describe('ActionButton', () => {
  it('a failed write shows "Not sent. Try again." and the retry reuses the same clientRef', async () => {
    const taps: Tap[] = [];
    const onAct = jest
      .fn()
      .mockImplementationOnce(async (t: Tap) => {
        taps.push(t);
        throw new TypeError('network');
      })
      .mockImplementationOnce(async (t: Tap) => {
        taps.push(t);
      });
    render(<ActionButton label="Send" onAct={onAct} />);
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not sent. Try again.');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(taps).toHaveLength(2);
    expect(taps[1]!.clientRef).toBe(taps[0]!.clientRef);
    expect(taps[1]!.at).toBe(taps[0]!.at);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the API message for an answered error and starts a new tap next time', async () => {
    const taps: Tap[] = [];
    const onAct = jest.fn().mockImplementation(async (t: Tap) => {
      taps.push(t);
      throw new ApiError(429, 'You can remind again in 2 min.', 'reminder_limit');
    });
    render(<ActionButton label="Remind" onAct={onAct} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remind' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You can remind again in 2 min.');
    await userEvent.click(screen.getByRole('button', { name: 'Remind' }));
    expect(taps[1]!.clientRef).not.toBe(taps[0]!.clientRef);
  });

  it.each([
    ['a gateway 502', new ApiError(502, 'Request failed (502)')],
    ['a gateway 504', new ApiError(504, 'Request failed (504)')],
    ['a server 500', new ApiError(500, 'Request failed (500)')],
    ['a 408 timeout', new ApiError(408, 'Request failed (408)')],
    ['a network error', new TypeError('Failed to fetch')],
    ['a 10 s timeout', new RequestTimeoutError()],
  ])('treats %s as not sent and keeps the same tap', async (_name, error) => {
    const taps: Tap[] = [];
    const onAct = jest.fn().mockImplementation(async (t: Tap) => {
      taps.push(t);
      throw error;
    });
    render(<ActionButton label="Send" onAct={onAct} />);
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Not sent. Try again.');
    expect(alert).not.toHaveTextContent('Request failed');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(taps).toHaveLength(2);
    expect(taps[1]!.clientRef).toBe(taps[0]!.clientRef);
    expect(taps[1]!.at).toBe(taps[0]!.at);
  });

  it.each([
    [409, 'That question is closed.', 'question_closed'],
    [429, 'Too many updates. Wait a moment.', 'too_many_actions'],
  ])('shows the API message for a %i and starts a new tap', async (status, message, code) => {
    const taps: Tap[] = [];
    const onAct = jest.fn().mockImplementation(async (t: Tap) => {
      taps.push(t);
      throw new ApiError(status, message, code);
    });
    render(<ActionButton label="Send" onAct={onAct} />);
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(taps[1]!.clientRef).not.toBe(taps[0]!.clientRef);
  });

  it('is disabled while the write is in flight', async () => {
    let done: () => void = () => undefined;
    const onAct = jest.fn(() => new Promise<void>((r) => (done = r)));
    render(<ActionButton label="Send" onAct={onAct} />);
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    done();
  });

  describe('urgent', () => {
    it('a kept failure shows "Not sent." with the guidance and Try again with the same tap', async () => {
      const taps: Tap[] = [];
      const onAct = jest
        .fn()
        .mockImplementationOnce(async (t: Tap) => {
          taps.push(t);
          throw new TypeError('network');
        })
        .mockImplementationOnce(async (t: Tap) => {
          taps.push(t);
        });
      render(<ActionButton label="Acknowledge" urgent onAct={onAct} />);
      await userEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Not sent.');
      expect(alert).not.toHaveTextContent('Try again.');
      expect(alert).toHaveTextContent(URGENT_HELP);
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(taps[1]!.clientRef).toBe(taps[0]!.clientRef);
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('raise: "Not sent. Your alert didn\'t reach Rallvo."', async () => {
      render(
        <ActionButton
          label="Send urgent alert"
          urgent
          raise
          onAct={jest.fn().mockRejectedValue(new ApiError(503, 'Request failed (503)'))}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'Send urgent alert' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        "Not sent. Your alert didn't reach Rallvo.",
      );
    });

    it('a 429 too_many_alerts shows its message and the guidance', async () => {
      render(
        <ActionButton
          label="Send urgent alert"
          urgent
          onAct={jest
            .fn()
            .mockRejectedValue(new ApiError(429, 'Too many alerts.', 'too_many_alerts'))}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'Send urgent alert' }));
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Too many alerts.');
      expect(alert).toHaveTextContent(URGENT_HELP);
    });

    it('works as a row too', async () => {
      render(
        <ActionButton
          asRow
          label="Acknowledge"
          urgent
          onAct={jest.fn().mockRejectedValue(new TypeError('x'))}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
      expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it.each([
      [409, 'This alert is closed.', 'alert_closed'],
      [403, "You can't close this alert.", 'cannot_close'],
      [409, 'This group has closed.', 'group_closed'],
      [400, 'That is not valid.', 'validation_failed'],
    ])(
      'a %i %s answer shows the message and guidance but no Try again',
      async (status, message, code) => {
        render(
          <ActionButton
            label="Acknowledge"
            urgent
            onAct={jest.fn().mockRejectedValue(new ApiError(status, message, code))}
          />,
        );
        await userEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent(message);
        expect(alert).toHaveTextContent(URGENT_HELP);
        expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
      },
    );

    it('429 too_many_actions keeps Try again', async () => {
      render(
        <ActionButton
          label="Send"
          urgent
          onAct={jest.fn().mockRejectedValue(new ApiError(429, 'Slow.', 'too_many_actions'))}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'Send' }));
      expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it('409 not_reunited_yet and 429 too_many_alerts keep Try again', async () => {
      const { unmount } = render(
        <ActionButton
          label="Confirm"
          urgent
          onAct={jest.fn().mockRejectedValue(new ApiError(409, 'Not yet.', 'not_reunited_yet'))}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
      expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
      unmount();
      render(
        <ActionButton
          label="Send"
          urgent
          onAct={jest.fn().mockRejectedValue(new ApiError(429, 'Slow.', 'too_many_alerts'))}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'Send' }));
      expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });
  });
});

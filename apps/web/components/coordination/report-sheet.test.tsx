import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@/testing/coordination';
import { ApiError } from '@/lib/api';
import type { Tap } from '@/lib/coordination-api';
import { ReportSheet } from './report-sheet';

describe('ReportSheet', () => {
  it('place variant: optional place input limited to 60, Send and Cancel, no radios', async () => {
    const onSend = jest.fn().mockResolvedValue(undefined);
    const onCancel = jest.fn();
    render(
      <ReportSheet variant="place" heading="With me now" onSend={onSend} onCancel={onCancel} />,
    );
    const input = screen.getByLabelText('Where? (optional)');
    expect(input).toHaveAttribute('maxlength', '60');
    expect(screen.queryByRole('group', { name: 'Roughly when?' })).toBeNull();
    await userEvent.type(input, '  by the steps ');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSend.mock.calls[0][0]).toEqual({ place: 'by the steps' });
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('saw-earlier variant: Roughly when? radios, Not sure by default, sends the chosen minutes', async () => {
    const onSend = jest.fn().mockResolvedValue(undefined);
    render(
      <ReportSheet variant="saw_earlier" heading="Saw" onSend={onSend} onCancel={jest.fn()} />,
    );
    const labels = screen.getAllByRole('radio').map((r) => r.closest('label')?.textContent);
    expect(labels).toEqual([
      '5 min ago',
      '10 min ago',
      '15 min ago',
      '30 min ago',
      '1 hour ago',
      'Not sure',
    ]);
    expect(screen.getByRole('radio', { name: 'Not sure' })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSend.mock.calls[0][0]).toEqual({});
    await userEvent.click(screen.getByRole('radio', { name: '1 hour ago' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSend.mock.calls[1][0]).toEqual({ observedMinutesAgo: 60 });
  });

  it('staff variant: optional who-or-where note limited to 60, sent as the note', async () => {
    const onSend = jest.fn().mockResolvedValue(undefined);
    render(<ReportSheet variant="staff" heading="Staff" onSend={onSend} onCancel={jest.fn()} />);
    const input = screen.getByLabelText('Who or where? (optional)');
    expect(input).toHaveAttribute('maxlength', '60');
    await userEvent.type(input, ' lifeguard ');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSend.mock.calls[0][0]).toEqual({ note: 'lifeguard' });
  });

  it('urgent: a kept failure shows the guidance and Try again', async () => {
    const onSend = jest.fn().mockRejectedValue(new TypeError('network'));
    render(
      <ReportSheet variant="place" heading="Where" urgent onSend={onSend} onCancel={jest.fn()} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not sent.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('question variant: optional question text limited to 140', async () => {
    const onSend = jest.fn().mockResolvedValue(undefined);
    render(<ReportSheet variant="question" heading="Q" onSend={onSend} onCancel={jest.fn()} />);
    expect(screen.getByLabelText('Your question (optional)')).toHaveAttribute('maxlength', '140');
    expect(screen.queryByLabelText('Where? (optional)')).toBeNull();
  });

  describe('after Not sent. Try again.', () => {
    const failOnce = (error: unknown) => {
      const taps: Tap[] = [];
      const onSend = jest
        .fn()
        .mockImplementationOnce(async (_v: unknown, t: Tap) => {
          taps.push(t);
          throw error;
        })
        .mockImplementation(async (_v: unknown, t: Tap) => {
          taps.push(t);
        });
      return { taps, onSend };
    };

    it('locks the inputs and the retry sends the original values with the same tap', async () => {
      const { taps, onSend } = failOnce(new TypeError('offline'));
      render(
        <ReportSheet variant="saw_earlier" heading="Saw" onSend={onSend} onCancel={jest.fn()} />,
      );
      const input = screen.getByLabelText('Where? (optional)');
      await userEvent.type(input, 'pool');
      await userEvent.click(screen.getByRole('radio', { name: '10 min ago' }));
      await userEvent.click(screen.getByRole('button', { name: 'Send' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Not sent. Try again.');
      expect(input).toHaveAttribute('readonly');
      for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled();
      await userEvent.type(input, ' edited');
      await userEvent.click(screen.getByRole('button', { name: 'Send' }));
      expect(onSend.mock.calls[1][0]).toEqual({ place: 'pool', observedMinutesAgo: 10 });
      expect(taps[1]!.clientRef).toBe(taps[0]!.clientRef);
    });

    it('Cancel discards the kept tap and unlocks, without closing the sheet', async () => {
      const { taps, onSend } = failOnce(new TypeError('offline'));
      const onCancel = jest.fn();
      render(
        <ReportSheet variant="place" heading="With me now" onSend={onSend} onCancel={onCancel} />,
      );
      const input = screen.getByLabelText('Where? (optional)');
      await userEvent.type(input, 'pool');
      await userEvent.click(screen.getByRole('button', { name: 'Send' }));
      await screen.findByRole('alert');
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onCancel).not.toHaveBeenCalled();
      expect(input).not.toHaveAttribute('readonly');
      expect(screen.queryByRole('alert')).toBeNull();
      await userEvent.clear(input);
      await userEvent.type(input, 'gate');
      await userEvent.click(screen.getByRole('button', { name: 'Send' }));
      expect(onSend.mock.calls[1][0]).toEqual({ place: 'gate' });
      expect(taps[1]!.clientRef).not.toBe(taps[0]!.clientRef);
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onCancel).toHaveBeenCalled();
    });

    it('an answered error (409) does not lock', async () => {
      const { onSend } = failOnce(new ApiError(409, 'This group has closed.', 'group_closed'));
      render(
        <ReportSheet variant="place" heading="With me now" onSend={onSend} onCancel={jest.fn()} />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'Send' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('This group has closed.');
      expect(screen.getByLabelText('Where? (optional)')).not.toHaveAttribute('readonly');
    });
  });

  it('withNote adds "Add a note (optional)" (140) after the other fields and sends it as the note', async () => {
    const onSend = jest.fn().mockResolvedValue(undefined);
    render(
      <ReportSheet
        variant="place"
        withNote
        heading="With me now"
        onSend={onSend}
        onCancel={jest.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText('Where? (optional)'), 'steps');
    const note = screen.getByLabelText('Add a note (optional)');
    expect(note).toHaveAttribute('maxlength', '140');
    await userEvent.type(note, ' hello ');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSend.mock.calls[0][0]).toEqual({ place: 'steps', note: 'hello' });
  });

  it('plain withNote asks for the note only', async () => {
    const onSend = jest.fn().mockResolvedValue(undefined);
    render(
      <ReportSheet
        variant="plain"
        withNote
        heading="Checking"
        onSend={onSend}
        onCancel={jest.fn()}
      />,
    );
    expect(screen.queryByLabelText('Where? (optional)')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSend.mock.calls[0][0]).toEqual({});
  });
});

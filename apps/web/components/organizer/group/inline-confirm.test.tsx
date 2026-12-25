import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InlineConfirm } from './inline-confirm';

const setup = (pending = false) => {
  const onConfirm = jest.fn();
  const onCancel = jest.fn();
  render(
    <InlineConfirm
      question="Remove Sam?"
      confirmLabel="Remove"
      cancelLabel="Keep"
      pending={pending}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  return { onConfirm, onCancel };
};

describe('InlineConfirm', () => {
  it('returns focus to the element named by returnFocusId when cancelled', async () => {
    jest.useFakeTimers();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(
      <>
        <button id="opener">Open</button>
        <InlineConfirm
          question="Sure?"
          confirmLabel="Yes"
          cancelLabel="No"
          pending={false}
          returnFocusId="opener"
          onConfirm={jest.fn()}
          onCancel={jest.fn()}
        />
      </>,
    );
    await user.click(screen.getByRole('button', { name: 'No' }));
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
    jest.useRealTimers();
  });

  it('is a labelled group that takes focus when it opens', () => {
    setup();
    const group = screen.getByRole('group', { name: 'Remove Sam?' });
    expect(group).toHaveFocus();
  });

  it('confirms, cancels, and cancels on Escape', async () => {
    const user = userEvent.setup();
    const { onConfirm, onCancel } = setup();
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('disables both buttons and ignores Escape while pending', async () => {
    const user = userEvent.setup();
    const { onCancel } = setup(true);
    expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Keep' })).toBeDisabled();
    screen.getByRole('group').focus();
    await user.keyboard('{Escape}');
    expect(onCancel).not.toHaveBeenCalled();
  });
});

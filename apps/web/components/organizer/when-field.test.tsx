import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WhenField } from './when-field';
import type { LocalRange } from './domain/local-range';

const NOW = new Date('2026-12-24T15:00:00Z');
const EMPTY: LocalRange = { startDate: '', startTime: '', endDate: '', endTime: '' };

function mockMatchMedia(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    }),
  });
}

function Harness({
  initial = EMPTY,
  onChange,
  timeZone = 'America/Toronto',
  locked = false,
  invalid = false,
  describedBy,
}: {
  initial?: LocalRange;
  onChange?: (v: LocalRange) => void;
  timeZone?: string;
  locked?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <WhenField
      value={value}
      onChange={(v) => {
        onChange?.(v);
        setValue(v);
      }}
      timeZone={timeZone}
      locked={locked}
      invalid={invalid}
      describedBy={describedBy}
      now={NOW}
    />
  );
}

const trigger = () => document.getElementById('when') as HTMLButtonElement;
const day = (n: number, month = 'December', year = 2026) =>
  screen.getByRole('button', { name: new RegExp(`\\b${n} ${month} ${year}\\b`) });
const open = async () => userEvent.click(trigger());

beforeEach(() => mockMatchMedia(false));

describe('WhenField', () => {
  it('names every day button so it contains the visible day number as a whole word', async () => {
    render(<Harness />);
    await open();
    const buttons = Array.from(document.querySelectorAll('#when-panel td button'));
    expect(buttons.length).toBeGreaterThan(27);
    for (const button of buttons) {
      const visible = button.textContent ?? '';
      const name = button.getAttribute('aria-label') ?? '';
      expect(name.split(/[\s,]+/)).toContain(visible);
    }
  });

  it('is closed and empty by default', () => {
    render(<Harness />);
    expect(trigger()).toHaveTextContent('Start and end');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(trigger()).toHaveAttribute('aria-controls', 'when-panel');
    expect(screen.getByText('When').tagName).toBe('LABEL');
    expect(document.getElementById('when-panel')).toBeNull();
  });

  it('opens on click, and Done closes it and focuses the trigger', async () => {
    render(<Harness />);
    await open();
    expect(document.getElementById('when-panel')).toBeInTheDocument();
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Choose the start day, then the end day')).toBeInTheDocument();
    expect(day(26)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(document.getElementById('when-panel')).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it('Escape closes it and focuses the trigger', async () => {
    render(<Harness />);
    await open();
    await userEvent.click(day(26));
    await userEvent.keyboard('{Escape}');
    expect(document.getElementById('when-panel')).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  it('names the trigger with the label and the summary', async () => {
    const { unmount } = render(<Harness />);
    expect(screen.getByRole('button', { name: 'When Start and end' })).toBe(trigger());
    unmount();
    render(
      <Harness
        initial={{
          startDate: '2026-12-26',
          startTime: '10:00',
          endDate: '2026-12-28',
          endTime: '16:00',
        }}
      />,
    );
    expect(trigger()).toHaveAccessibleName(/^When Sat 26 Dec/);
    expect(trigger()).toHaveAccessibleName(/28 Dec/);
  });

  describe('highlight matches the saved value', () => {
    const highlighted = () =>
      Array.from(document.querySelectorAll('#when-panel td[data-selected]')).map((td) =>
        Number(td.querySelector('button')?.textContent),
      );

    it('restarting after a complete range highlights exactly the new range', async () => {
      const onChange = jest.fn();
      render(<Harness onChange={onChange} />);
      await open();
      for (const n of [26, 29, 27, 31]) await userEvent.click(day(n));
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ startDate: '2026-12-27', endDate: '2026-12-31' }),
      );
      expect(highlighted()).toEqual([27, 28, 29, 30, 31]);
    });

    it('a tap before the start restarts from that day', async () => {
      render(<Harness />);
      await open();
      await userEvent.click(day(28));
      await userEvent.click(day(26));
      expect(highlighted()).toEqual([26]);
      expect(trigger()).toHaveTextContent('Sat 26 Dec');
    });

    it('the same day twice is a one-day outing and stays highlighted', async () => {
      render(<Harness />);
      await open();
      await userEvent.click(day(26));
      await userEvent.click(day(26));
      expect(highlighted()).toEqual([26]);
      expect(trigger()).toHaveTextContent('Sat 26 Dec');
    });
  });

  it('Escape closes it when focus is still on the trigger', async () => {
    render(<Harness />);
    await open();
    trigger().focus();
    await userEvent.keyboard('{Escape}');
    expect(document.getElementById('when-panel')).toBeNull();
    expect(trigger()).toHaveFocus();
  });

  describe('picking', () => {
    it('sets the start, then the end, then restarts', async () => {
      const onChange = jest.fn();
      render(<Harness onChange={onChange} />);
      await open();
      await userEvent.click(day(26));
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ startDate: '2026-12-26', endDate: '' }),
      );
      await userEvent.click(day(28));
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ startDate: '2026-12-26', endDate: '2026-12-28' }),
      );
      await userEvent.click(day(30));
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ startDate: '2026-12-30', endDate: '' }),
      );
    });

    it('a tap before the start day restarts from it', async () => {
      const onChange = jest.fn();
      render(<Harness onChange={onChange} />);
      await open();
      await userEvent.click(day(26));
      await userEvent.click(day(24));
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ startDate: '2026-12-24', endDate: '' }),
      );
    });

    it('the same day twice makes a one-day outing', async () => {
      const onChange = jest.fn();
      render(<Harness onChange={onChange} />);
      await open();
      await userEvent.click(day(26));
      await userEvent.click(day(26));
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ startDate: '2026-12-26', endDate: '2026-12-26' }),
      );
    });

    it('keeps the times when picking days', async () => {
      const onChange = jest.fn();
      render(
        <Harness
          onChange={onChange}
          initial={{ ...EMPTY, startTime: '10:07', endTime: '16:00' }}
        />,
      );
      await open();
      await userEvent.click(day(26));
      expect(onChange).toHaveBeenLastCalledWith({
        startDate: '2026-12-26',
        startTime: '10:07',
        endDate: '',
        endTime: '16:00',
      });
    });
  });

  describe('disabled days', () => {
    it('disables days before today in the zone', async () => {
      render(<Harness />);
      await open();
      expect(day(23)).toBeDisabled();
      expect(day(24)).toBeEnabled();
    });

    it('while picking the end, disables days past the 168-hour limit', async () => {
      mockMatchMedia(true);
      render(<Harness initial={{ ...EMPTY, startDate: '2026-12-26' }} />);
      await open();
      expect(day(2, 'January', 2027)).toBeEnabled();
      expect(day(3, 'January', 2027)).toBeDisabled();
    });

    it('with no start, later days are enabled', async () => {
      mockMatchMedia(true);
      render(<Harness />);
      await open();
      expect(day(3, 'January', 2027)).toBeEnabled();
    });
  });

  describe('month and today', () => {
    it('opens on the start month, or this month when empty', async () => {
      const { unmount } = render(<Harness initial={{ ...EMPTY, startDate: '2027-04-10' }} />);
      await open();
      expect(screen.getByText('April 2027')).toBeInTheDocument();
      unmount();
      render(<Harness />);
      await open();
      expect(screen.getByText('December 2026')).toBeInTheDocument();
    });

    it('marks today in the outing zone', async () => {
      const { unmount } = render(<Harness />);
      await open();
      expect(day(24).closest('td')).toHaveAttribute('data-today', 'true');
      unmount();
      render(<Harness timeZone="Pacific/Kiritimati" />);
      await open();
      expect(day(25).closest('td')).toHaveAttribute('data-today', 'true');
    });
  });

  it('renders and opens without a zone', async () => {
    render(<Harness timeZone="" />);
    await open();
    expect(day(26)).toBeEnabled();
  });

  it('shows two months when wide, one otherwise', async () => {
    mockMatchMedia(true);
    const { unmount } = render(<Harness />);
    await open();
    expect(screen.getByText('January 2027')).toBeInTheDocument();
    unmount();
    mockMatchMedia(false);
    render(<Harness />);
    await open();
    expect(screen.queryByText('January 2027')).toBeNull();
  });

  it('renders without matchMedia', async () => {
    // @ts-expect-error simulating jsdom
    delete window.matchMedia;
    render(<Harness />);
    await open();
    expect(screen.queryByText('January 2027')).toBeNull();
  });

  it('keeps an already-chosen past day selected and in the summary', async () => {
    render(<Harness initial={{ ...EMPTY, startDate: '2026-12-20' }} />);
    expect(trigger()).toHaveTextContent('Sun 20 Dec');
    await open();
    const cell = day(20).closest('td');
    expect(cell).toHaveAttribute('data-selected', 'true');
    expect(day(20)).toBeDisabled();
    expect(within(screen.getByTestId('when-summary')).getByText(/Sun 20 Dec/)).toBeInTheDocument();
  });

  describe('times', () => {
    it('passes any minute through unchanged', async () => {
      const onChange = jest.fn();
      render(<Harness onChange={onChange} />);
      await open();
      fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '10:07' } });
      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ startTime: '10:07' }));
      expect(screen.getByLabelText('Start time')).toHaveAttribute('id', 'start-time');
      expect(screen.getByLabelText('End time')).toHaveAttribute('id', 'end-time');
    });

    it('shows a value prop as it is', async () => {
      render(<Harness initial={{ ...EMPTY, startTime: '10:07' }} />);
      await open();
      expect(screen.getByLabelText('Start time')).toHaveValue('10:07');
    });
  });

  it('when locked, is disabled and cannot open', async () => {
    render(
      <Harness
        locked
        initial={{
          startDate: '2026-12-26',
          startTime: '10:00',
          endDate: '2026-12-27',
          endTime: '12:00',
        }}
      />,
    );
    expect(trigger()).toBeDisabled();
    expect(trigger()).toHaveTextContent('Sat 26 Dec');
    await open();
    expect(document.getElementById('when-panel')).toBeNull();
  });

  it('marks invalid and passes describedBy', () => {
    render(<Harness invalid describedBy="start-error end-error" />);
    expect(trigger()).toHaveAttribute('data-invalid', 'true');
    expect(trigger()).toHaveAttribute('aria-describedby', 'start-error end-error');
  });

  it('a time zone switch keeps the value and does not call onChange', () => {
    const onChange = jest.fn();
    const value = {
      startDate: '2026-12-26',
      startTime: '10:00',
      endDate: '2026-12-28',
      endTime: '16:00',
    };
    const { rerender } = render(
      <WhenField
        value={value}
        onChange={onChange}
        timeZone="America/Toronto"
        locked={false}
        invalid={false}
        now={NOW}
      />,
    );
    const before = trigger().textContent;
    rerender(
      <WhenField
        value={value}
        onChange={onChange}
        timeZone="Pacific/Honolulu"
        locked={false}
        invalid={false}
        now={NOW}
      />,
    );
    expect(trigger().textContent).toBe(before);
    expect(onChange).not.toHaveBeenCalled();
  });

  describe('look', () => {
    it('strikes through a disabled past day on the button', async () => {
      render(<Harness />);
      await open();
      const past = day(20);
      expect(past).toBeDisabled();
      expect(past.closest('td')?.className).toMatch(/_button\]:line-through/);
    });

    it('one month: the arrows are top right, before the grid in DOM order', async () => {
      render(<Harness />);
      await open();
      const nav = screen.getByRole('navigation');
      expect(nav.className).toContain('absolute');
      expect(nav.className).not.toContain('order-last');
      const grid = screen.getByRole('grid');
      expect(nav.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(screen.getByRole('button', { name: /Next Month/ }).className).toContain('h-11');
    });

    it('two months: the arrows are absolutely placed at the top right', async () => {
      mockMatchMedia(true);
      render(<Harness />);
      await open();
      const nav = screen.getByRole('navigation');
      expect(nav.className).toContain('absolute');
      expect(nav.className).toContain('right-0');
      expect(nav.className).not.toContain('order-last');
    });

    it('puts the calendar icon before the text on the trigger', () => {
      render(<Harness />);
      expect(trigger().firstElementChild?.tagName.toLowerCase()).toBe('svg');
    });

    it('shows a hint under the label when given', () => {
      render(
        <WhenField
          value={EMPTY}
          onChange={() => {}}
          timeZone="America/Toronto"
          locked
          invalid={false}
          hint="Locked"
          hintId="h1"
        />,
      );
      expect(screen.getByText('Locked')).toHaveAttribute('id', 'h1');
    });

    it('fits narrow widths: fixed-layout grid, fluid day buttons, stacked times', async () => {
      render(<Harness />);
      await open();
      expect(screen.getByRole('grid').className).toContain('table-fixed');
      expect(screen.getByRole('grid').className).toContain('w-full');
      const btn = day(28);
      expect(btn.className).toContain('w-full');
      expect(btn.className).not.toMatch(/(^|\s)w-10(\s|$)/);
      const times = document.getElementById('start-time')!.closest('.grid')!;
      expect(times.className).toContain('grid-cols-1');
      expect(times.className).toContain('min-[380px]:grid-cols-2');
    });
  });
});

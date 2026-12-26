import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import '@/testing/coordination';
import { ActionRows, type RowSpec } from './action-rows';

function Harness({ extra = [] as RowSpec[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const rows: RowSpec[] = [
    {
      kind: 'open',
      id: 'a',
      label: 'First',
      content: <button onClick={() => setOpen(null)}>Cancel A</button>,
    },
    { kind: 'open', id: 'b', label: 'Second', content: <p>Second content</p> },
    { kind: 'open', id: 'u', label: 'Urgent alert', urgent: true, content: <p>u</p> },
    ...extra,
  ];
  return <ActionRows rows={rows} open={open} onOpen={setOpen} idPrefix="t" />;
}

describe('ActionRows', () => {
  it('a row opens in place with aria-expanded and a sand background', async () => {
    render(<Harness />);
    const first = screen.getByRole('button', { name: 'First' });
    expect(first).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(first);
    expect(first).toHaveAttribute('aria-expanded', 'true');
    expect(first.closest('li')).toHaveClass('bg-sand');
    expect(first.getAttribute('aria-controls')).toBe(
      screen.getByText('Cancel A').parentElement?.id,
    );
  });

  it('opening a second row closes the first; tapping again closes; Cancel closes', async () => {
    render(<Harness />);
    const first = screen.getByRole('button', { name: 'First' });
    const second = screen.getByRole('button', { name: 'Second' });
    await userEvent.click(first);
    await userEvent.click(second);
    expect(first).toHaveAttribute('aria-expanded', 'false');
    expect(second).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(second);
    expect(second).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(first);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel A' }));
    expect(first).toHaveAttribute('aria-expanded', 'false');
  });

  it('rows are 48 px tall; an urgent row reads in coral', () => {
    render(<Harness />);
    for (const name of ['First', 'Second', 'Urgent alert']) {
      expect(screen.getByRole('button', { name })).toHaveClass('min-h-12');
    }
    expect(screen.getByRole('button', { name: 'Urgent alert' })).toHaveClass('text-coral-deep');
  });

  it('a one-tap row calls onDone after it succeeds and reads "Sent: Checking · just now" while sent', async () => {
    const onAct = jest.fn().mockResolvedValue(undefined);
    const onDone = jest.fn();
    const spec = (sent: boolean): RowSpec => ({
      kind: 'act',
      id: 'chk',
      label: 'Checking',
      sent,
      onDone,
      onAct,
    });
    const { rerender } = render(<Harness extra={[spec(false)]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Checking' }));
    expect(onAct).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    rerender(<Harness extra={[spec(true)]} />);
    expect(screen.getByText('Sent: Checking · just now')).toBeInTheDocument();
  });

  it('a go row calls its handler and opens nothing', async () => {
    const onGo = jest.fn();
    render(<Harness extra={[{ kind: 'go', id: 'g', label: 'Go there', onGo }]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Go there' }));
    expect(onGo).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Go there' })).not.toHaveAttribute('aria-expanded');
  });
});

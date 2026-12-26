import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import type { OutboxItem } from '@/lib/outbox';
import type { UseOutbox } from '@/lib/use-outbox';
import '@/testing/coordination';
import { OutboxList } from './outbox-list';

const item = (id: string, label: string): OutboxItem => ({
  id,
  kind: 'report',
  childId: 'c1',
  questionId: null,
  body: { childId: 'c1', kind: 'with_me' },
  tap: { clientRef: id, at: 0, wall: 0 },
  label,
});

function outbox(over: Partial<UseOutbox> = {}): UseOutbox {
  return {
    items: [],
    notices: [],
    enqueue: jest.fn(),
    cancel: jest.fn(),
    flush: jest.fn(),
    dismissNotice: jest.fn(),
    ...over,
  };
}

describe('OutboxList', () => {
  it('renders nothing when empty', () => {
    const { container } = render(<OutboxList outbox={outbox()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('lists the waiting items in a status region, each with Cancel', async () => {
    const o = outbox({
      items: [
        item('a', 'With me now · Mia · tapped 10:02'),
        item('b', 'Checking · Leo · tapped 10:03'),
      ],
    });
    const { container } = render(<OutboxList outbox={o} />);
    const region = screen.getByRole('status');
    expect(region).toHaveTextContent('Waiting to send (2)');
    expect(region).toHaveTextContent('With me now · Mia · tapped 10:02');
    expect(screen.getAllByRole('button', { name: /^Cancel/ })).toHaveLength(2);
    await userEvent.click(
      screen.getByRole('button', { name: 'Cancel: Checking · Leo · tapped 10:03' }),
    );
    expect(o.cancel).toHaveBeenCalledWith('b');
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });

  it('shows notices with Dismiss, even with nothing waiting', async () => {
    const o = outbox({
      notices: [
        {
          id: 'a',
          label: 'With me now · Mia · tapped 10:02',
          reason: 'answered',
          message: 'Not sent: the question was closed.',
        },
      ],
    });
    render(<OutboxList outbox={o} />);
    expect(screen.queryByText(/Waiting to send/)).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Not sent: the question was closed.');
    await userEvent.click(screen.getByRole('button', { name: /^Dismiss/ }));
    expect(o.dismissNotice).toHaveBeenCalledWith('a');
  });
});

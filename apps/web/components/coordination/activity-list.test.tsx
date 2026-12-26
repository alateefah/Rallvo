import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { ME, makeActivity, minsAgo } from '@/testing/coordination';
import { ActivityList } from './activity-list';

const base = { cursor: null, loading: false, error: false, loadMore: jest.fn() };

describe('ActivityList', () => {
  it('shows an empty state', () => {
    render(<ActivityList viewerId="p-me" entries={[]} {...base} />);
    expect(screen.getByText('Nothing shared yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show earlier' })).toBeNull();
  });

  it('lists entries with the time in mono, the words, and the quote on its own line', () => {
    const { container } = render(
      <ActivityList
        viewerId="p-me"
        entries={[
          makeActivity({ by: ME }),
          makeActivity({ id: 'update:u2', text: 'Back at noon' }),
        ]}
        {...base}
      />,
    );
    expect(screen.getByText('You posted an update')).toBeInTheDocument();
    expect(screen.getByText('Fireworks at 9:15 by the lake').tagName).toBe('Q');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(container.querySelector('time')).toHaveClass('font-home-mono');
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });

  it('marks a late entry with Sent late and the tapped time', () => {
    render(
      <ActivityList
        viewerId="p-me"
        entries={[makeActivity({ late: true, tappedAt: minsAgo(40) })]}
        {...base}
      />,
    );
    expect(screen.getByText(/Sent late · tapped \d/)).toBeInTheDocument();
  });

  it('shows Show earlier while there is a cursor and calls loadMore', async () => {
    const loadMore = jest.fn();
    render(
      <ActivityList
        viewerId="p-me"
        entries={[makeActivity()]}
        {...base}
        cursor="c1"
        loadMore={loadMore}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show earlier' }));
    expect(loadMore).toHaveBeenCalled();
  });

  it('says it could not load earlier entries and keeps the list', () => {
    render(<ActivityList viewerId="p-me" entries={[makeActivity()]} {...base} cursor="c1" error />);
    expect(screen.getByRole('alert')).toHaveTextContent('Not loaded. Try again.');
    expect(screen.getByText('Sam posted an update')).toBeInTheDocument();
  });
});

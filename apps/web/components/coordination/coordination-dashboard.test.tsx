import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/api';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import {
  makeChild,
  makeCoordination,
  makeQuestion,
  makeStatement,
  minsAgo,
} from '@/testing/coordination';
import { CoordinationDashboard } from './coordination-dashboard';

function setup(data = makeCoordination(), props: { hideWhenClosed?: boolean } = {}) {
  const call = jest.fn(async (path: string, init?: RequestInit) =>
    init?.method === 'POST' ? makeCoordination({ children: data.children }) : data,
  ) as unknown as jest.Mock;
  render(<CoordinationDashboard call={call} outingId="out-1" {...props} />);
  return call;
}

describe('CoordinationDashboard', () => {
  it('shows Right now with open questions first, then children, then closed questions', async () => {
    setup(
      makeCoordination({
        children: [makeChild()],
        questions: [
          makeQuestion({
            id: 'closed',
            status: 'unresolved',
            timeline: [
              {
                kind: 'closed',
                at: minsAgo(1),
                by: { participantId: 'p-me', displayName: 'Priya', left: false },
                outcome: 'unresolved',
                sortedWith: null,
              },
            ],
          }),
          makeQuestion({ id: 'open' }),
        ],
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Right now' })).toBeInTheDocument();
    const open = screen.getByTestId('question-open');
    const child = screen.getByTestId('child-c1');
    const closed = screen.getByTestId('question-closed');
    const follows = (a: Element, b: Element) =>
      !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(open, child)).toBe(true);
    expect(follows(child, closed)).toBe(true);
  });

  it('renders nothing for a response that is not a coordination state', async () => {
    const call = jest.fn().mockResolvedValue({ name: 'Pool day' });
    render(<CoordinationDashboard call={call} outingId="out-1" />);
    await waitFor(() => expect(call).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: 'Right now' })).toBeNull();
  });

  it('hideWhenClosed hides it when closed; otherwise it is read-only', async () => {
    const closed = makeCoordination({
      open: false,
      closedReason: 'ended',
      children: [makeChild()],
    });
    const { unmount } = render(
      <CoordinationDashboard
        call={jest.fn().mockResolvedValue(closed)}
        outingId="o"
        hideWhenClosed
      />,
    );
    await act(async () => undefined);
    expect(screen.queryByRole('heading', { name: 'Right now' })).toBeNull();
    unmount();
    render(<CoordinationDashboard call={jest.fn().mockResolvedValue(closed)} outingId="o" />);
    expect(await screen.findByRole('heading', { name: 'Right now' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'With me now' })).toBeNull();
  });

  it.each([
    [409, 'group_closed'],
    [403, 'not_a_member'],
  ])(
    'a read answered %i %s: hidden on the guest page, read-only elsewhere',
    async (status, code) => {
      jest.useFakeTimers();
      try {
        for (const hideWhenClosed of [true, false]) {
          const call = jest
            .fn()
            .mockResolvedValueOnce(makeCoordination({ children: [makeChild()] }))
            .mockRejectedValue(new ApiError(status, 'closed', code));
          const { unmount } = render(
            <CoordinationDashboard call={call} outingId="o" hideWhenClosed={hideWhenClosed} />,
          );
          await screen.findByTestId('child-c1');
          expect(screen.getByRole('button', { name: 'With me now' })).toBeInTheDocument();
          await act(async () => {
            await jest.advanceTimersByTimeAsync(5500);
          });
          expect(screen.queryByRole('button', { name: 'With me now' })).toBeNull();
          if (hideWhenClosed) {
            expect(screen.queryByRole('heading', { name: 'Right now' })).toBeNull();
          } else {
            expect(screen.getByText(/Reporting is closed/)).toBeInTheDocument();
            expect(screen.queryByText(/^No connection/)).toBeNull();
          }
          unmount();
        }
      } finally {
        jest.useRealTimers();
      }
    },
  );

  it('shows a no-connection line after a failed refresh, keeping the data', async () => {
    jest.useFakeTimers();
    try {
      const call = jest
        .fn()
        .mockResolvedValueOnce(makeCoordination({ children: [makeChild()] }))
        .mockRejectedValue(new TypeError('offline'));
      render(<CoordinationDashboard call={call} outingId="o" />);
      await screen.findByTestId('child-c1');
      await act(async () => {
        await jest.advanceTimersByTimeAsync(5500);
      });
      const status = await screen.findByText(/^No connection\. Last updated /);
      expect(status).toHaveAttribute('role', 'status');
      expect(screen.getByTestId('child-c1')).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it('announces a write through a status region and shows API errors in an alert', async () => {
    const data = makeCoordination({
      children: [makeChild({ latest: makeStatement(), state: 'seen' })],
    });
    const call = setup(data);
    await screen.findByTestId('child-c1');
    await userEvent.click(screen.getByRole('button', { name: 'I can see them' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() =>
      expect(
        screen.getByText('Update sent for Mia.', { selector: '[role="status"]' }),
      ).toBeInTheDocument(),
    );
    call.mockImplementation(async (_p: string, init?: RequestInit) => {
      if (init?.method === 'POST')
        throw new ApiError(409, 'This group has closed.', 'group_closed');
      return data;
    });
    await userEvent.click(screen.getByRole('button', { name: 'I can see them' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This group has closed.');
  });

  it('a failed write shows Not sent. Try again. and the retry reuses the clientRef', async () => {
    const data = makeCoordination({ children: [makeChild()] });
    const bodies: string[] = [];
    let fail = true;
    const call = jest.fn(async (_p: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return data;
      bodies.push(String(init.body));
      if (fail) {
        fail = false;
        throw new TypeError('offline');
      }
      return data;
    });
    render(<CoordinationDashboard call={call as never} outingId="o" />);
    await screen.findByTestId('child-c1');
    await userEvent.click(screen.getByRole('button', { name: 'I can see them' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not sent. Try again.');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(JSON.parse(bodies[1]!).clientRef).toBe(JSON.parse(bodies[0]!).clientRef);
  });

  it('every press of Where is Mia? expands and scrolls to the open question, not just the first', async () => {
    const scroll = jest.fn();
    Element.prototype.scrollIntoView = scroll;
    setup(
      makeCoordination({
        children: [makeChild({ openQuestionId: 'q1' })],
        questions: [makeQuestion({ id: 'q1' })],
      }),
    );
    await screen.findByTestId('child-c1');
    const timeline = () => screen.getByRole('button', { name: 'Timeline' });
    await userEvent.click(screen.getByRole('button', { name: 'Where is Mia?' }));
    expect(timeline()).toHaveAttribute('aria-expanded', 'true');
    expect(scroll).toHaveBeenCalledTimes(1);
    await userEvent.click(timeline());
    expect(timeline()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(screen.getByRole('button', { name: 'Where is Mia?' }));
    expect(timeline()).toHaveAttribute('aria-expanded', 'true');
    expect(scroll).toHaveBeenCalledTimes(2);
  });

  it('rendered text passes BANNED_COPY', async () => {
    setup(makeCoordination({ children: [makeChild()], questions: [makeQuestion()] }));
    const heading = await screen.findByRole('heading', { name: 'Right now' });
    expect(heading.closest('section')?.textContent).not.toMatch(BANNED_COPY);
  });
});

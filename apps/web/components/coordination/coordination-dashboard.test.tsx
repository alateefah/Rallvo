import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CoordinationResponse } from '@rallvo/shared';
import { ApiError } from '@/lib/api';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import {
  makeAlert,
  ME,
  SAM,
  makeActivity,
  makeChild,
  makeCoordination,
  makePerson,
  makeUpdate,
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

  it('a report that fails without an answer waits, then resends with the same clientRef after the next read', async () => {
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
    const list = await screen.findByText('Waiting to send (1)');
    expect(list.closest('[role="status"]')).toHaveTextContent(/I can see them · Mia · tapped \d/);
    expect(screen.queryByText('Not sent. Try again.')).toBeNull();
    // Nothing is sent on a write; only an accepted read flushes.
    expect(bodies).toHaveLength(1);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(JSON.parse(bodies[1]!).clientRef).toBe(JSON.parse(bodies[0]!).clientRef);
    await waitFor(() => expect(screen.queryByText(/Waiting to send/)).toBeNull());
  });

  it('Cancel removes a waiting item without sending it', async () => {
    const data = makeCoordination({ children: [makeChild()] });
    const call = jest.fn(async (_p: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return data;
      throw new TypeError('offline');
    });
    render(<CoordinationDashboard call={call as never} outingId="o" />);
    await screen.findByTestId('child-c1');
    await userEvent.click(screen.getByRole('button', { name: 'I can see them' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('Waiting to send (1)');
    await userEvent.click(screen.getByRole('button', { name: /^Cancel:/ }));
    expect(screen.queryByText(/Waiting to send/)).toBeNull();
  });

  it('a waiting item whose child now has an open alert is dropped with a notice, not sent', async () => {
    let data = makeCoordination({ children: [makeChild()], alertsEnabled: true });
    let posts = 0;
    const call = jest.fn(async (_p: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return data;
      posts += 1;
      throw new TypeError('offline');
    });
    render(<CoordinationDashboard call={call as never} outingId="o" />);
    await screen.findByTestId('child-c1');
    await userEvent.click(screen.getByRole('button', { name: 'I can see them' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('Waiting to send (1)');
    data = makeCoordination({
      children: [makeChild({ openAlertId: 'al1' })],
      alerts: [makeAlert()],
      alertsEnabled: true,
    });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(await screen.findByText(/There's an urgent alert for this child/)).toBeInTheDocument();
    expect(posts).toBe(1);
    expect(screen.queryByText(/Waiting to send/)).toBeNull();
  });

  it('every press of Ask: where is Mia? expands and scrolls to the open question, not just the first', async () => {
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
    await userEvent.click(screen.getByRole('button', { name: 'Ask: where is Mia?' }));
    expect(timeline()).toHaveAttribute('aria-expanded', 'true');
    expect(scroll).toHaveBeenCalledTimes(1);
    await userEvent.click(timeline());
    expect(timeline()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(screen.getByRole('button', { name: 'Ask: where is Mia?' }));
    expect(timeline()).toHaveAttribute('aria-expanded', 'true');
    expect(scroll).toHaveBeenCalledTimes(2);
  });

  it('read-only boards stack every child with no pills', async () => {
    setup(
      makeCoordination({
        open: false,
        closedReason: 'ended',
        children: [makeChild(), makeChild({ id: 'c2', name: 'Leo' })],
      }),
    );
    expect(await screen.findByTestId('child-c1')).toBeInTheDocument();
    expect(screen.getByTestId('child-c2')).toBeInTheDocument();
    expect(screen.queryByTestId('pill-c1')).toBeNull();
    expect(screen.queryByRole('button', { pressed: false })).toBeNull();
  });

  it('an ended board shows an open alert with no close rows', async () => {
    setup(
      makeCoordination({
        open: false,
        closedReason: 'ended',
        alertsEnabled: true,
        children: [makeChild()],
        alerts: [makeAlert({ canConfirmReunion: true })],
      }),
    );
    expect(await screen.findByTestId('alert-al1')).toBeInTheDocument();
    for (const name of [
      'Confirm in-person reunion',
      'Close: raised by mistake',
      'Close without resolving',
    ]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });

  describe('child pills', () => {
    const two = (over: Parameters<typeof makeChild>[0] = {}) => [
      makeChild(over),
      makeChild({ id: 'c2', name: 'Leo' }),
    ];

    it("shows one pill per child, the first selected, and only the selected child's panel", async () => {
      setup(makeCoordination({ children: two() }));
      expect(await screen.findByTestId('pill-c1')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('pill-c2')).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByTestId('child-c1')).toBeInTheDocument();
      expect(screen.queryByTestId('child-c2')).toBeNull();
      await userEvent.click(screen.getByTestId('pill-c2'));
      expect(screen.getByTestId('child-c2')).toBeInTheDocument();
      expect(screen.queryByTestId('child-c1')).toBeNull();
    });

    it('keeps the selected child across a refresh, and falls back to the first when it disappears', async () => {
      jest.useFakeTimers();
      try {
        const call = jest
          .fn()
          .mockResolvedValueOnce(makeCoordination({ children: two() }))
          .mockResolvedValueOnce(
            makeCoordination({ children: two({ state: 'seen', latest: makeStatement() }) }),
          )
          .mockResolvedValue(makeCoordination({ children: [makeChild()] }));
        render(<CoordinationDashboard call={call} outingId="o" />);
        await screen.findByTestId('child-c1');
        await userEvent.click(screen.getByTestId('pill-c2'), {
          advanceTimers: jest.advanceTimersByTime,
        });
        expect(screen.getByTestId('child-c2')).toBeInTheDocument();
        await act(async () => {
          await jest.advanceTimersByTimeAsync(5500);
        });
        expect(screen.getByTestId('child-c2')).toBeInTheDocument();
        expect(screen.getByTestId('pill-c1')).toHaveTextContent('Sam can see them');
        await act(async () => {
          await jest.advanceTimersByTimeAsync(5500);
        });
        expect(screen.getByTestId('child-c1')).toBeInTheDocument();
        expect(screen.queryByTestId('pill-c2')).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it('closed questions stay collapsed below the panel', async () => {
      setup(
        makeCoordination({
          children: [makeChild()],
          questions: [
            makeQuestion({
              id: 'closed',
              status: 'resolved',
              timeline: [
                {
                  kind: 'closed',
                  at: minsAgo(1),
                  by: { participantId: 'p-me', displayName: 'Priya', left: false },
                  outcome: 'resolved',
                  sortedWith: 'Sam',
                },
              ],
            }),
          ],
        }),
      );
      const closed = await screen.findByTestId('question-closed');
      expect(closed).toHaveTextContent('Sorted: with Sam');
      expect(within(closed).getByRole('button', { name: 'Timeline' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
    });
  });

  it('rendered text passes BANNED_COPY', async () => {
    setup(makeCoordination({ children: [makeChild()], questions: [makeQuestion()] }));
    const heading = await screen.findByRole('heading', { name: 'Right now' });
    expect(heading.closest('section')?.textContent).not.toMatch(BANNED_COPY);
  });
});

describe('CoordinationDashboard alerts and connectivity', () => {
  const follows = (a: Element, b: Element) =>
    !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const closedAlert = () =>
    makeAlert({
      id: 'old',
      status: 'mistaken',
      closedAt: minsAgo(1),
      timeline: [],
    });

  it('orders: banner, waiting list, open alerts, open questions, children, closed alerts, closed questions', async () => {
    let data = makeCoordination({
      alertsEnabled: true,
      children: [makeChild()],
      alerts: [makeAlert({ id: 'open', childId: 'c2', childName: 'Leo' }), closedAlert()],
      questions: [
        makeQuestion({ id: 'oq' }),
        makeQuestion({
          id: 'cq',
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
      ],
    });
    const call = jest.fn(async (_p: string, init?: RequestInit) => {
      if (init?.method === 'POST') throw new TypeError('offline');
      return data;
    });
    render(<CoordinationDashboard call={call as never} outingId="o" />);
    await screen.findByTestId('child-c1');
    // Put something on the waiting list and go offline so the banner and list both show.
    await userEvent.click(screen.getByRole('button', { name: 'I can see them' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('Waiting to send (1)');
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    const banner = await screen.findByText(/You're offline\./);
    const list = screen.getByText('Waiting to send (1)');
    const parts = [
      banner,
      list,
      screen.getByTestId('alert-open'),
      screen.getByTestId('question-oq'),
      screen.getByTestId('child-c1'),
      screen.getByTestId('alert-old'),
      screen.getByTestId('question-cq'),
    ];
    for (let i = 0; i < parts.length - 1; i++) {
      expect(follows(parts[i]!, parts[i + 1]!)).toBe(true);
    }
    data = makeCoordination();
  });

  it('prefixes the page title while an alert is open and restores it', async () => {
    document.title = 'Pool day';
    const data = makeCoordination({ alerts: [makeAlert()], children: [makeChild()] });
    const call = jest.fn().mockResolvedValue(data);
    const { unmount } = render(<CoordinationDashboard call={call} outingId="o" />);
    await screen.findByTestId('alert-al1');
    expect(document.title).toBe('Urgent alert · Pool day');
    unmount();
    expect(document.title).toBe('Pool day');
  });

  it('restores the title once the alert closes', async () => {
    document.title = 'Pool day';
    let data = makeCoordination({ alerts: [makeAlert()], children: [makeChild()] });
    const call = jest.fn(async () => data);
    render(<CoordinationDashboard call={call as never} outingId="o" />);
    await screen.findByTestId('alert-al1');
    expect(document.title).toBe('Urgent alert · Pool day');
    data = makeCoordination({
      alerts: [makeAlert({ status: 'unresolved', closedAt: minsAgo(0) })],
      children: [makeChild()],
    });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(document.title).toBe('Pool day'));
  });

  it('announces a newly seen open alert once, in a role="alert" region', async () => {
    let data = makeCoordination({ children: [makeChild()] });
    const call = jest.fn(async () => data);
    render(<CoordinationDashboard call={call as never} outingId="o" />);
    await screen.findByTestId('child-c1');
    expect(document.querySelector('p[role="alert"]')).toBeNull();
    data = makeCoordination({ children: [makeChild()], alerts: [makeAlert()] });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await screen.findByTestId('alert-al1');
    await waitFor(() =>
      expect(document.querySelector('p[role="alert"]')).toHaveTextContent('Urgent alert: Mia.'),
    );
    // A second alert is announced alone: the first is not announced again.
    data = makeCoordination({
      children: [makeChild()],
      alerts: [makeAlert(), makeAlert({ id: 'al2', childId: 'c2', childName: 'Leo' })],
    });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() =>
      expect(document.querySelector('p[role="alert"]')?.textContent).toBe('Urgent alert: Leo.'),
    );
  });

  it('announces a new alert again even when its text matches the last announcement', async () => {
    let data = makeCoordination({ children: [makeChild()], alerts: [makeAlert()] });
    const call = jest.fn(async () => data);
    render(<CoordinationDashboard call={call as never} outingId="o" />);
    await screen.findByTestId('alert-al1');
    await waitFor(() => expect(document.querySelector('p[role="alert"]')).not.toBeNull());
    const first = document.querySelector('p[role="alert"]');
    data = makeCoordination({
      children: [makeChild()],
      alerts: [makeAlert({ status: 'mistaken', closedAt: minsAgo(0) })],
    });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await screen.findByTestId('alert-al1');
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: /Earlier alerts/ })).not.toBeNull(),
    );
    data = makeCoordination({
      children: [makeChild()],
      alerts: [makeAlert({ id: 'al2' }), makeAlert({ status: 'mistaken', closedAt: minsAgo(0) })],
    });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await screen.findByTestId('alert-al2');
    await waitFor(() => expect(document.querySelector('p[role="alert"]')).not.toBe(first));
    expect(document.querySelector('p[role="alert"]')).toHaveTextContent('Urgent alert: Mia.');
  });

  it('the offline banner shows at once, and going online reads again', async () => {
    const data = makeCoordination({ children: [makeChild()] });
    const call = jest.fn().mockResolvedValue(data);
    render(<CoordinationDashboard call={call} outingId="o" />);
    await screen.findByTestId('child-c1');
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText(/You're offline\. Last updated \d/)).toBeInTheDocument();
    const before = call.mock.calls.length;
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(call.mock.calls.length).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByText(/You're offline/)).toBeNull());
  });

  it('"Go to the urgent alert" scrolls to the alert card', async () => {
    const scroll = jest.fn();
    Element.prototype.scrollIntoView = scroll;
    setup(
      makeCoordination({
        alertsEnabled: true,
        children: [makeChild({ openAlertId: 'al1' })],
        alerts: [makeAlert()],
      }),
    );
    await screen.findByTestId('child-c1');
    scroll.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Go to the urgent alert' }));
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBe(document.getElementById('alert-al1'));
    const heading = screen.getByRole('heading', { name: 'Urgent alert: Mia' });
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(heading).toHaveFocus();
  });

  it('shows the Urgent alert row only when alerts are on and the child has no open alert', async () => {
    setup(makeCoordination({ alertsEnabled: true, children: [makeChild()] }));
    expect(await screen.findByRole('button', { name: 'Urgent alert' })).toBeInTheDocument();
  });

  it('ended boards stack the panels with no pills, closed alerts collapsed and no raise row', async () => {
    setup(
      makeCoordination({
        open: false,
        closedReason: 'ended',
        alertsEnabled: true,
        children: [makeChild(), makeChild({ id: 'c2', name: 'Leo' })],
        alerts: [closedAlert()],
      }),
    );
    await screen.findByTestId('child-c1');
    expect(screen.queryByTestId('pill-c1')).toBeNull();
    expect(screen.getByTestId('child-c2')).toBeInTheDocument();
    expect(screen.getByText('Closed: raised by mistake')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Details' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('button', { name: 'Urgent alert' })).toBeNull();
  });

  it('with no alert open the layout has no alert parts', async () => {
    const { container } = render(
      <CoordinationDashboard
        call={jest.fn().mockResolvedValue(makeCoordination({ children: [makeChild()] }))}
        outingId="o"
      />,
    );
    await screen.findByTestId('child-c1');
    expect(container.querySelector('[aria-label="Urgent alerts"]')).toBeNull();
    expect(screen.queryByText(/Waiting to send/)).toBeNull();
    expect(document.title).not.toMatch(/Urgent alert/);
  });

  it('alert copy passes BANNED_COPY', async () => {
    setup(
      makeCoordination({
        alertsEnabled: true,
        children: [makeChild({ openAlertId: 'al1' })],
        alerts: [makeAlert({ note: 'Red hat' }), closedAlert()],
      }),
    );
    const heading = await screen.findByRole('heading', { name: 'Right now' });
    expect(heading.closest('section')?.textContent).not.toMatch(BANNED_COPY);
  });

  describe('closing banner', () => {
    const closing = (minutes: number) => ({
      endsAt: new Date(Date.now() + minutes * 60_000).toISOString(),
      timeZone: 'America/Toronto',
    });

    it('shows above Right now in the last 30 minutes', async () => {
      const data = makeCoordination({ children: [makeChild()] });
      const call = jest.fn().mockResolvedValue(data);
      render(<CoordinationDashboard call={call} outingId="o" closing={closing(20)} />);
      const heading = await screen.findByRole('heading', { name: 'Right now' });
      const note = screen.getByRole('note');
      expect(note).toHaveTextContent(/^This outing closes at \d{1,2}:\d{2} (AM|PM)\. After that/);
      expect(note.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('is hidden earlier than 30 minutes and when the board is closed', async () => {
      const open = makeCoordination({ children: [makeChild()] });
      const { unmount } = render(
        <CoordinationDashboard
          call={jest.fn().mockResolvedValue(open)}
          outingId="o"
          closing={closing(45)}
        />,
      );
      await screen.findByRole('heading', { name: 'Right now' });
      expect(screen.queryByText(/This outing closes at/)).toBeNull();
      unmount();
      const closed = makeCoordination({
        open: false,
        closedReason: 'ended',
        children: [makeChild()],
      });
      render(
        <CoordinationDashboard
          call={jest.fn().mockResolvedValue(closed)}
          outingId="o"
          closing={closing(10)}
        />,
      );
      await screen.findByRole('heading', { name: 'Right now' });
      expect(screen.queryByText(/This outing closes at/)).toBeNull();
    });
  });
});

describe('CoordinationDashboard tabs, update and people', () => {
  const follows = (a: Element, b: Element) =>
    !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('Now is selected on load; order: questions, update, children, Post a new update, closed questions', async () => {
    setup(
      makeCoordination({
        children: [makeChild()],
        questions: [makeQuestion({ id: 'open' })],
        update: makeUpdate(),
      }),
    );
    expect(await screen.findByRole('tab', { name: 'Now', selected: true })).toBeInTheDocument();
    const q = screen.getByTestId('question-open');
    const u = screen.getByTestId('update-u1');
    const child = screen.getByTestId('child-c1');
    const post = screen.getByRole('button', { name: 'Post a new update' });
    expect(follows(q, u)).toBe(true);
    expect(follows(u, child)).toBe(true);
    expect(follows(child, post)).toBe(true);
  });

  it('open alerts, the connection banner and the waiting list sit above the tabs and show on both tabs', async () => {
    setup(
      makeCoordination({
        children: [makeChild()],
        alertsEnabled: true,
        alerts: [makeAlert()],
      }),
    );
    const tabs = await screen.findByRole('tablist');
    const alerts = screen.getByRole('list', { name: 'Urgent alerts' });
    expect(follows(alerts, tabs)).toBe(true);
    await userEvent.click(screen.getByRole('tab', { name: 'Activity' }));
    expect(screen.getByRole('list', { name: 'Urgent alerts' })).toBeVisible();
    expect(screen.getByText('Nothing shared yet.')).toBeInTheDocument();
  });

  it('the tab choice survives a refresh', async () => {
    jest.useFakeTimers();
    try {
      const call = jest.fn().mockResolvedValue(makeCoordination({ children: [makeChild()] }));
      render(<CoordinationDashboard call={call} outingId="o" />);
      await act(async () => undefined);
      await userEvent
        .setup({ advanceTimers: jest.advanceTimersByTime })
        .click(screen.getByRole('tab', { name: 'Activity' }));
      await act(async () => {
        jest.advanceTimersByTime(60_000);
      });
      expect(screen.getByRole('tab', { name: 'Activity' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('Activity lists entries and loads earlier pages with Show earlier', async () => {
    const older = makeActivity({ id: 'update:old', text: 'Old news', at: minsAgo(90) });
    const call = jest.fn(async (path: string) =>
      path.includes('/activity?cursor=')
        ? { entries: [older], cursor: null }
        : makeCoordination({
            children: [makeChild()],
            activity: [makeActivity({ by: ME })],
            activityCursor: 'c1',
          }),
    ) as unknown as jest.Mock;
    render(<CoordinationDashboard call={call} outingId="out-1" />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Activity' }));
    expect(screen.getByText('You posted an update')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show earlier' }));
    expect(await screen.findByText('Old news')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show earlier' })).toBeNull();
    expect(call.mock.calls.some(([p]) => String(p).endsWith('/activity?cursor=c1'))).toBe(true);
  });

  it('people cards show only when there are no children; with children the pills show instead', async () => {
    const people = [makePerson({ participant: SAM, state: 'posted' })];
    const { unmount } = render(
      <CoordinationDashboard
        call={jest.fn().mockResolvedValue(makeCoordination({ people, update: makeUpdate() }))}
        outingId="o"
      />,
    );
    expect(await screen.findByText('Posted the update')).toBeInTheDocument();
    expect(screen.getByText('No children added yet.')).toBeInTheDocument();
    unmount();
    render(
      <CoordinationDashboard
        call={jest
          .fn()
          .mockResolvedValue(
            makeCoordination({ people, children: [makeChild()], update: makeUpdate() }),
          )}
        outingId="o"
      />,
    );
    await screen.findByTestId('child-c1');
    expect(screen.queryByText('Posted the update')).toBeNull();
  });

  it('read-only: no Post a new update row and the update has no actions', async () => {
    setup(
      makeCoordination({
        open: false,
        closedReason: 'ended',
        children: [makeChild()],
        update: makeUpdate({ viewerCanReply: false, viewerCanClose: false }),
      }),
    );
    await screen.findByTestId('update-u1');
    expect(screen.queryByRole('button', { name: 'Post a new update' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reply' })).toBeNull();
  });

  it('posting an update from the board sends it', async () => {
    const call = setup(makeCoordination({ children: [makeChild()] }));
    await userEvent.click(await screen.findByRole('button', { name: 'Post a new update' }));
    await userEvent.type(screen.getByLabelText('Your update'), 'Meet at the gate');
    await userEvent.click(screen.getByRole('button', { name: 'Post update' }));
    await waitFor(() =>
      expect(call.mock.calls.some(([p]) => String(p).endsWith('/coordination/updates'))).toBe(true),
    );
  });

  it('rendered text on both tabs passes BANNED_COPY', async () => {
    const { container } = render(
      <CoordinationDashboard
        call={jest.fn().mockResolvedValue(
          makeCoordination({
            people: [makePerson({ state: 'idle' })],
            update: makeUpdate({ viewerCanClose: true }),
            activity: [makeActivity()],
          }),
        )}
        outingId="o"
      />,
    );
    await screen.findByTestId('update-u1');
    expect(container.textContent).not.toMatch(BANNED_COPY);
    await userEvent.click(screen.getByRole('tab', { name: 'Activity' }));
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });

  it('a reply row in progress resets when a newer update arrives', async () => {
    jest.useFakeTimers();
    try {
      let current = makeCoordination({ children: [makeChild()], update: makeUpdate({ id: 'uA' }) });
      const call = jest.fn(async () => current) as unknown as jest.Mock;
      render(<CoordinationDashboard call={call} outingId="o" />);
      await act(async () => undefined);
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.click(screen.getByRole('button', { name: 'Reply' }));
      await user.click(screen.getByRole('button', { name: "I'm in" }));
      expect(screen.getByLabelText('Add a note (optional)')).toBeInTheDocument();
      current = makeCoordination({
        children: [makeChild()],
        update: makeUpdate({ id: 'uB', text: 'Bus leaves at 10' }),
      });
      await act(async () => {
        jest.advanceTimersByTime(60_000);
      });
      expect(screen.getByTestId('update-uB')).toBeInTheDocument();
      expect(screen.queryByLabelText('Add a note (optional)')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('Show earlier pages are released when the person leaves the Activity tab', async () => {
    const older = makeActivity({ id: 'update:old', text: 'Old news', at: minsAgo(90) });
    const call = jest.fn(async (path: string) =>
      path.includes('/activity?cursor=')
        ? { entries: [older], cursor: null }
        : makeCoordination({
            children: [makeChild()],
            activity: [makeActivity({ by: ME })],
            activityCursor: 'c1',
          }),
    ) as unknown as jest.Mock;
    render(<CoordinationDashboard call={call} outingId="o" />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Activity' }));
    await userEvent.click(screen.getByRole('button', { name: 'Show earlier' }));
    expect(await screen.findByText('Old news')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Now' }));
    await userEvent.click(screen.getByRole('tab', { name: 'Activity' }));
    expect(screen.queryByText('Old news')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show earlier' })).toBeInTheDocument();
  });

  it('does not crash on a read from an older API that lacks people, update and activity', async () => {
    const old = makeCoordination({ children: [] }) as Partial<CoordinationResponse>;
    delete old.people;
    delete old.update;
    delete old.activity;
    delete old.activityCursor;
    render(<CoordinationDashboard call={jest.fn().mockResolvedValue(old)} outingId="o" />);
    expect(await screen.findByRole('heading', { name: 'Right now' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Activity' }));
    expect(screen.getByText('Nothing shared yet.')).toBeInTheDocument();
  });

  it("the poster's people card shows when the update was posted", async () => {
    render(
      <CoordinationDashboard
        call={jest.fn().mockResolvedValue(
          makeCoordination({
            people: [makePerson({ participant: SAM, state: 'posted' })],
            update: makeUpdate({ at: '2026-12-25T21:02:00.000Z' }),
          }),
        )}
        outingId="o"
      />,
    );
    const card = (await screen.findByText('Posted the update')).closest('li') as HTMLElement;
    expect(card).toHaveTextContent(/\d{1,2}:02/);
  });
});

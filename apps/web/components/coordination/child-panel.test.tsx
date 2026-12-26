import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/api';
import { URGENT_HELP } from '@/lib/coordination';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import {
  ME,
  NOW,
  SAM,
  makeChild,
  makeCoordination,
  makeCtx,
  makeStatement,
  minsAgo,
} from '@/testing/coordination';
import { ChildPanel } from './child-panel';

const renderCard = (child = makeChild(), ctx = makeCtx()) =>
  render(<ChildPanel child={child} ctx={ctx} />);
const row = (name: string) => screen.getByRole('button', { name });

describe('ChildPanel badge states', () => {
  it('with', () => {
    renderCard(
      makeChild({
        state: 'with',
        withNow: [{ participantId: 'p-sam', displayName: 'Sam', since: minsAgo(3) }],
        latest: makeStatement({ kind: 'with_me', at: minsAgo(3), place: 'by the steps' }),
      }),
    );
    expect(screen.getByTestId('status-c1')).toHaveTextContent('With Sam');
    expect(screen.getByText(/Sam is with Mia, by the steps · 3 min ago/)).toBeInTheDocument();
  });

  it('seen', () => {
    renderCard(makeChild({ state: 'seen', latest: makeStatement() }));
    expect(screen.getByTestId('status-c1')).toHaveTextContent('Sam can see them');
  });

  it('earlier', () => {
    renderCard(makeChild({ state: 'earlier', latest: makeStatement({ kind: 'saw_earlier' }) }));
    expect(screen.getByTestId('status-c1')).toHaveTextContent('Sam saw them earlier');
  });

  it('past state: neutral badge with the time in past tense, no label, no warning styling, no Ask for an update', () => {
    renderCard(
      makeChild({ state: 'stale', latest: makeStatement({ at: minsAgo(40), kind: 'can_see' }) }),
    );
    const card = screen.getByTestId('child-c1');
    expect(card).not.toHaveClass('border-dashed');
    expect(card.innerHTML).not.toMatch(/stale|out of date/i);
    const badge = screen.getByTestId('status-c1');
    expect(badge).toHaveTextContent('Sam saw them · 40 min ago');
    expect(badge).toHaveClass('bg-mist', 'text-slate');
    expect(badge.querySelector('svg')).toBeNull();
    expect(card.textContent).not.toMatch(/ask for an update/i);
    expect(screen.getByText(/Sam could see Mia · 40 min ago/)).toBeInTheDocument();
  });

  it('unclaimed and none', () => {
    const { unmount } = renderCard(
      makeChild({ state: 'unclaimed', latest: makeStatement({ kind: 'no_longer' }) }),
    );
    expect(screen.getByTestId('status-c1')).toHaveTextContent("No one has said they're with them");
    unmount();
    renderCard(makeChild());
    expect(screen.getByTestId('status-c1')).toHaveTextContent('No update yet');
  });

  it('the line names the sighting the badge fell back to, not the lapsed claim', () => {
    const alex = { participantId: 'p-alex', displayName: 'Alex', left: false };
    renderCard(
      makeChild({
        state: 'with',
        withNow: [{ participantId: 'p-sam', displayName: 'Sam', since: minsAgo(20) }],
        latest: makeStatement({ kind: 'with_me', at: minsAgo(20), receivedAt: minsAgo(20) }),
        others: [makeStatement({ id: 's2', by: alex, kind: 'can_see', at: minsAgo(3) })],
      }),
    );
    expect(screen.getByTestId('status-c1')).toHaveTextContent('Alex can see them');
    expect(screen.getByText(/^Alex can see Mia · 3 min ago/)).toBeInTheDocument();
    expect(screen.queryByText(/Also: Alex/)).toBeNull();
  });

  it('keeps the lapsed claim on the card, first under Also, when the badge falls back', () => {
    const alex = { participantId: 'p-alex', displayName: 'Alex', left: false };
    const jo = { participantId: 'p-jo', displayName: 'Jo', left: false };
    renderCard(
      makeChild({
        state: 'with',
        withNow: [{ participantId: 'p-sam', displayName: 'Sam', since: minsAgo(20) }],
        latest: makeStatement({ kind: 'with_me', at: minsAgo(20), receivedAt: minsAgo(20) }),
        others: [
          makeStatement({
            id: 's2',
            by: alex,
            kind: 'can_see',
            at: minsAgo(3),
            receivedAt: minsAgo(3),
          }),
          makeStatement({
            id: 's3',
            by: jo,
            kind: 'saw_earlier',
            at: minsAgo(5),
            receivedAt: minsAgo(5),
          }),
        ],
        othersMore: 1,
      }),
    );
    const also = screen.getAllByText(/^Also: /).map((p) => p.textContent);
    expect(also).toEqual([
      expect.stringMatching(/^Also: Sam was with Mia · 20 min ago/),
      expect.stringMatching(/^Also: Jo saw Mia earlier/),
    ]);
    expect(screen.getByText('and 1 more')).toBeInTheDocument();
  });

  it('does not repeat the latest under Also when the line already shows it', () => {
    renderCard(makeChild({ state: 'seen', latest: makeStatement() }));
    expect(screen.queryByText(/^Also: /)).toBeNull();
  });

  it('shows no line when only adults who left reported (unclaimed, no latest)', () => {
    renderCard(
      makeChild({
        state: 'unclaimed',
        latest: null,
        recent: [makeStatement({ by: { ...SAM, left: true }, kind: 'with_me' })],
      }),
    );
    expect(screen.getByTestId('status-c1')).toHaveTextContent("No one has said they're with them");
    expect(screen.queryByText(/Nobody has reported/)).toBeNull();
  });

  it('says nobody has reported when there is nothing at all', () => {
    renderCard(makeChild());
    expect(screen.getByText('Nobody has reported on Mia yet')).toBeInTheDocument();
  });

  it('lists Also: lines for the other statements', () => {
    renderCard(
      makeChild({
        state: 'with',
        withNow: [{ participantId: 'p-sam', displayName: 'Sam', since: minsAgo(3) }],
        latest: makeStatement({ kind: 'with_me', at: minsAgo(3) }),
        others: [makeStatement({ id: 's2', by: ME, kind: 'can_see', at: minsAgo(6) })],
      }),
    );
    expect(screen.getByText(/Also: You can see Mia · 6 min ago/)).toBeInTheDocument();
  });

  it('rendered text passes BANNED_COPY', () => {
    const { container } = renderCard(
      makeChild({ state: 'stale', latest: makeStatement({ at: minsAgo(40) }) }),
    );
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });
});

describe('ChildPanel action rows', () => {
  it('lists the rows in order, as buttons with aria-expanded, 48 px tall', () => {
    renderCard(makeChild({ viewerCanEndClaim: true }));
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names).toEqual([
      'With me now',
      'I can see them',
      'I saw them earlier',
      'No longer with me',
      'Ask: where is Mia?',
      'Recent reports',
    ]);
    for (const b of screen.getAllByRole('button')) {
      expect(b).toHaveAttribute('aria-expanded', 'false');
      expect(b).toHaveClass('min-h-12');
    }
  });

  it('shows no Urgent alert row while alerts are off', () => {
    renderCard(makeChild());
    expect(screen.queryByRole('button', { name: /urgent/i })).toBeNull();
  });

  it('No longer with me shows only when viewerCanEndClaim', () => {
    const { unmount } = renderCard(makeChild());
    expect(screen.queryByRole('button', { name: 'No longer with me' })).toBeNull();
    unmount();
    renderCard(makeChild({ viewerCanEndClaim: true }));
    expect(row('No longer with me')).toBeInTheDocument();
  });

  it('a row opens in place, a second row closes the first, Cancel closes', async () => {
    renderCard();
    await userEvent.click(row('With me now'));
    expect(row('With me now')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByText(/15 minutes/)).toBeNull();
    await userEvent.click(row('I can see them'));
    expect(row('With me now')).toHaveAttribute('aria-expanded', 'false');
    expect(row('I can see them')).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(row('I can see them')).toHaveAttribute('aria-expanded', 'false');
  });

  it('I saw them earlier shows the roughly-when choices', async () => {
    renderCard();
    await userEvent.click(row('I saw them earlier'));
    expect(screen.getAllByRole('radio')).toHaveLength(6);
    expect(screen.getByLabelText('Where? (optional)')).toBeInTheDocument();
  });

  it('No longer with me: Send / Cancel only, and Send posts no_longer', async () => {
    const call = jest.fn().mockResolvedValue(makeCoordination());
    renderCard(makeChild({ viewerCanEndClaim: true }), makeCtx({ call }));
    await userEvent.click(row('No longer with me'));
    expect(screen.queryByLabelText('Where? (optional)')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(JSON.parse(call.mock.calls[0][1].body)).toMatchObject({ kind: 'no_longer' });
  });

  it('Recent reports lists at most 10', async () => {
    const recent = Array.from({ length: 12 }, (_, i) =>
      makeStatement({ id: `s${i}`, place: `spot${i}` }),
    );
    renderCard(makeChild({ recent }));
    await userEvent.click(row('Recent reports'));
    expect(screen.getAllByText(/Sam can see Mia, spot/)).toHaveLength(10);
  });

  it('Recent reports says No reports yet', async () => {
    renderCard();
    await userEvent.click(row('Recent reports'));
    expect(screen.getByText('No reports yet.')).toBeInTheDocument();
  });

  it('read-only: only Recent reports', async () => {
    renderCard(makeChild({ viewerCanEndClaim: true }), makeCtx({ canAct: false }));
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Recent reports']);
    await userEvent.click(row('Recent reports'));
    expect(screen.getByText('No reports yet.')).toBeInTheDocument();
  });

  it('With me now: posts the report with the place and applies the response', async () => {
    const response = makeCoordination();
    const call = jest.fn().mockResolvedValue(response);
    const ctx = makeCtx({ call });
    renderCard(makeChild(), ctx);
    await userEvent.click(row('With me now'));
    await userEvent.type(screen.getByLabelText('Where? (optional)'), 'pool');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    const [path, init] = call.mock.calls[0];
    expect(path).toBe('/outings/out-1/coordination/reports');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ childId: 'c1', kind: 'with_me', place: 'pool' });
    expect(body.clientRef).toEqual(expect.any(String));
    expect(ctx.apply).toHaveBeenCalledWith(response, expect.any(String));
    expect(row('With me now')).toHaveAttribute('aria-expanded', 'false');
  });

  it('Ask: where is Mia? opens the existing question when one is open', async () => {
    const ctx = makeCtx();
    renderCard(makeChild({ openQuestionId: 'q9' }), ctx);
    await userEvent.click(row('Ask: where is Mia?'));
    expect(ctx.openQuestion).toHaveBeenCalledWith('q9');
    expect(ctx.call).not.toHaveBeenCalled();
  });

  it('Ask: where is Mia? asks with Ask everyone, then opens the question the response carries', async () => {
    const response = makeCoordination({ children: [makeChild({ openQuestionId: 'q-new' })] });
    const call = jest.fn().mockResolvedValue(response);
    const ctx = makeCtx({ call });
    renderCard(makeChild(), ctx);
    await userEvent.click(row('Ask: where is Mia?'));
    expect(
      screen.getByText('Everyone else in the group is asked and gets a notification.'),
    ).toBeInTheDocument();
    const sheet = screen.getByRole('group', { name: 'Where is Mia?' });
    await userEvent.type(within(sheet).getByLabelText('Your question (optional)'), 'At the pool?');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Ask everyone' }));
    expect(call.mock.calls[0][0]).toBe('/outings/out-1/coordination/questions');
    expect(JSON.parse(call.mock.calls[0][1].body)).toMatchObject({
      childId: 'c1',
      text: 'At the pool?',
    });
    expect(ctx.openQuestion).toHaveBeenCalledWith('q-new');
  });
});

void NOW;
void SAM;

describe('ChildPanel urgent alert and the waiting list', () => {
  const alertsOn = (over = {}) => makeCtx({ alertsEnabled: true, ...over });

  it('Urgent alert is the last row (coral) when alerts are on and the child has no open alert', () => {
    renderCard(makeChild(), alertsOn());
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names.at(-1)).toBe('Urgent alert');
    expect(row('Urgent alert')).toHaveClass('text-coral-deep', 'min-h-12');
  });

  it('opens the raise form in place with the guidance first', async () => {
    renderCard(makeChild(), alertsOn());
    await userEvent.click(row('Urgent alert'));
    expect(row('Urgent alert')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('urgent-help')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send urgent alert' })).toBeInTheDocument();
  });

  it('with an open alert the row reads "Go to the urgent alert" and scrolls to it', async () => {
    const ctx = alertsOn({ openAlertId: () => 'al7' });
    renderCard(makeChild({ openAlertId: 'al7' }), ctx);
    expect(screen.queryByRole('button', { name: 'Urgent alert' })).toBeNull();
    await userEvent.click(row('Go to the urgent alert'));
    expect(ctx.goToAlert).toHaveBeenCalledWith('al7');
  });

  it('read-only boards show no raise row', () => {
    renderCard(makeChild(), alertsOn({ canAct: false }));
    expect(screen.queryByRole('button', { name: /urgent/i })).toBeNull();
  });

  it('an ordinary report that fails without an answer goes on the waiting list and the row closes', async () => {
    const ctx = makeCtx({ call: jest.fn().mockRejectedValue(new TypeError('network')) });
    renderCard(makeChild(), ctx);
    await userEvent.click(row('With me now'));
    await userEvent.type(screen.getByLabelText('Where? (optional)'), 'pool');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(ctx.enqueue).toHaveBeenCalledTimes(1);
    const item = (ctx.enqueue as jest.Mock).mock.calls[0][0];
    expect(item).toMatchObject({
      kind: 'report',
      childId: 'c1',
      questionId: null,
      body: { childId: 'c1', kind: 'with_me', place: 'pool' },
    });
    expect(item.id).toBe(item.tap.clientRef);
    expect(item.label).toMatch(/^With me now · Mia · tapped \d/);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(row('With me now')).toHaveAttribute('aria-expanded', 'false');
    expect(ctx.apply).not.toHaveBeenCalled();
  });

  it('an answered error is not queued: it shows the message', async () => {
    const ctx = makeCtx({
      call: jest
        .fn()
        .mockRejectedValue(new ApiError(409, 'This group has closed.', 'group_closed')),
    });
    renderCard(makeChild(), ctx);
    await userEvent.click(row('I can see them'));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This group has closed.');
    expect(ctx.enqueue).not.toHaveBeenCalled();
  });

  it('a report about a child with an open alert is urgent: guidance and Try again, never queued', async () => {
    const ctx = alertsOn({
      call: jest.fn().mockRejectedValue(new TypeError('network')),
      openAlertId: () => 'al1',
    });
    renderCard(makeChild({ openAlertId: 'al1' }), ctx);
    await userEvent.click(row('I can see them'));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Not sent.');
    expect(alert).toHaveTextContent(URGENT_HELP);
    expect(ctx.enqueue).not.toHaveBeenCalled();
  });

  it('Ask: a failure without an answer keeps the manual "Not sent. Try again." and is never queued', async () => {
    const ctx = makeCtx({ call: jest.fn().mockRejectedValue(new TypeError('network')) });
    renderCard(makeChild(), ctx);
    await userEvent.click(row('Ask: where is Mia?'));
    await userEvent.click(screen.getByRole('button', { name: 'Ask everyone' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not sent. Try again.');
    expect(ctx.enqueue).not.toHaveBeenCalled();
  });
});

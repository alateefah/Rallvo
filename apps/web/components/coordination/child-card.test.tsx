import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
import { ChildCard } from './child-card';

const renderCard = (child = makeChild(), ctx = makeCtx()) =>
  render(
    <ul>
      <ChildCard child={child} ctx={ctx} />
    </ul>,
  );

describe('ChildCard badge states', () => {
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

  it('stale: dashed card, clock, "Out of date" for screen readers, Ask for an update.', () => {
    renderCard(
      makeChild({ state: 'stale', latest: makeStatement({ at: minsAgo(40), kind: 'can_see' }) }),
    );
    expect(screen.getByTestId('child-c1')).toHaveClass('border-dashed');
    expect(screen.getByTestId('status-c1')).toHaveTextContent('Out of date');
    expect(screen.getByText(/Ask for an update\./)).toBeInTheDocument();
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

describe('ChildCard actions and More', () => {
  it('shows the report buttons and Where is Mia? on the card, without More', () => {
    renderCard(makeChild());
    for (const name of ['With me now', 'I can see them', 'I saw them earlier', 'Where is Mia?']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('More only toggles Recent reports, with aria-expanded', async () => {
    renderCard(makeChild({ recent: [makeStatement({ place: 'pool' })] }));
    const more = screen.getByRole('button', { name: 'More' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Recent reports')).toBeNull();
    await userEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Recent reports')).toBeInTheDocument();
    expect(screen.getByText(/Sam can see Mia, pool/)).toBeInTheDocument();
    await userEvent.click(more);
    expect(screen.queryByText('Recent reports')).toBeNull();
    expect(screen.getByRole('button', { name: 'With me now' })).toBeInTheDocument();
  });

  it('a report takes two taps: the button, then Send', async () => {
    const call = jest.fn().mockResolvedValue(makeCoordination());
    renderCard(makeChild(), makeCtx({ call }));
    await userEvent.click(screen.getByRole('button', { name: 'With me now' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(call).toHaveBeenCalledTimes(1);
    expect(JSON.parse(call.mock.calls[0][1].body)).toMatchObject({ kind: 'with_me' });
  });

  it('shows No longer with me only when viewerCanEndClaim', async () => {
    const { unmount } = renderCard(makeChild());
    expect(screen.queryByRole('button', { name: 'No longer with me' })).toBeNull();
    unmount();
    renderCard(makeChild({ viewerCanEndClaim: true }));
    expect(screen.getByRole('button', { name: 'No longer with me' })).toBeInTheDocument();
  });

  it('read-only: no action buttons, but More still shows recent reports', async () => {
    renderCard(makeChild({ viewerCanEndClaim: true }), makeCtx({ canAct: false }));
    for (const name of [
      'With me now',
      'I can see them',
      'I saw them earlier',
      'No longer with me',
      'Where is Mia?',
    ]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getByText('Recent reports')).toBeInTheDocument();
  });

  it('With me now: sheet, then posts the report and applies the response', async () => {
    const response = makeCoordination();
    const call = jest.fn().mockResolvedValue(response);
    const ctx = makeCtx({ call });
    renderCard(makeChild(), ctx);
    await userEvent.click(screen.getByRole('button', { name: 'With me now' }));
    await userEvent.type(screen.getByLabelText('Where? (optional)'), 'pool');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    const [path, init] = call.mock.calls[0];
    expect(path).toBe('/outings/out-1/coordination/reports');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ childId: 'c1', kind: 'with_me', place: 'pool' });
    expect(body.clientRef).toEqual(expect.any(String));
    expect(ctx.apply).toHaveBeenCalledWith(response, expect.any(String));
  });

  it('Where is Mia? opens the existing question when one is open', async () => {
    const ctx = makeCtx();
    renderCard(makeChild({ openQuestionId: 'q9' }), ctx);
    await userEvent.click(screen.getByRole('button', { name: 'Where is Mia?' }));
    expect(ctx.openQuestion).toHaveBeenCalledWith('q9');
    expect(ctx.call).not.toHaveBeenCalled();
  });

  it('Where is Mia? asks, then opens the question the response carries', async () => {
    const response = makeCoordination({
      children: [makeChild({ openQuestionId: 'q-new' })],
    });
    const call = jest.fn().mockResolvedValue(response);
    const ctx = makeCtx({ call });
    renderCard(makeChild(), ctx);
    await userEvent.click(screen.getByRole('button', { name: 'Where is Mia?' }));
    const sheet = screen.getByRole('group', { name: 'Where is Mia?' });
    await userEvent.type(within(sheet).getByLabelText('Your question (optional)'), 'At the pool?');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Send' }));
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

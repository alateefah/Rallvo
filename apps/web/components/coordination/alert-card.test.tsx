import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AlertView } from '@rallvo/shared';
import { ApiError } from '@/lib/api';
import { URGENT_HELP } from '@/lib/coordination';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import {
  ME,
  SAM,
  makeAlert,
  makeAlertPerson,
  makeAlertResponse,
  makeCoordination,
  makeCtx,
  minsAgo,
} from '@/testing/coordination';
import { AlertCard } from './alert-card';

const renderCard = (a: AlertView = makeAlert(), ctx = makeCtx()) =>
  render(
    <ul>
      <AlertCard alert={a} ctx={ctx} />
    </ul>,
  );
const bodyOf = (ctx: ReturnType<typeof makeCtx>) =>
  JSON.parse(String(((ctx.call as jest.Mock).mock.calls[0] as [string, RequestInit])[1].body));
const pathOf = (ctx: ReturnType<typeof makeCtx>) =>
  (ctx.call as jest.Mock).mock.calls[0]![0] as string;
const closed = (over: Partial<AlertView> = {}) =>
  makeAlert({
    status: 'reunited',
    reunitedWith: 'Sam',
    closedAt: minsAgo(1),
    closedBy: SAM,
    timeline: [
      { kind: 'raised', at: minsAgo(5), by: ME, note: null },
      { kind: 'closed', at: minsAgo(1), by: SAM, outcome: 'reunited', reunitedWith: 'Sam' },
    ],
    ...over,
  });

describe('AlertCard (open)', () => {
  it('shows the heading, raised-by line, note, last seen, guidance, counts and people', () => {
    renderCard(
      makeAlert({
        note: 'Red hat',
        lastSeen: { kind: 'can_see', place: 'by the steps', at: minsAgo(4), by: SAM },
        respondedCount: 1,
        people: [
          makeAlertPerson({
            latest: makeAlertResponse({ kind: 'checking' }),
          }),
          makeAlertPerson({ by: { participantId: 'p-jo', displayName: 'Jo', left: false } }),
        ],
      }),
    );
    expect(screen.getByRole('heading', { name: 'Urgent alert: Mia' })).toBeInTheDocument();
    expect(screen.getByText(/^Raised by you · /)).toBeInTheDocument();
    expect(screen.getByText('Red hat').tagName).toBe('BLOCKQUOTE');
    expect(screen.getByText(/Last reported: Sam could see them, by the steps/)).toBeInTheDocument();
    expect(screen.getByTestId('urgent-help')).toHaveTextContent(URGENT_HELP);
    expect(screen.getByText('1 of 2 responded')).toBeInTheDocument();
    expect(screen.getByText(/Sam: I'm checking/)).toBeInTheDocument();
    expect(screen.getByText('Jo: No response yet')).toBeInTheDocument();
  });

  it('says "No reports yet" and marks a late raise', () => {
    renderCard(makeAlert({ late: true, raisedBy: SAM }));
    expect(screen.getByText('No reports yet')).toBeInTheDocument();
    expect(screen.getByText(/^Raised by Sam · .*Sent late: tapped/)).toBeInTheDocument();
  });

  it('managers see the notification label per person; others see none', () => {
    const { unmount } = renderCard(
      makeAlert({
        people: [makeAlertPerson({ notification: { state: 'sent', at: minsAgo(2) } })],
      }),
    );
    expect(screen.getByText(/Notification sent \d/)).toBeInTheDocument();
    unmount();
    renderCard(makeAlert({ people: [makeAlertPerson()] }));
    expect(screen.queryByText(/Notification|Reached|Sending/)).toBeNull();
  });

  it('has the six responses as 48 px rows, then the close rows by permission', () => {
    renderCard();
    for (const name of [
      'Acknowledge',
      "I'm checking",
      'I can see them now',
      'I saw them earlier',
      "I'm with them",
      'I told venue staff',
      'Confirm in-person reunion',
      'Close: raised by mistake',
      'Close without resolving',
      'Timeline',
    ]) {
      expect(screen.getByRole('button', { name })).toHaveClass('min-h-12');
    }
  });

  it('a viewer who cannot close sees no close rows, and a disabled reunion row with its reason', () => {
    renderCard(makeAlert({ viewerCanClose: false, canConfirmReunion: false }));
    expect(screen.queryByRole('button', { name: 'Close: raised by mistake' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close without resolving' })).toBeNull();
    const reunion = screen.getByRole('button', { name: 'Confirm in-person reunion' });
    expect(reunion).toBeDisabled();
    expect(screen.getByText("Tap I'm with them when the child is with you.")).toBeInTheDocument();
    expect(reunion).toHaveAccessibleDescription("Tap I'm with them when the child is with you.");
  });

  it('the reunion row is enabled when the viewer can confirm', async () => {
    const reply = makeCoordination();
    const ctx = makeCtx({ call: jest.fn().mockResolvedValue(reply) });
    renderCard(makeAlert({ canConfirmReunion: true }), ctx);
    await userEvent.click(screen.getByRole('button', { name: 'Confirm in-person reunion' }));
    expect(pathOf(ctx)).toBe('/outings/out-1/coordination/alerts/al1/close');
    expect(bodyOf(ctx)).toMatchObject({ outcome: 'reunited' });
    expect(ctx.apply).toHaveBeenCalledWith(reply, 'Reunion confirmed for Mia.');
  });

  it('Acknowledge sends in one tap and the row shows "Sent: ..." until the next read', async () => {
    const ctx = makeCtx({ call: jest.fn().mockResolvedValue(makeCoordination()) });
    const { rerender } = renderCard(makeAlert(), ctx);
    await userEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
    expect(pathOf(ctx)).toBe('/outings/out-1/coordination/alerts/al1/responses');
    expect(bodyOf(ctx)).toMatchObject({ kind: 'acknowledge' });
    expect(
      await screen.findByRole('button', { name: 'Sent: Acknowledge · just now' }),
    ).toBeInTheDocument();
    rerender(
      <ul>
        <AlertCard alert={makeAlert()} ctx={{ ...ctx, reads: 1 }} />
      </ul>,
    );
    expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeInTheDocument();
  });

  it('"I can see them now" opens a place field and sends it', async () => {
    const ctx = makeCtx({ call: jest.fn().mockResolvedValue(makeCoordination()) });
    renderCard(makeAlert(), ctx);
    await userEvent.click(screen.getByRole('button', { name: 'I can see them now' }));
    await userEvent.type(screen.getByLabelText('Where? (optional)'), 'by the slide');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(bodyOf(ctx)).toMatchObject({ kind: 'can_see', place: 'by the slide' });
  });

  it('"I saw them earlier" offers the roughly-when choices and sends the minutes', async () => {
    const ctx = makeCtx({ call: jest.fn().mockResolvedValue(makeCoordination()) });
    renderCard(makeAlert(), ctx);
    await userEvent.click(screen.getByRole('button', { name: 'I saw them earlier' }));
    await userEvent.click(screen.getByLabelText('10 min ago'));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(bodyOf(ctx)).toMatchObject({ kind: 'saw_earlier', observedMinutesAgo: 10 });
  });

  it('"I told venue staff" asks who or where, up to 60 characters, and sends it as the note', async () => {
    const ctx = makeCtx({ call: jest.fn().mockResolvedValue(makeCoordination()) });
    renderCard(makeAlert(), ctx);
    await userEvent.click(screen.getByRole('button', { name: 'I told venue staff' }));
    const field = screen.getByLabelText('Who or where? (optional)');
    expect(field).toHaveAttribute('maxlength', '60');
    await userEvent.type(field, 'lifeguard');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(bodyOf(ctx)).toMatchObject({ kind: 'staff_contacted', note: 'lifeguard' });
    expect(bodyOf(ctx)).not.toHaveProperty('place');
  });

  it('an urgent failure shows "Not sent." with the guidance and Try again, never the queue', async () => {
    const ctx = makeCtx({ call: jest.fn().mockRejectedValue(new TypeError('network')) });
    renderCard(makeAlert(), ctx);
    await userEvent.click(screen.getByRole('button', { name: "I'm checking" }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Not sent.');
    expect(alert).not.toHaveTextContent("Your alert didn't reach Rallvo");
    expect(alert).toHaveTextContent(URGENT_HELP);
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(ctx.enqueue).not.toHaveBeenCalled();
  });

  it('a 409 alert_closed shows the message and the guidance, with no Try again', async () => {
    const ctx = makeCtx({
      call: jest.fn().mockRejectedValue(new ApiError(409, 'This alert is closed.', 'alert_closed')),
    });
    renderCard(makeAlert(), ctx);
    await userEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This alert is closed.');
    expect(alert).toHaveTextContent(URGENT_HELP);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('"I\'m with them" opens a place field and sends with_child with it', async () => {
    const ctx = makeCtx({ call: jest.fn().mockResolvedValue(makeCoordination()) });
    renderCard(makeAlert(), ctx);
    await userEvent.click(screen.getByRole('button', { name: "I'm with them" }));
    await userEvent.type(screen.getByLabelText('Where? (optional)'), 'first aid post');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(bodyOf(ctx)).toMatchObject({ kind: 'with_child', place: 'first aid post' });
  });

  it('the timeline opens in place, newest content in order', async () => {
    renderCard(
      makeAlert({
        timeline: [
          { kind: 'raised', at: minsAgo(2), by: ME, note: 'Red hat' },
          { kind: 'response', at: minsAgo(1), by: SAM, response: makeAlertResponse() },
        ],
      }),
    );
    const toggle = screen.getByRole('button', { name: 'Timeline' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/You raised the alert: “Red hat”/)).toBeInTheDocument();
    expect(screen.getAllByText(/Sam: I'm checking/).length).toBeGreaterThan(0);
  });

  it('read-only board: no response rows, but the close rows stay for an open alert', async () => {
    const reply = makeCoordination();
    const ctx = makeCtx({
      canAct: false,
      canCloseAlerts: true,
      call: jest.fn().mockResolvedValue(reply),
    });
    renderCard(makeAlert({ canConfirmReunion: true }), ctx);
    for (const name of ['Acknowledge', "I'm checking", 'I can see them now', "I'm with them"]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.getByRole('button', { name: 'Close: raised by mistake' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close without resolving' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Timeline' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm in-person reunion' }));
    expect(bodyOf(ctx)).toMatchObject({ outcome: 'reunited' });
  });

  it('read-only board: a viewer who cannot close sees only the disabled reunion row', () => {
    renderCard(
      makeAlert({ viewerCanClose: false }),
      makeCtx({ canAct: false, canCloseAlerts: true }),
    );
    expect(screen.queryByRole('button', { name: 'Close: raised by mistake' })).toBeNull();
    expect(screen.queryByText(/Tap I'm with them/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirm in-person reunion' })).toBeDisabled();
  });

  it('a closed board that is not simply ended (e.g. pass inactive) shows no close rows', () => {
    renderCard(makeAlert(), makeCtx({ canAct: false, canCloseAlerts: false }));
    expect(screen.queryByRole('button', { name: 'Confirm in-person reunion' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close: raised by mistake' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close without resolving' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Timeline' })).toBeInTheDocument();
  });

  it('has the anchor id used by "Go to the urgent alert"', () => {
    renderCard();
    expect(document.getElementById('alert-al1')).toBe(screen.getByTestId('alert-al1'));
  });

  it('rendered text passes BANNED_COPY', async () => {
    const { container } = renderCard(makeAlert({ note: 'Red hat', late: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Timeline' }));
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });
});

describe('AlertCard (closed)', () => {
  it('is collapsed with the outcome line and no actions', () => {
    renderCard(closed());
    expect(screen.getByRole('heading', { name: 'Urgent alert: Mia' })).toBeInTheDocument();
    expect(screen.getByText('Reunited: with Sam')).toBeInTheDocument();
    expect(screen.queryByTestId('urgent-help')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Details' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it.each([
    ['mistaken', 'Closed: raised by mistake'],
    ['unresolved', 'Closed without resolving'],
  ] as const)('outcome %s reads "%s"', (status, line) => {
    renderCard(closed({ status, reunitedWith: null }));
    expect(screen.getByText(line)).toBeInTheDocument();
  });

  it('Details shows the people and the timeline', async () => {
    renderCard(closed());
    await userEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.getByText('0 of 2 responded')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Timeline' }));
    expect(screen.getByText(/Reunited: with Sam · Sam/)).toBeInTheDocument();
  });
});

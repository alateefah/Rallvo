import { canConfirmReunion, lastSeen, notificationSummary } from './alert-delivery';
import type { ParticipantInfo, StatementRow } from './statement';

const MIN = 60_000;
const now = new Date('2026-12-25T12:00:00.000Z');
const ago = (m: number) => new Date(now.getTime() - m * MIN);

const row = (state: 'pending' | 'sent' | 'failed', over = {}) => ({
  state,
  sentAt: null as Date | null,
  deviceAt: null as Date | null,
  createdAt: ago(5),
  ...over,
});

describe('notificationSummary', () => {
  it('is not_set_up with no rows', () => {
    expect(notificationSummary([], now)).toEqual({ state: 'not_set_up', at: null });
  });
  it('device beats sent', () => {
    const r = notificationSummary(
      [row('sent', { sentAt: ago(4) }), row('sent', { sentAt: ago(4), deviceAt: ago(3) })],
      now,
    );
    expect(r).toEqual({ state: 'device', at: ago(3).toISOString() });
  });
  it('one sent, one failed gives sent', () => {
    const r = notificationSummary([row('failed'), row('sent', { sentAt: ago(4) })], now);
    expect(r).toEqual({ state: 'sent', at: ago(4).toISOString() });
  });
  it('pending under 2 minutes is pending', () => {
    expect(notificationSummary([row('pending', { createdAt: ago(1) })], now)).toEqual({
      state: 'pending',
      at: null,
    });
  });
  it('pending at 2 minutes counts as failed', () => {
    expect(notificationSummary([row('pending', { createdAt: ago(2) })], now).state).toBe('failed');
  });
  it('pending under 2 minutes beats failed', () => {
    expect(
      notificationSummary([row('failed'), row('pending', { createdAt: ago(1) })], now).state,
    ).toBe('pending');
  });
  it('all failed is failed', () => {
    expect(notificationSummary([row('failed'), row('failed')], now).state).toBe('failed');
  });
});

let n = 0;
const st = (participantId: string, kind: string, tapped: number, received = tapped, over = {}) =>
  ({
    id: `s${++n}`,
    seq: BigInt(n),
    source: 'report',
    participantId,
    childId: 'c1',
    kind,
    place: null,
    observedAt: null,
    tappedAt: ago(tapped),
    receivedAt: ago(received),
    late: false,
    questionId: null,
    ...over,
  }) as StatementRow;

const people = new Map<string, ParticipantInfo>([
  ['sam', { participantId: 'sam', displayName: 'Sam', current: true }],
  ['alex', { participantId: 'alex', displayName: 'Alex', current: true }],
  ['gone', { participantId: 'gone', displayName: 'Gone', current: false }],
]);
const alertAt = ago(10);

describe('canConfirmReunion', () => {
  it('true for own fresh with_me after the alert', () => {
    expect(canConfirmReunion([st('sam', 'with_me', 2)], 'sam', alertAt, alertAt, now, people)).toBe(
      true,
    );
  });
  it('false for one before the alert', () => {
    expect(
      canConfirmReunion([st('sam', 'with_me', 12)], 'sam', alertAt, alertAt, now, people),
    ).toBe(false);
  });
  it('false for a with_me tapped before the alert but delivered after the raise', () => {
    // tapped 12 min ago (still fresh, but before the alert at 10), received 2 min ago (after it).
    expect(
      canConfirmReunion([st('sam', 'with_me', 12, 2)], 'sam', alertAt, alertAt, now, people),
    ).toBe(false);
  });
  it('true for a with_me tapped exactly when the alert was tapped', () => {
    expect(
      canConfirmReunion([st('sam', 'with_me', 10, 2)], 'sam', alertAt, alertAt, now, people),
    ).toBe(true);
  });
  it('false for someone else', () => {
    expect(
      canConfirmReunion([st('alex', 'with_me', 2)], 'sam', alertAt, alertAt, now, people),
    ).toBe(false);
  });
  it('false when stale', () => {
    const old = new Date(now.getTime() - 100 * MIN);
    const r = canConfirmReunion(
      [st('sam', 'with_me', 100, 2)],
      'sam',
      new Date(old.getTime() - MIN),
      new Date(old.getTime() - MIN),
      now,
      people,
    );
    expect(r).toBe(false);
  });
  it('false after a later Not with me', () => {
    const rows = [st('sam', 'with_me', 4), st('sam', 'not_with_me', 1)];
    expect(canConfirmReunion(rows, 'sam', alertAt, alertAt, now, people)).toBe(false);
  });
  it('false for a left participant', () => {
    expect(
      canConfirmReunion([st('gone', 'with_me', 2)], 'gone', alertAt, alertAt, now, people),
    ).toBe(false);
  });
});

describe('lastSeen', () => {
  it('is null with no sightings', () => {
    expect(lastSeen([st('sam', 'not_with_me', 1)], people)).toBeNull();
  });
  it('picks the newest sighting, left participants included', () => {
    const r = lastSeen(
      [st('sam', 'can_see', 5, 5, { place: 'Pool' }), st('gone', 'with_me', 2)],
      people,
    );
    expect(r).toMatchObject({ kind: 'with_me', by: { participantId: 'gone', left: true } });
  });
  it('uses observedAt for saw_earlier', () => {
    const r = lastSeen([st('sam', 'saw_earlier', 1, 1, { observedAt: ago(30) })], people);
    expect(r?.at).toBe(ago(30).toISOString());
  });
  it('a saw_earlier received later but observed earlier does not hide a newer can_see', () => {
    const r = lastSeen(
      [
        st('sam', 'can_see', 5, 5, { place: 'Pool' }),
        st('gone', 'saw_earlier', 1, 1, { observedAt: ago(30) }),
      ],
      people,
    );
    expect(r).toMatchObject({ kind: 'can_see', at: ago(5).toISOString() });
  });
  it('a saw_earlier observed more recently wins over a can_see received later', () => {
    const r = lastSeen(
      [st('sam', 'can_see', 20, 1), st('gone', 'saw_earlier', 6, 6, { observedAt: ago(3) })],
      people,
    );
    expect(r).toMatchObject({ kind: 'saw_earlier', at: ago(3).toISOString() });
  });
  it('breaks a tie on displayed time by receivedAt, then seq', () => {
    const r = lastSeen([st('sam', 'can_see', 5, 4), st('gone', 'with_me', 5, 6)], people);
    expect(r).toMatchObject({ kind: 'can_see' });
    const later = lastSeen([st('sam', 'can_see', 5, 4), st('gone', 'with_me', 5, 4)], people);
    expect(later).toMatchObject({ kind: 'with_me' });
  });
  it('uses tappedAt for saw_earlier without observedAt', () => {
    expect(lastSeen([st('sam', 'saw_earlier', 3)], people)?.at).toBe(ago(3).toISOString());
  });
});

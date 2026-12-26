import { BANNED_COPY } from './demo/copy-rules';
import {
  answeredMessage,
  decodeOutbox,
  encodeOutbox,
  nextAction,
  OUTBOX_MAX_AGE_MS,
  outboxKey,
  type OutboxItem,
} from './outbox';

const item = (over: Partial<OutboxItem> = {}): OutboxItem => ({
  id: 'i1',
  kind: 'report',
  childId: 'c1',
  questionId: null,
  body: { childId: 'c1', kind: 'with_me' } as OutboxItem['body'],
  tap: { clientRef: 'ref-1', at: 100, wall: 1_000_000 },
  label: 'With me now · Mia · tapped 10:02',
  ...over,
});

describe('outbox storage', () => {
  it('keys by outing', () => expect(outboxKey('o1')).toBe('rallvo:outbox:o1'));

  it('does not store tap.at and restores it as NaN', () => {
    const raw = encodeOutbox([item()]);
    expect(raw).not.toContain('"at"');
    const back = decodeOutbox(raw)![0]!;
    expect(back.tap.clientRef).toBe('ref-1');
    expect(back.tap.wall).toBe(1_000_000);
    expect(Number.isNaN(back.tap.at)).toBe(true);
    expect(back.label).toBe(item().label);
  });

  it.each([
    ['not json', '{oops'],
    ['not an array', '{}'],
  ])('ignores corrupt storage: %s', (_n, raw) => {
    expect(decodeOutbox(raw)).toBeNull();
  });

  it.each([
    ['bad kind', JSON.stringify([{ ...item(), kind: 'close', tap: { clientRef: 'r', wall: 1 } }])],
    ['missing tap', JSON.stringify([{ ...item(), tap: undefined }])],
    ['bad wall', JSON.stringify([{ ...item(), tap: { clientRef: 'r', wall: 'x' } }])],
  ])('skips an unreadable item: %s', (_n, raw) => {
    expect(decodeOutbox(raw)).toEqual([]);
  });

  it('null raw is null', () => expect(decodeOutbox(null)).toBeNull());
});

describe('nextAction', () => {
  it('sends a fresh item', () => {
    expect(nextAction(item(), false, 200, 1_000_200)).toBe('send');
  });
  it('drops past 30 minutes by the wall clock even when perf stopped', () => {
    const t = { clientRef: 'r', at: 100, wall: 0 };
    expect(nextAction(item({ tap: t }), false, 100, OUTBOX_MAX_AGE_MS + 1)).toBe('drop_too_old');
    expect(nextAction(item({ tap: t }), false, 100, OUTBOX_MAX_AGE_MS)).toBe('send');
  });
  it('urgent wins', () => {
    expect(nextAction(item(), true, 200, 1_000_200)).toBe('drop_urgent');
  });
});

describe('answeredMessage', () => {
  it.each([
    ['question_closed', 'Not sent: the question was closed.'],
    ['group_closed', 'Not sent: the group is closed.'],
    ['not_with_child', "Not sent: you weren't with them."],
    ['whatever', "Not sent: Rallvo couldn't accept it."],
    [undefined, "Not sent: Rallvo couldn't accept it."],
  ])('%s', (code, msg) => expect(answeredMessage(code)).toBe(msg));
});

describe('update_reply items', () => {
  const upd = (over: Partial<OutboxItem> = {}) =>
    item({
      kind: 'update_reply',
      childId: null,
      questionId: null,
      updateId: 'u1',
      body: { kind: 'in', note: 'Yes' },
      label: "I'm in · tapped 10:02",
      ...over,
    });

  it('stores and restores with childId null and updateId', () => {
    const back = decodeOutbox(encodeOutbox([upd()]))![0]!;
    expect(back.kind).toBe('update_reply');
    expect(back.childId).toBeNull();
    expect(back.updateId).toBe('u1');
    expect(back.body).toEqual({ kind: 'in', note: 'Yes' });
  });

  it('rejects an update_reply without an updateId (skipped, others kept)', () => {
    const raw = JSON.stringify([
      { ...upd(), updateId: undefined, tap: { clientRef: 'r', wall: 1 } },
      { ...item({ id: 'ok' }), tap: { clientRef: 'r', wall: 1 } },
    ]);
    expect(decodeOutbox(raw)!.map((i) => i.id)).toEqual(['ok']);
  });

  it('still loads old saved items that have no updateId', () => {
    const old = {
      id: 'o',
      kind: 'reply',
      childId: 'c1',
      questionId: 'q1',
      label: 'x',
      body: { kind: 'checking' },
      tap: { clientRef: 'r', wall: 5 },
    };
    const back = decodeOutbox(JSON.stringify([old]))!;
    expect(back).toHaveLength(1);
    expect(back[0]!.childId).toBe('c1');
  });

  it('keeps the readable items when one is unreadable', () => {
    const good = (id: string) => ({ ...item({ id }), tap: { clientRef: 'r', wall: 1 } });
    const raw = JSON.stringify([good('a'), { id: 'bad', kind: 'close' }, 42, good('b')]);
    expect(decodeOutbox(raw)!.map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('a list where every item is unreadable is an empty list, not corrupt', () => {
    expect(decodeOutbox(JSON.stringify([{ nope: 1 }]))).toEqual([]);
  });

  it('answers update_closed with the replaced-or-closed notice', () => {
    expect(answeredMessage('update_closed')).toBe('Not sent: that update was replaced or closed.');
    expect(answeredMessage('update_closed')).not.toMatch(BANNED_COPY);
  });

  it('is never urgent: nextAction sends a fresh one', () => {
    expect(nextAction(upd(), false, 200, 1_000_200)).toBe('send');
  });
});

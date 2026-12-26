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
    ['bad kind', JSON.stringify([{ ...item(), kind: 'close', tap: { clientRef: 'r', wall: 1 } }])],
    ['missing tap', JSON.stringify([{ ...item(), tap: undefined }])],
    ['bad wall', JSON.stringify([{ ...item(), tap: { clientRef: 'r', wall: 'x' } }])],
  ])('ignores corrupt storage: %s', (_n, raw) => {
    expect(decodeOutbox(raw)).toBeNull();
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

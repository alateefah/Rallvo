import { ApiError } from './api';
import {
  REQUEST_TIMEOUT_MS,
  getActivityPage,
  getCoordination,
  newTap,
  postAlert,
  postAlertClose,
  postAlertResponse,
  postClose,
  postQuestion,
  postReminder,
  postReply,
  postUpdate,
  postUpdateClose,
  postUpdateReply,
  postReport,
  tapAgeMs,
} from './coordination-api';

const response = { serverNow: 'x' };
// jsdom has no crypto.randomUUID; use node's.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { randomUUID } = require('node:crypto') as typeof import('node:crypto');
Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { randomUUID } });
let now = 1000;
beforeEach(() => {
  now = 1000;
  jest.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => jest.restoreAllMocks());

describe('coordination-api', () => {
  it('reads the coordination state', async () => {
    const call = jest.fn().mockResolvedValue(response);
    await expect(getCoordination(call, 'o1')).resolves.toBe(response);
    expect(call).toHaveBeenCalledWith(
      '/outings/o1/coordination',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  describe('10 s timeout', () => {
    beforeEach(() => jest.useFakeTimers({ doNotFake: ['performance'] }));
    afterEach(() => jest.useRealTimers());
    const never = () => jest.fn(() => new Promise<never>(() => undefined));

    it('is 10 s', () => expect(REQUEST_TIMEOUT_MS).toBe(10_000));

    it('a read that never settles rejects after 10 s as a network failure and is aborted', async () => {
      const call = never();
      const caught = getCoordination(call, 'o1').catch((e: unknown) => e);
      jest.advanceTimersByTime(9_999);
      const signal = (call.mock.calls[0] as unknown[])[1] as { signal: AbortSignal };
      expect(signal.signal.aborted).toBe(false);
      jest.advanceTimersByTime(1);
      const error = await caught;
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(ApiError);
      expect(signal.signal.aborted).toBe(true);
    });

    it('a write that never settles rejects after 10 s as a network failure', async () => {
      const call = never();
      const caught = postReport(call, 'o1', { childId: 'c1', kind: 'with_me' }, newTap()).catch(
        (e: unknown) => e,
      );
      jest.advanceTimersByTime(10_000);
      const error = await caught;
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(ApiError);
    });

    it('a call that settles in time is not aborted later', async () => {
      const call = jest.fn().mockResolvedValue(response);
      await getCoordination(call, 'o1');
      jest.advanceTimersByTime(20_000);
      expect(call.mock.calls[0][1].signal.aborted).toBe(false);
    });
  });

  it('newTap records a uuid and the tap moment', () => {
    now = 1234;
    const tap = newTap();
    expect(tap.clientRef).toMatch(/^[0-9a-f-]{36}$/);
    expect(tap.at).toBe(1234);
  });

  it('report posts clientRef and elapsedMs computed at send time', async () => {
    const call = jest.fn().mockResolvedValue(response);
    const tap = newTap();
    now = 1000 + 2500;
    await postReport(call, 'o1', { childId: 'c1', kind: 'with_me', place: 'gate' }, tap);
    const [path, init] = call.mock.calls[0];
    expect(path).toBe('/outings/o1/coordination/reports');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({
      childId: 'c1',
      kind: 'with_me',
      place: 'gate',
      elapsedMs: 2500,
      clientRef: tap.clientRef,
    });
  });

  it('retry reuses clientRef and sends a larger elapsedMs', async () => {
    const call = jest
      .fn()
      .mockRejectedValueOnce(new ApiError(500, 'x'))
      .mockResolvedValue(response);
    const tap = newTap();
    now = 1000 + 100;
    await expect(
      postReport(call, 'o1', { childId: 'c1', kind: 'can_see' }, tap),
    ).rejects.toBeInstanceOf(ApiError);
    now = 1000 + 9000;
    await postReport(call, 'o1', { childId: 'c1', kind: 'can_see' }, tap);
    const a = JSON.parse(call.mock.calls[0][1].body);
    const b = JSON.parse(call.mock.calls[1][1].body);
    expect(b.clientRef).toBe(a.clientRef);
    expect(b.elapsedMs).toBeGreaterThan(a.elapsedMs);
  });

  it('question, reply, reminder and close hit their routes', async () => {
    const call = jest.fn().mockResolvedValue(response);
    const tap = newTap();
    await postQuestion(call, 'o1', { childId: 'c1', text: 'hi' }, tap);
    await postReply(call, 'o1', 'q1', { kind: 'checking' }, tap);
    await postReminder(call, 'o1', 'q1', tap);
    await postClose(call, 'o1', 'q1', 'resolved', tap);
    expect(call.mock.calls.map((c) => c[0])).toEqual([
      '/outings/o1/coordination/questions',
      '/outings/o1/coordination/questions/q1/replies',
      '/outings/o1/coordination/questions/q1/reminders',
      '/outings/o1/coordination/questions/q1/close',
    ]);
    expect(JSON.parse(call.mock.calls[2][1].body)).toEqual({ clientRef: tap.clientRef });
    expect(JSON.parse(call.mock.calls[3][1].body)).toEqual({
      outcome: 'resolved',
      clientRef: tap.clientRef,
    });
  });

  it('organizer 401 goes to sign-in through the passed caller', async () => {
    const replace = jest.fn();
    // The organizer page passes useAuthedApi(); model it: it redirects on 401 and rethrows.
    const call = async <T>(): Promise<T> => {
      const error = new ApiError(401, 'no');
      replace('/sign-in');
      throw error;
    };
    await expect(getCoordination(call, 'o1')).rejects.toMatchObject({ status: 401 });
    expect(replace).toHaveBeenCalledWith('/sign-in');
  });

  describe('tapAgeMs', () => {
    it('takes the larger of the perf gap and the wall gap', () => {
      jest.spyOn(Date, 'now').mockReturnValue(50_000);
      const tap = newTap(); // at 1000, wall 50000
      expect(tap.wall).toBe(50_000);
      // The perf clock stopped (phone asleep) while the wall clock moved on.
      expect(tapAgeMs(tap, 1000, 80_000)).toBe(30_000);
      // The wall clock moved back: the perf gap wins.
      expect(tapAgeMs(tap, 4000, 10_000)).toBe(3000);
      // Never negative.
      expect(tapAgeMs(tap, 0, 0)).toBe(0);
    });

    it('a restored tap (at NaN) uses the wall gap', () => {
      const tap = { clientRef: 'r', at: NaN, wall: 10_000 };
      expect(tapAgeMs(tap, 5000, 14_000)).toBe(4000);
      expect(tapAgeMs({ ...tap, wall: NaN }, 5000, 14_000)).toBe(0);
    });

    it('defaults to the live clocks', () => {
      jest.spyOn(Date, 'now').mockReturnValue(1_000);
      const tap = newTap();
      now = 1500;
      (Date.now as jest.Mock).mockReturnValue(1_200);
      expect(tapAgeMs(tap)).toBe(500);
    });

    it('a post sends the wall gap when the perf clock stopped', async () => {
      jest.spyOn(Date, 'now').mockReturnValue(50_000);
      const tap = newTap();
      (Date.now as jest.Mock).mockReturnValue(52_000);
      const call = jest.fn().mockResolvedValue(response);
      await postReport(call, 'o1', { childId: 'c1', kind: 'with_me' }, tap);
      const body = JSON.parse((call.mock.calls[0] as [string, { body: string }])[1].body);
      expect(body.elapsedMs).toBe(2000);
    });
  });

  describe('alert posts', () => {
    const sent = (call: jest.Mock) => {
      const [path, init] = call.mock.calls[0] as [string, { method: string; body: string }];
      return { path, method: init.method, body: JSON.parse(init.body) };
    };

    it('postAlert', async () => {
      const call = jest.fn().mockResolvedValue(response);
      const tap = newTap();
      now = 3500;
      await postAlert(call, 'o 1', { childId: 'c1', note: 'n', questionId: 'q1' }, tap);
      expect(sent(call)).toEqual({
        path: '/outings/o%201/coordination/alerts',
        method: 'POST',
        body: {
          childId: 'c1',
          note: 'n',
          questionId: 'q1',
          elapsedMs: 2500,
          clientRef: tap.clientRef,
        },
      });
    });

    it('postAlertResponse', async () => {
      const call = jest.fn().mockResolvedValue(response);
      const tap = newTap();
      await postAlertResponse(call, 'o1', 'a/1', { kind: 'can_see', place: 'gate' }, tap);
      expect(sent(call)).toEqual({
        path: '/outings/o1/coordination/alerts/a%2F1/responses',
        method: 'POST',
        body: { kind: 'can_see', place: 'gate', elapsedMs: 0, clientRef: tap.clientRef },
      });
    });

    it('postAlertClose sends outcome and clientRef only', async () => {
      const call = jest.fn().mockResolvedValue(response);
      const tap = newTap();
      await postAlertClose(call, 'o1', 'a1', 'reunited', tap);
      expect(sent(call)).toEqual({
        path: '/outings/o1/coordination/alerts/a1/close',
        method: 'POST',
        body: { outcome: 'reunited', clientRef: tap.clientRef },
      });
    });
  });
});

describe('group updates client', () => {
  const tap = () => ({ clientRef: 'ref-1', at: 400, wall: Date.now() });
  const sent = (call: jest.Mock) => ({
    path: call.mock.calls[0]![0] as string,
    init: call.mock.calls[0]![1] as { method: string; body: string },
  });

  it('posts an update', async () => {
    const call = jest.fn().mockResolvedValue(response);
    await postUpdate(call, 'o1', { text: 'Meet at the gate' }, tap());
    const { path, init } = sent(call);
    expect(path).toBe('/outings/o1/coordination/updates');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({
      text: 'Meet at the gate',
      elapsedMs: 600,
      clientRef: 'ref-1',
    });
  });

  it('posts an update reply with a note', async () => {
    const call = jest.fn().mockResolvedValue(response);
    await postUpdateReply(call, 'o1', 'u/1', { kind: 'in', note: 'Yes' }, tap());
    const { path, init } = sent(call);
    expect(path).toBe('/outings/o1/coordination/updates/u%2F1/replies');
    expect(JSON.parse(init.body)).toEqual({
      kind: 'in',
      note: 'Yes',
      elapsedMs: 600,
      clientRef: 'ref-1',
    });
  });

  it('closes an update with only the clientRef', async () => {
    const call = jest.fn().mockResolvedValue(response);
    await postUpdateClose(call, 'o1', 'u1', tap());
    const { path, init } = sent(call);
    expect(path).toBe('/outings/o1/coordination/updates/u1/close');
    expect(JSON.parse(init.body)).toEqual({ clientRef: 'ref-1' });
  });

  it('sends a note with a question reply', async () => {
    const call = jest.fn().mockResolvedValue(response);
    await postReply(call, 'o1', 'q1', { kind: 'checking', note: 'Looking' }, tap());
    expect(JSON.parse(sent(call).init.body)).toMatchObject({ kind: 'checking', note: 'Looking' });
  });

  it('reads an activity page with an encoded cursor', async () => {
    const page = { entries: [], cursor: null };
    const call = jest.fn().mockResolvedValue(page);
    await expect(getActivityPage(call, 'o1', 'a+b/c=')).resolves.toBe(page);
    expect(call.mock.calls[0]![0]).toBe('/outings/o1/coordination/activity?cursor=a%2Bb%2Fc%3D');
    expect(call.mock.calls[0]![1]).toEqual(
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });
});

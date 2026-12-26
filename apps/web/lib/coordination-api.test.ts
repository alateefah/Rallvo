import { ApiError } from './api';
import {
  REQUEST_TIMEOUT_MS,
  getCoordination,
  newTap,
  postClose,
  postQuestion,
  postReminder,
  postReply,
  postReport,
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
});

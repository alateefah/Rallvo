import { notifyCardState, type NotifyCardInput } from './notify-card-state';

const base: NotifyCardInput = {
  support: 'supported',
  permission: 'default',
  self: { status: 'not_confirmed', endpoint: null, testSent: false },
  localEndpoint: null,
  awaitingAnswer: false,
  saidNo: false,
};
const state = (over: Partial<NotifyCardInput>) => notifyCardState({ ...base, ...over });
const saved = (status: 'not_confirmed' | 'ready' | 'unavailable', testSent = false) => ({
  status,
  endpoint: 'https://fcm.googleapis.com/a',
  testSent,
});
const HERE = 'https://fcm.googleapis.com/a';

describe('notifyCardState', () => {
  it('iPhone outside the Home Screen', () => {
    expect(state({ support: 'ios_needs_home_screen' })).toBe('ios_home_screen');
  });
  it('a browser that cannot do push', () => {
    expect(state({ support: 'unsupported' })).toBe('unsupported');
  });
  it('blocked permission', () => {
    expect(state({ permission: 'denied' })).toBe('blocked');
  });
  it('nothing saved is not set up', () => {
    expect(state({})).toBe('not_set_up');
  });
  it('saved on another device (this browser has none)', () => {
    expect(state({ self: saved('not_confirmed') })).toBe('other_device');
    expect(state({ self: saved('not_confirmed'), localEndpoint: 'https://x/other' })).toBe(
      'other_device',
    );
  });
  it('this device, no test yet', () => {
    expect(state({ self: saved('not_confirmed'), localEndpoint: HERE })).toBe('send_test');
  });
  it('awaiting an answer after a send, or a test already sent on load', () => {
    expect(state({ self: saved('not_confirmed'), localEndpoint: HERE, awaitingAnswer: true })).toBe(
      'awaiting_answer',
    );
    expect(state({ self: saved('not_confirmed', true), localEndpoint: HERE })).toBe(
      'awaiting_answer',
    );
  });
  it('"It didn\'t arrive"', () => {
    expect(state({ self: saved('not_confirmed', true), localEndpoint: HERE, saidNo: true })).toBe(
      'didnt_arrive',
    );
  });
  it('ready here and ready elsewhere', () => {
    expect(state({ self: saved('ready', true), localEndpoint: HERE })).toBe('ready');
    expect(state({ self: saved('ready', true), localEndpoint: null })).toBe('ready_other_device');
  });
  it('another test from the ready state asks for an answer again', () => {
    expect(state({ self: saved('ready', true), localEndpoint: HERE, awaitingAnswer: true })).toBe(
      'awaiting_answer',
    );
  });
  it("It didn't arrive after Send another test from Ready shows the tips", () => {
    expect(
      state({
        self: saved('ready', true),
        localEndpoint: HERE,
        awaitingAnswer: true,
        saidNo: true,
      }),
    ).toBe('didnt_arrive');
    expect(state({ self: saved('ready', true), localEndpoint: HERE, saidNo: true })).toBe(
      'didnt_arrive',
    );
  });
  it('unavailable wins, even when blocked or unsupported', () => {
    expect(state({ self: { status: 'unavailable', endpoint: null, testSent: false } })).toBe(
      'unavailable',
    );
    expect(
      state({
        support: 'unsupported',
        self: { status: 'unavailable', endpoint: null, testSent: false },
      }),
    ).toBe('unavailable');
  });
  it('a ready person on a blocked browser sees blocked', () => {
    expect(state({ self: saved('ready'), localEndpoint: HERE, permission: 'denied' })).toBe(
      'blocked',
    );
  });
  it('unavailable wins over the iPhone Home Screen state', () => {
    expect(
      state({
        support: 'ios_needs_home_screen',
        self: { status: 'unavailable', endpoint: null, testSent: false },
      }),
    ).toBe('unavailable');
  });
  it('blocked wins over a ready status saved on another device', () => {
    expect(
      state({ self: saved('ready'), localEndpoint: 'https://x/other', permission: 'denied' }),
    ).toBe('blocked');
  });
});

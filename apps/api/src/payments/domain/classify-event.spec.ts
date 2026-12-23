import { classifyEvent } from './classify-event';

const payment = { id: 'p1' };

describe('classifyEvent', () => {
  it('is ours when livemode and environment match and a Payment exists', () => {
    expect(classifyEvent({ livemode: false }, { payment, appEnv: 'local' }, 'local')).toBe('ours');
    expect(classifyEvent({ livemode: true }, { payment, appEnv: 'production' }, 'production')).toBe(
      'ours',
    );
  });

  it('ignores a livemode mismatch', () => {
    expect(classifyEvent({ livemode: true }, { payment, appEnv: 'local' }, 'local')).toBe(
      'ignored_foreign',
    );
    expect(
      classifyEvent({ livemode: false }, { payment, appEnv: 'production' }, 'production'),
    ).toBe('ignored_foreign');
  });

  it('ignores another environment', () => {
    expect(classifyEvent({ livemode: false }, { payment, appEnv: 'staging' }, 'local')).toBe(
      'ignored_foreign',
    );
  });

  it('ignores an event with no Rallvo metadata anywhere (a fixture)', () => {
    expect(classifyEvent({ livemode: false }, { payment: null, appEnv: null }, 'local')).toBe(
      'ignored_foreign',
    );
  });

  it('is unmatched for our environment with no Payment yet', () => {
    expect(classifyEvent({ livemode: false }, { payment: null, appEnv: 'local' }, 'local')).toBe(
      'unmatched',
    );
  });
});

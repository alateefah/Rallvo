import { toNotificationsSelf } from './to-notifications-self';

const T = new Date('2030-06-01T12:00:00Z');

describe('toNotificationsSelf', () => {
  it('has no endpoint and no test when nothing is saved', () => {
    expect(
      toNotificationsSelf({ status: 'not_confirmed', confirmedAt: null, subscription: null }, 'K'),
    ).toEqual({
      status: 'not_confirmed',
      confirmedAt: null,
      endpoint: null,
      testSent: false,
      publicKey: 'K',
    });
  });

  it('reports the saved endpoint, whether a test was sent and the confirmation time', () => {
    expect(
      toNotificationsSelf(
        {
          status: 'ready',
          confirmedAt: T,
          subscription: { endpoint: 'https://fcm.googleapis.com/x', testSentAt: T },
        },
        'K',
      ),
    ).toEqual({
      status: 'ready',
      confirmedAt: T.toISOString(),
      endpoint: 'https://fcm.googleapis.com/x',
      testSent: true,
      publicKey: 'K',
    });
  });

  it('says no test was sent when the subscription has none', () => {
    const r = toNotificationsSelf(
      {
        status: 'not_confirmed',
        confirmedAt: null,
        subscription: { endpoint: 'https://fcm.googleapis.com/x', testSentAt: null },
      },
      'K',
    );
    expect(r.testSent).toBe(false);
  });
});

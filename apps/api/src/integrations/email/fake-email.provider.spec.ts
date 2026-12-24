import { FakeEmailProvider } from './fake-email.provider';

describe('FakeEmailProvider', () => {
  it('records messages and returns the latest link sent to an address', async () => {
    const fake = new FakeEmailProvider();
    const base = { subject: 's', html: '<p>x</p>' };
    await fake.send({
      ...base,
      to: 'a@example.test',
      text: 'Open https://app.example.test/v?t=1 now',
    });
    await fake.send({
      ...base,
      to: 'a@example.test',
      text: 'Open https://app.example.test/v?t=2 now',
    });
    await fake.send({ ...base, to: 'b@example.test', text: 'no link' });
    expect(fake.sent).toHaveLength(3);
    expect(fake.lastLinkTo('a@example.test')).toBe('https://app.example.test/v?t=2');
    expect(fake.lastLinkTo('b@example.test')).toBeUndefined();
    expect(fake.lastLinkTo('c@example.test')).toBeUndefined();
  });
});

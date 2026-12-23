import { normalizeEmail } from './normalize-email';

describe('normalizeEmail', () => {
  it('trims and lower-cases', () => {
    expect(normalizeEmail('  A@B.Test ')).toBe('a@b.test');
  });

  it.each(['', 'nope', 'a@', '@b.test', 'a b@c.test', 'a@b', `${'a'.repeat(250)}@b.test`])(
    'rejects %j',
    (bad) => {
      expect(() => normalizeEmail(bad)).toThrow('Invalid email');
    },
  );
});

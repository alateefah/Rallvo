import { TestLimiter } from './test-limiter';

const T = new Date('2030-06-01T12:00:00Z').getTime();
const MIN = 60_000;

describe('TestLimiter', () => {
  it('allows 5 in 15 minutes and refuses the 6th', () => {
    const l = new TestLimiter();
    for (let i = 0; i < 5; i++) expect(l.tryConsume('a', new Date(T + i * MIN))).toBe(true);
    expect(l.tryConsume('a', new Date(T + 6 * MIN))).toBe(false);
  });

  it('keeps people apart', () => {
    const l = new TestLimiter();
    for (let i = 0; i < 5; i++) l.tryConsume('a', new Date(T));
    expect(l.tryConsume('b', new Date(T))).toBe(true);
  });

  it('frees a slot once the oldest use is 15 minutes old', () => {
    const l = new TestLimiter();
    for (let i = 0; i < 5; i++) l.tryConsume('a', new Date(T + i * MIN));
    expect(l.tryConsume('a', new Date(T + 14 * MIN))).toBe(false);
    expect(l.tryConsume('a', new Date(T + 15 * MIN))).toBe(true);
  });

  it('does not count refused attempts', () => {
    const l = new TestLimiter();
    for (let i = 0; i < 5; i++) l.tryConsume('a', new Date(T));
    for (let i = 0; i < 10; i++) l.tryConsume('a', new Date(T + MIN));
    expect(l.tryConsume('a', new Date(T + 15 * MIN))).toBe(true);
  });
});

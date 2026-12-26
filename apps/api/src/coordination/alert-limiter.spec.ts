import { AlertLimiter } from './alert-limiter';

describe('AlertLimiter', () => {
  const t0 = new Date('2030-01-01T00:00:00Z');
  const later = (ms: number) => new Date(t0.getTime() + ms);

  it('allows 20 per minute then refuses', () => {
    const l = new AlertLimiter();
    for (let i = 0; i < 20; i++) expect(l.tryConsume('o:p', t0)).toBe(true);
    expect(l.tryConsume('o:p', t0)).toBe(false);
  });

  it('does not count refused attempts', () => {
    const l = new AlertLimiter();
    for (let i = 0; i < 20; i++) l.tryConsume('o:p', t0);
    for (let i = 0; i < 10; i++) l.tryConsume('o:p', later(30_000));
    expect(l.tryConsume('o:p', later(60_000))).toBe(true);
  });

  it('keys people separately and frees the window after a minute', () => {
    const l = new AlertLimiter();
    for (let i = 0; i < 20; i++) l.tryConsume('o:a', t0);
    expect(l.tryConsume('o:b', t0)).toBe(true);
    expect(l.tryConsume('o:a', later(60_000))).toBe(true);
  });
});

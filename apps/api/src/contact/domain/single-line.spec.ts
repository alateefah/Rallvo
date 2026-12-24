import { singleLine } from './single-line';

describe('singleLine', () => {
  it('replaces CRLF runs with one space', () => {
    expect(singleLine('Ann\r\nBcc: x@example.com')).toBe('Ann Bcc: x@example.com');
  });
  it('collapses repeated newlines', () => {
    expect(singleLine('a\n\nb')).toBe('a b');
  });
  it('trims', () => {
    expect(singleLine('  a\n')).toBe('a');
  });
});

describe('singleLine line-break characters', () => {
  it.each([
    ['\\r', '\r'],
    ['\\n', '\n'],
    ['\\v', '\v'],
    ['\\f', '\f'],
    ['U+0085', '\u0085'],
    ['U+2028', '\u2028'],
    ['U+2029', '\u2029'],
  ])('replaces %s with a space', (_label, ch) => {
    expect(singleLine(`a${ch}b`)).toBe('a b');
    expect(singleLine(`a${ch}${ch}\r\nb`)).toBe('a b');
  });
});

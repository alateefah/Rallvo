import { nameKey } from './same-name';

describe('nameKey', () => {
  it('normalises case and whitespace', () =>
    expect(nameKey('  Aunt   SARA ')).toBe(nameKey('aunt sara')));
  it('applies NFKC', () => expect(nameKey('\uFF21da')).toBe('ada'));
  it('strips format characters', () => expect(nameKey('A\u200Bda')).toBe('ada'));
  it('keeps ZWNJ and ZWJ', () => {
    expect(nameKey('a\u200Cb')).not.toBe(nameKey('ab'));
    expect(nameKey('a\u200Db')).not.toBe(nameKey('ab'));
  });
});

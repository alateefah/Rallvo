import { GroupNameError, parseGroupName } from './display-name';

describe('parseGroupName', () => {
  it('trims', () => expect(parseGroupName('  Ada  ')).toBe('Ada'));
  it('rejects blank', () => expect(() => parseGroupName('   ')).toThrow(GroupNameError));
  it('accepts 40 code points', () => expect(parseGroupName('a'.repeat(40))).toHaveLength(40));
  it('rejects 41 code points', () =>
    expect(() => parseGroupName('a'.repeat(41))).toThrow(GroupNameError));
  it('counts emoji as code points', () => {
    expect(parseGroupName('👋🏽')).toBe('👋🏽');
    expect(parseGroupName('👋'.repeat(40))).toBeTruthy();
    expect(() => parseGroupName('👋'.repeat(41))).toThrow(GroupNameError);
  });
  it('rejects control characters', () => {
    expect(() => parseGroupName('a\u0007b')).toThrow(GroupNameError);
    expect(() => parseGroupName('a\u007Fb')).toThrow(GroupNameError);
  });
  it('rejects Unicode format characters', () => {
    expect(() => parseGroupName('a\u200Bb')).toThrow(GroupNameError);
    expect(() => parseGroupName('a\u202Eb')).toThrow(GroupNameError);
    expect(() => parseGroupName('a\u200Fb')).toThrow(GroupNameError);
  });
  it('allows ZWNJ and ZWJ (Persian names, emoji sequences)', () => {
    expect(parseGroupName('مهر\u200Cانگیز')).toBe('مهر\u200Cانگیز');
    expect(parseGroupName('👨\u200D👩\u200D👧')).toBeTruthy();
  });
  it('rejects other format characters', () => {
    for (const c of ['\u200B', '\u2060', '\uFEFF', '\u200E', '\u202A', '\u2066', '\u2069']) {
      expect(() => parseGroupName(`Mu${c}m`)).toThrow(GroupNameError);
    }
    expect(() => parseGroupName('Mum\u200B')).toThrow(GroupNameError);
  });
  it('rejects non-strings', () => {
    expect(() => parseGroupName(42)).toThrow(GroupNameError);
    expect(() => parseGroupName(undefined)).toThrow(GroupNameError);
  });
});

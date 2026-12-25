import { cleanText } from './clean-text';

describe('cleanText', () => {
  it('strips control chars, trims, null when empty, too_long past max', () => {
    expect(cleanText('  by\u0007 the\nsteps \u007f', 60)).toBe('by thesteps');
    expect(cleanText('  \u0001 ', 60)).toBeNull();
    expect(cleanText(undefined, 60)).toBeNull();
    expect(cleanText('a'.repeat(60), 60)).toHaveLength(60);
    expect(cleanText('a'.repeat(61), 60)).toBe('too_long');
  });
});

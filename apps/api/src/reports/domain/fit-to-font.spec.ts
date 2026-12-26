import { fitToFont } from './fit-to-font';

const font = { hasGlyphForCodePoint: (cp: number) => cp < 0x250 };

describe('fitToFont', () => {
  it('keeps text the font can draw', () =>
    expect(fitToFont('Zoë and José', font)).toBe('Zoë and José'));
  it('replaces each unsupported character with a question mark', () =>
    expect(fitToFont('A中B😀C', font)).toBe('A?B?C'));
  it('treats an astral character as one', () => expect(fitToFont('😀', font)).toBe('?'));
  it('keeps new lines', () => expect(fitToFont('a\nb', font)).toBe('a\nb'));
  it('handles empty text', () => expect(fitToFont('', font)).toBe(''));
});

describe('fitToFont whitespace', () => {
  it('turns a tab into a space and CR or CRLF into a line break', () => {
    expect(fitToFont('a\tb\r\nc\rd', font)).toBe('a b\nc\nd');
  });
});

import { loadReportFonts } from '../pdf/report-fonts';
import { segmentText } from './segment-text';

const fonts = loadReportFonts();
const runs = (text: string) => segmentText(text, fonts.regular);
const joined = (text: string) =>
  runs(text)
    .map((r) => r.text)
    .join('');

describe('segmentText with the real fonts', () => {
  it.each(['Małgorzata', 'Şule', 'Nguyễn', 'Tomáš Dvořák', 'Zoltán Kővári', 'Ağa'])(
    'draws %s with no "?"',
    (name) => expect(joined(name)).toBe(name),
  );
  it('uses the extended face only for the characters that need it', () => {
    expect(runs('Małgorzata')).toEqual([
      { face: 'latin', text: 'Ma' },
      { face: 'ext', text: 'ł' },
      { face: 'latin', text: 'gorzata' },
    ]);
  });
  it('replaces characters neither font has with "?"', () => {
    expect(joined('A中B😀C')).toBe('A?B?C');
  });
  it('keeps spaces and punctuation in the current run', () => {
    expect(runs('ł ł').length).toBeLessThanOrEqual(2);
  });
  it('keeps line breaks and normalises tabs', () => {
    expect(joined('a\tb\r\nc')).toBe('a b\nc');
  });
});

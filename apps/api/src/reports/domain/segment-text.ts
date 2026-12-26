import { normaliseWhitespace, type GlyphFont } from './fit-to-font';

export type Face = 'latin' | 'ext' | 'vietnamese';
export type FaceFonts = Record<Face, GlyphFont>;
export interface TextRun {
  face: Face;
  text: string;
}

const ORDER: Face[] = ['latin', 'ext', 'vietnamese'];

/**
 * Splits text into runs, each drawable with one face: the Latin font, or the Latin Extended or
 * Vietnamese font for characters the Latin one lacks. A character the current face has stays in
 * the current run, so runs only switch when they must. Characters no face has become "?" (drawn
 * in the Latin face).
 */
export function segmentText(text: string, fonts: FaceFonts): TextRun[] {
  const runs: TextRun[] = [];
  let face: Face = 'latin';
  const push = (f: Face, s: string) => {
    const last = runs[runs.length - 1];
    if (last && last.face === f) last.text += s;
    else runs.push({ face: f, text: s });
  };
  for (const char of normaliseWhitespace(text)) {
    const cp = char.codePointAt(0) as number;
    if (cp === 0x0a || fonts[face].hasGlyphForCodePoint(cp)) {
      push(face, char);
      continue;
    }
    const found: Face | undefined = ORDER.find((f) => fonts[f].hasGlyphForCodePoint(cp));
    if (found) {
      face = found;
      push(face, char);
    } else push('latin', '?');
  }
  return runs;
}

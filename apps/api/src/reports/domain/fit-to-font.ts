/** The part of a fontkit font the report needs. */
export interface GlyphFont {
  hasGlyphForCodePoint(codePoint: number): boolean;
}

/** Tab becomes a space; CR LF and a lone CR become a line break. */
export function normaliseWhitespace(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/\t/g, ' ');
}

/**
 * Replaces each character the font cannot draw with "?". pdfkit would draw a box (or nothing)
 * for them and never throws, so the text is fitted before it is drawn.
 */
export function fitToFont(text: string, font: GlyphFont): string {
  let out = '';
  for (const char of normaliseWhitespace(text)) {
    const cp = char.codePointAt(0) as number;
    out += cp === 0x0a || font.hasGlyphForCodePoint(cp) ? char : '?';
  }
  return out;
}

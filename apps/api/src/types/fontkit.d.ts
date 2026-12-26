// fontkit ships types behind package "exports", which this project's Node module resolution
// does not read. Only the part the report uses is declared.
declare module 'fontkit' {
  export interface Font {
    hasGlyphForCodePoint(codePoint: number): boolean;
  }
  export function openSync(path: string): Font;
}

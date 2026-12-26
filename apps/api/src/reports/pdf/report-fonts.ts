import * as fontkit from 'fontkit';
import type { FaceFonts } from '../domain/segment-text';

/**
 * Hanken Grotesk (OFL) Regular and Bold from the @fontsource package: the Latin, Latin Extended
 * and Vietnamese files for each weight. Resolved at runtime, so the files ship through
 * node_modules and no asset copy is needed.
 */
const file = (name: string) => require.resolve(`@fontsource/hanken-grotesk/files/${name}.woff`);
export const FONT_PATHS = {
  regular: file('hanken-grotesk-latin-400-normal'),
  regularExt: file('hanken-grotesk-latin-ext-400-normal'),
  regularVietnamese: file('hanken-grotesk-vietnamese-400-normal'),
  bold: file('hanken-grotesk-latin-700-normal'),
  boldExt: file('hanken-grotesk-latin-ext-700-normal'),
  boldVietnamese: file('hanken-grotesk-vietnamese-700-normal'),
};

export interface ReportFonts {
  regular: FaceFonts;
  bold: FaceFonts;
}

let cached: ReportFonts | undefined;

/** The fonts opened for glyph checks (pdfkit opens its own copy to embed them). */
export function loadReportFonts(): ReportFonts {
  cached ??= {
    regular: {
      latin: fontkit.openSync(FONT_PATHS.regular),
      ext: fontkit.openSync(FONT_PATHS.regularExt),
      vietnamese: fontkit.openSync(FONT_PATHS.regularVietnamese),
    },
    bold: {
      latin: fontkit.openSync(FONT_PATHS.bold),
      ext: fontkit.openSync(FONT_PATHS.boldExt),
      vietnamese: fontkit.openSync(FONT_PATHS.boldVietnamese),
    },
  };
  return cached;
}

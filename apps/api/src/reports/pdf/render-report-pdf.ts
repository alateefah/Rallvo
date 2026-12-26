import PDFDocument from 'pdfkit';
import { AGE_RANGES, type OutingReport } from '@rallvo/shared';
import { fitToFont } from '../domain/fit-to-font';
import { segmentText, type Face } from '../domain/segment-text';
import { formatReportTime } from '../domain/format-report-time';
import { ENDED_EARLY, SENT_LATE } from '../domain/report-copy';
import { FONT_PATHS, loadReportFonts } from './report-fonts';

interface Piece {
  face: Face;
  text: string;
}
const FACE_SUFFIX = { latin: '', ext: 'Ext', vietnamese: 'Vietnamese' } as const;
const MARGIN = 54;
const FOOTER_BAND = 54;
const GREY = '#555555';
const INK = '#1a1a1a';

const ROLE_LABELS = { organizer: 'Organizer', co_organizer: 'Co-organizer', guest: 'Guest' };
const ageLabel = (value: string | null): string | null =>
  AGE_RANGES.find((a) => a.value === value)?.label ?? null;

/**
 * Renders the report as a Letter PDF, one column. Generated on demand, never stored. Text the
 * font cannot draw becomes "?". The disclosure footer and page number go on every page.
 */
export async function renderReportPdf(report: OutingReport): Promise<Buffer> {
  const fonts = loadReportFonts();
  const doc = new PDFDocument({
    size: 'LETTER',
    margins: { top: MARGIN, left: MARGIN, right: MARGIN, bottom: MARGIN + FOOTER_BAND },
    bufferPages: true,
    info: { Title: 'Outing report' },
  });
  for (const [name, path] of Object.entries(FONT_PATHS)) doc.registerFont(name, path);

  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const faceName = (face: Face, bold: boolean) =>
    `${bold ? 'bold' : 'regular'}${FACE_SUFFIX[face]}`;
  const runsOf = (text: string, bold: boolean) =>
    segmentText(text, bold ? fonts.bold : fonts.regular);
  /** The text with characters the Latin font lacks replaced, for text drawn in one call. */
  const fit = (text: string) => fitToFont(text, fonts.regular.latin);
  const widthOf = (piece: Piece, bold: boolean) =>
    doc.font(faceName(piece.face, bold)).widthOfString(piece.text);

  /**
   * Breaks text into lines of pieces that fit `maxWidth`, wrapping at spaces (and inside a word
   * only when the word alone is too wide). Each piece is drawn with one face, so a name with a
   * letter from the Latin Extended font is measured and drawn with both fonts, in place.
   */
  const layout = (text: string, bold: boolean, maxWidth: number): Piece[][] => {
    const lines: Piece[][] = [];
    for (const paragraph of text.split('\n')) {
      let line: Piece[] = [];
      let lineWidth = 0;
      const flush = () => {
        lines.push(line);
        line = [];
        lineWidth = 0;
      };
      const place = (pieces: Piece[]) => {
        for (const piece of pieces) {
          const last = line[line.length - 1];
          if (last && last.face === piece.face) last.text += piece.text;
          else line.push({ ...piece });
          lineWidth += widthOf(piece, bold);
        }
      };
      const words = runsOf(paragraph, bold).flatMap((run) =>
        run.text
          .split(/( )/)
          .filter(Boolean)
          .map((t) => ({ face: run.face, text: t })),
      );
      // Group the pieces into words (a word can span faces), keeping each space on its own.
      const groups: Piece[][] = [];
      let current: Piece[] = [];
      for (const w of words) {
        if (w.text === ' ') {
          if (current.length) groups.push(current);
          groups.push([w]);
          current = [];
        } else current.push(w);
      }
      if (current.length) groups.push(current);
      for (const group of groups) {
        const w = group.reduce((n, p) => n + widthOf(p, bold), 0);
        const isSpace = group.length === 1 && group[0]?.text === ' ';
        if (isSpace && line.length === 0) continue;
        if (lineWidth + w > maxWidth && line.length > 0) {
          flush();
          if (isSpace) continue;
        }
        if (w > maxWidth) {
          // A single word wider than the column: break it by character.
          for (const piece of group) {
            for (const ch of piece.text) {
              const c = { face: piece.face, text: ch };
              if (lineWidth + widthOf(c, bold) > maxWidth && line.length > 0) flush();
              place([c]);
            }
          }
        } else place(group);
      }
      flush();
    }
    return lines;
  };

  /** Height of text laid out at the current font size. */
  const heightOf = (text: string, bold: boolean, maxWidth: number) => {
    const lines = layout(text, bold, maxWidth);
    return lines.length * doc.font(faceName('latin', bold)).currentLineHeight(true);
  };

  /** Draws text at (x, y), line by line, run by run; returns the y below it. */
  const draw = (text: string, x: number, y: number, maxWidth: number, bold = false): number => {
    const lines = layout(text, bold, maxWidth);
    const lineHeight = doc.font(faceName('latin', bold)).currentLineHeight(true);
    let cursorY = y;
    for (const line of lines) {
      if (cursorY + lineHeight > doc.page.height - doc.page.margins.bottom) {
        doc.addPage();
        cursorY = doc.page.margins.top;
      }
      let cursorX = x;
      for (const piece of line) {
        doc.font(faceName(piece.face, bold));
        doc.text(piece.text, cursorX, cursorY, { lineBreak: false });
        cursorX += doc.widthOfString(piece.text);
      }
      cursorY += lineHeight;
    }
    return cursorY;
  };
  const tz = report.header.timeZone;
  const width = doc.page.width - MARGIN * 2;

  const write = (
    text: string,
    size: number,
    opts: { bold?: boolean; color?: string; gap?: number } = {},
  ) => {
    doc.fontSize(size).fillColor(opts.color ?? INK);
    doc.y = draw(text, MARGIN, doc.y, width, opts.bold);
    doc.x = MARGIN;
    if (opts.gap) doc.moveDown(opts.gap);
  };
  const heading = (text: string) => {
    ensureSpace(60);
    doc.moveDown(0.8);
    write(text, 13, { bold: true, gap: 0.3 });
  };
  const ensureSpace = (needed: number) => {
    if (doc.y + needed > doc.page.height - doc.page.margins.bottom) doc.addPage();
  };

  // Header block
  write('Outing report', 20, { bold: true, gap: 0.3 });
  write(report.header.name, 14, { bold: true });
  write(
    `${formatReportTime(report.header.startsAt, tz)} to ${formatReportTime(report.header.endsAt, tz)}`,
    10,
    { color: GREY },
  );
  write(
    report.header.endedEarly
      ? `${ENDED_EARLY}, ${formatReportTime(report.header.endedAt, tz)}`
      : `Ended ${formatReportTime(report.header.endedAt, tz)}`,
    10,
    { color: GREY },
  );
  write(report.scopeNote, 9, { color: GREY });

  heading('Participants');
  for (const p of report.participants) {
    write(`${p.displayName}  ·  ${ROLE_LABELS[p.role]}`, 10);
  }

  heading('Children');
  if (report.children.length === 0) write('None recorded', 10, { color: GREY });
  for (const c of report.children) {
    const bits = [c.name, ageLabel(c.ageRange), c.guardian ? `Guardian: ${c.guardian}` : null];
    write(bits.filter(Boolean).join('  ·  '), 10);
  }

  heading('Totals');
  const t = report.totals;
  write(
    [
      `Reports: ${t.reports}`,
      `Replies: ${t.replies}`,
      `Questions: ${t.questions.sorted} sorted, ${t.questions.unresolved} unresolved, ${t.questions.canceled} cancelled`,
      `Alerts: ${t.alerts.reunited} reunited, ${t.alerts.mistaken} raised by mistake, ${t.alerts.unresolved} unresolved`,
      `Alert responses: ${t.alertResponses}`,
      `Updates: ${t.updates}`,
      `Update replies: ${t.updateReplies}`,
    ].join('\n'),
    10,
  );

  heading('Timeline');
  if (report.timeline.length === 0) write('Nothing was recorded', 10, { color: GREY });
  for (const e of report.timeline) {
    const lines = [
      `${e.by}${e.child ? `  ·  ${e.child}` : ''}`,
      e.action,
      ...(e.detail ? [e.detail] : []),
      ...(e.outcome ? [`Outcome: ${e.outcome}`] : []),
    ];
    doc.font('regular').fontSize(10);
    const height = heightOf(lines.join('\n'), false, width - 130) + 8;
    ensureSpace(height);
    const top = doc.y;
    doc.fillColor(GREY).fontSize(9);
    draw(`${formatReportTime(e.at, tz)}${e.late ? `\n${SENT_LATE}` : ''}`, MARGIN, top, 120);
    doc.fillColor(INK).fontSize(10);
    draw(lines.join('\n'), MARGIN + 130, top, width - 130);
    doc.y = top + height;
  }

  // Footer and page number on every page. The bottom margin is dropped while drawing in it,
  // so pdfkit doesn't start a new page for the footer.
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const top = doc.page.height - FOOTER_BAND - 6;
    doc.fontSize(8).fillColor(GREY);
    // Fixed copy, all in the Latin font: one call, wrapped by pdfkit.
    doc.font('regular').text(fit(report.footer), MARGIN, top, { width });
    doc.text(`Page ${i + 1} of ${range.count}`, MARGIN, top + 26, { width, align: 'right' });
    doc.page.margins.bottom = bottom;
  }

  doc.end();
  return done;
}

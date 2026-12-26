import PDFDocument from 'pdfkit';
import type { OutingReport, ReportTimelineEntry } from '@rallvo/shared';
import { REPORT_FOOTER } from '../domain/report-copy';
import { renderReportPdf } from './render-report-pdf';

const entry = (i: number): ReportTimelineEntry => ({
  at: new Date(Date.UTC(2026, 11, 27, 12, i % 60)).toISOString(),
  late: i % 7 === 0,
  by: `Person ${i}`,
  child: 'Ada',
  action: 'Said the child is with them now',
  detail: 'By the pool with a very long place description that wraps onto another line',
  outcome: i % 5 === 0 ? 'Sorted' : null,
});

const report = (
  over: Partial<OutingReport> = {},
  timeline: ReportTimelineEntry[] = [],
): OutingReport => ({
  header: {
    name: 'Park day',
    timeZone: 'Europe/London',
    startsAt: '2026-12-27T12:00:00.000Z',
    endsAt: '2026-12-27T14:00:00.000Z',
    endedAt: '2026-12-27T14:00:00.000Z',
    endedEarly: false,
  },
  participants: [
    { displayName: 'Olu', role: 'organizer', left: false },
    { displayName: 'Sam (left)', role: 'guest', left: true },
  ],
  children: [{ name: 'Ada', ageRange: 'age_3_5', guardian: 'Sam' }],
  totals: {
    reports: 1,
    replies: 0,
    questions: { sorted: 0, unresolved: 0, canceled: 0 },
    alerts: { reunited: 0, mistaken: 0, unresolved: 0 },
    alertResponses: 0,
    updates: 2,
    updateReplies: 5,
  },
  timeline,
  availableUntil: '2026-12-28T14:00:00.000Z',
  footer: REPORT_FOOTER,
  scopeNote: 'Scope note.',
  ...over,
});

const pageCount = (buf: Buffer) =>
  (buf.toString('latin1').match(/\/Type \/Page\b(?!s)/g) ?? []).length;

describe('pdfkit under Jest', () => {
  it('loads and writes a PDF', async () => {
    const doc = new PDFDocument();
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<void>((resolve) => doc.on('end', resolve));
    doc.text('hello');
    doc.end();
    await done;
    expect(Buffer.concat(chunks).subarray(0, 4).toString()).toBe('%PDF');
  });
});

describe('renderReportPdf', () => {
  afterEach(() => jest.restoreAllMocks());

  it('returns a non-empty PDF', async () => {
    const buf = await renderReportPdf(report({}, [entry(1)]));
    expect(buf.length).toBeGreaterThan(1000);
    expect(buf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('does not throw on a name with characters outside the font', async () => {
    const buf = await renderReportPdf(
      report(
        {
          participants: [{ displayName: '中文😀', role: 'organizer', left: false }],
          header: { ...report().header, name: '東京 trip' },
        },
        [{ ...entry(1), by: '中文', detail: '😀' }],
      ),
    );
    expect(buf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('draws Latin Extended names without a fallback to "?"', async () => {
    const text = jest.spyOn(PDFDocument.prototype, 'text');
    const buf = await renderReportPdf(
      report({
        participants: [{ displayName: 'Małgorzata Şule Nguyễn', role: 'guest', left: false }],
      }),
    );
    expect(buf.subarray(0, 4).toString()).toBe('%PDF');
    const drawn = text.mock.calls.map((c) => c[0]).join('|');
    expect(drawn).toContain('ł');
    expect(drawn).toContain('Ş');
    expect(drawn).toContain('ễ');
    expect(drawn).not.toContain('?');
  });

  it('lists the update and update-reply totals', async () => {
    const text = jest.spyOn(PDFDocument.prototype, 'text');
    await renderReportPdf(report());
    const drawn = text.mock.calls.map((c) => c[0]).join('|');
    expect(drawn).toContain('Updates: 2');
    expect(drawn).toContain('Update replies: 5');
  });

  it('draws the disclosure footer on every page', async () => {
    const text = jest.spyOn(PDFDocument.prototype, 'text');
    const timeline = Array.from({ length: 120 }, (_, i) => entry(i));
    const buf = await renderReportPdf(report({}, timeline));
    const pages = pageCount(buf);
    expect(pages).toBeGreaterThanOrEqual(3);
    const footers = text.mock.calls.filter((c) => c[0] === REPORT_FOOTER).length;
    expect(footers).toBe(pages);
  });
});

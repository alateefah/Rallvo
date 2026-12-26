import { ApiError } from './api';
import { BANNED_COPY } from './demo/copy-rules';
import {
  deleteReport,
  endErrorMessage,
  endOuting,
  reportActionErrorMessage,
  reportPdfUrl,
  sendFeedback,
} from './report-api';

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
});

describe('report-api', () => {
  it('posts the end, deletes the report and sends feedback to the API paths', async () => {
    const call = jest.fn().mockResolvedValue(undefined);
    await endOuting(call, 'o1');
    await deleteReport(call, 'o1');
    await sendFeedback(call, 'o1', { rating: 'mixed', comment: 'ok' });
    expect(call).toHaveBeenNthCalledWith(1, '/outings/o1/end', { method: 'POST' });
    expect(call).toHaveBeenNthCalledWith(2, '/outings/o1/report', { method: 'DELETE' });
    expect(call).toHaveBeenNthCalledWith(3, '/outings/o1/feedback', {
      method: 'POST',
      body: JSON.stringify({ rating: 'mixed', comment: 'ok' }),
    });
  });

  it('builds the PDF link against the API base', () => {
    expect(reportPdfUrl('o1')).toBe('http://api.test/v1/outings/o1/report.pdf');
  });

  it('maps end failures to plain words', () => {
    expect(endErrorMessage(new ApiError(409, 'x', 'outing_not_active'))).toMatch(/can't be ended/);
    expect(endErrorMessage(new ApiError(401, 'x'))).toMatch(/signed out/);
    expect(endErrorMessage(new TypeError('network'))).toMatch(/couldn't reach/);
    expect(endErrorMessage(new ApiError(500, 'raw'))).toBe('Something went wrong. Try again.');
  });

  it('maps report action failures to plain words', () => {
    expect(reportActionErrorMessage(new ApiError(404, 'x'))).toMatch(/no longer available/);
    expect(reportActionErrorMessage(new ApiError(500, 'raw'))).not.toMatch(/raw/);
  });

  it('uses no banned copy', () => {
    const all = [
      endErrorMessage(new ApiError(409, 'x', 'outing_not_active')),
      endErrorMessage(new ApiError(404, 'x')),
      endErrorMessage(new ApiError(500, 'x')),
      endErrorMessage(new ApiError(401, 'x')),
      endErrorMessage(new TypeError('n')),
      reportActionErrorMessage(new ApiError(404, 'x')),
      reportActionErrorMessage(new ApiError(500, 'x')),
    ];
    for (const text of all) expect(text).not.toMatch(BANNED_COPY);
  });
});

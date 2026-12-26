import { BANNED_COPY } from '@/lib/demo/copy-rules';
import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makeReport } from '@/testing/report';

const replace = jest.fn();
const push = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push }),
  useParams: () => ({ id: 'out-1' }),
}));

import ReportPage from './page';

const fetchMock = jest.fn();
beforeEach(() => {
  replace.mockClear();
  push.mockClear();
  fetchMock.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
});

const respond = (report = makeReport()) =>
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === 'DELETE') return { ok: true, status: 204, json: async () => undefined };
    if (init?.method === 'POST') return { ok: true, status: 204, json: async () => undefined };
    return { ok: true, status: 200, json: async () => report };
  });

describe('report page', () => {
  it('shows the title, window line, download link, delete row, feedback and the report', async () => {
    respond();
    render(<ReportPage />);
    expect(await screen.findByRole('heading', { name: 'Outing report' })).toBeInTheDocument();
    expect(
      await screen.findByText('Available until Mon 11 Jan, 3:00 PM (your report is deleted then)'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Download PDF' })).toHaveAttribute(
      'href',
      'http://api.test/v1/outings/out-1/report.pdf',
    );
    expect(screen.getByRole('button', { name: 'Delete report now' })).toBeInTheDocument();
    expect(screen.getByText('How did coordinating go?')).toBeInTheDocument();
    expect(
      screen.getByText(/Everything here was reported by participants in Rallvo/),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Timeline' })).toBeInTheDocument();
    // The PDF is a link, never fetched.
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('report.pdf'))).toBe(false);
  });

  it('feedback shows the thanks message', async () => {
    respond();
    const user = userEvent.setup();
    render(<ReportPage />);
    await user.click(await screen.findByRole('radio', { name: 'Went well' }));
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Thanks. This helps us improve Rallvo.')).toBeInTheDocument();
  });

  it('deleting the report returns to the outing page', async () => {
    respond();
    const user = userEvent.setup();
    render(<ReportPage />);
    await user.click(await screen.findByRole('button', { name: 'Delete report now' }));
    await user.click(screen.getByRole('button', { name: 'Delete now' }));
    await screen.findByRole('heading', { name: 'Outing report' });
    await new Promise((r) => setTimeout(r, 0));
    expect(push).toHaveBeenCalledWith('/outings/out-1');
  });

  it('says the report is no longer available on a 404', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) });
    render(<ReportPage />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('no longer available');
    expect(alert.textContent).not.toMatch(BANNED_COPY);
    expect(screen.queryByRole('link', { name: 'Download PDF' })).toBeNull();
  });

  it('a failed load shows plain words without banned copy', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    render(<ReportPage />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("We couldn't load this report");
    expect(alert.textContent).not.toMatch(BANNED_COPY);
  });

  describe('when the window closes while the page is open', () => {
    afterEach(() => jest.useRealTimers());

    it('replaces the report with the no-longer-available state at availableUntil', async () => {
      jest.useFakeTimers({ now: new Date('2027-01-11T19:00:00.000Z'), doNotFake: ['nextTick'] });
      respond(makeReport());
      render(<ReportPage />);
      expect(await screen.findByRole('link', { name: 'Download PDF' })).toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'Timeline' })).toBeInTheDocument();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
      });
      expect(screen.getByRole('alert')).toHaveTextContent('no longer available');
      expect(screen.queryByRole('link', { name: 'Download PDF' })).toBeNull();
      expect(screen.queryByRole('region', { name: 'Timeline' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Delete report now' })).toBeNull();
      expect(screen.getByRole('link', { name: 'Back to the outing' })).toBeInTheDocument();
    });

    it('shows the unavailable state straight away when the window is already over', async () => {
      jest.useFakeTimers({ now: new Date('2027-01-12T00:00:00.000Z'), doNotFake: ['nextTick'] });
      respond(makeReport());
      render(<ReportPage />);
      expect(await screen.findByRole('alert')).toHaveTextContent('no longer available');
      expect(screen.queryByRole('region', { name: 'Timeline' })).toBeNull();
    });
  });
});

import { render, screen, waitFor } from '@testing-library/react';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import userEvent from '@testing-library/user-event';

const replace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));

import { JoinForm } from './join-form';

const fetchMock = jest.fn();
const PREVIEW = {
  organizerName: 'Amara',
  startsAt: '2027-01-09T15:00:00.000Z',
  endsAt: '2027-01-09T21:00:00.000Z',
  timeZone: 'America/Toronto',
};
const ok = (body: unknown, status = 200) => ({ ok: true, status, json: async () => body });
const fail = (status: number, body: object = {}) => ({ ok: false, status, json: async () => body });
const UNAVAILABLE = "This invite link isn't working. Ask the organizer for a new one.";

beforeEach(() => {
  replace.mockClear();
  fetchMock.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
  window.location.hash = '#tok123';
});

describe('JoinForm', () => {
  it('says the link is not working when there is no fragment, without calling the API', async () => {
    window.location.hash = '';
    render(<JoinForm />);
    expect(await screen.findByText(UNAVAILABLE)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('previews with the token in the body and shows the organizer, dates and no outing name', async () => {
    fetchMock.mockResolvedValue(ok(PREVIEW));
    render(<JoinForm />);
    expect(
      await screen.findByRole('heading', { name: 'Amara invited you to an outing on Rallvo' }),
    ).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/v1/invitations/preview');
    expect(JSON.parse(init.body)).toEqual({ token: 'tok123' });
    expect(screen.getByText(/Sat 9 Jan 2027, 10:00 AM/)).toBeInTheDocument();
    expect(screen.getByLabelText('Your name')).toBeInTheDocument();
    expect(
      screen.getByText('So the organizer recognises you. No email or phone needed.'),
    ).toBeInTheDocument();
  });

  it('goes straight to the group page when this device already has a session', async () => {
    fetchMock.mockResolvedValue(ok({ ...PREVIEW, existing: { outingId: 'o1' } }));
    render(<JoinForm />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/g/o1'));
  });

  it('shows the too-many-tries copy on 429', async () => {
    fetchMock.mockResolvedValue(fail(429));
    render(<JoinForm />);
    expect(
      await screen.findByText(
        'Too many tries from this network. Wait a few minutes and try again.',
      ),
    ).toBeInTheDocument();
  });

  it('tells a full waiting list apart from a throttled network', async () => {
    fetchMock.mockResolvedValue(fail(429, { code: 'too_many_requests' }));
    render(<JoinForm />);
    expect(
      await screen.findByText(
        'This group has too many waiting requests right now. Ask the organizer to approve or decline them, then try again.',
      ),
    ).toBeInTheDocument();
  });

  it('shows the waiting-list copy when joining hits the cap', async () => {
    fetchMock
      .mockResolvedValueOnce(ok(PREVIEW))
      .mockResolvedValueOnce(fail(429, { code: 'too_many_requests' }));
    const user = userEvent.setup();
    render(<JoinForm />);
    await user.type(await screen.findByLabelText('Your name'), 'Dana');
    await user.click(screen.getByRole('button', { name: 'Ask to join' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/too many waiting requests/);
  });

  it('shows the not-working copy on an unavailable invite', async () => {
    fetchMock.mockResolvedValue(fail(404, { code: 'invite_unavailable' }));
    render(<JoinForm />);
    expect(await screen.findByText(UNAVAILABLE)).toBeInTheDocument();
  });

  it('posts the trimmed name and replaces the route', async () => {
    fetchMock
      .mockResolvedValueOnce(ok(PREVIEW))
      .mockResolvedValueOnce(ok({ outingId: 'o9', status: 'pending' }, 201));
    const user = userEvent.setup();
    render(<JoinForm />);
    await user.type(await screen.findByLabelText('Your name'), '  Dana  ');
    await user.click(screen.getByRole('button', { name: 'Ask to join' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/g/o9'));
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('http://api.test/v1/invitations/join');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ token: 'tok123', displayName: 'Dana' });
  });

  it('rejects an empty or over-long name without calling the API', async () => {
    fetchMock.mockResolvedValue(ok(PREVIEW));
    const user = userEvent.setup();
    render(<JoinForm />);
    await user.click(await screen.findByRole('button', { name: 'Ask to join' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Use 1 to 40 characters.');
    await user.type(screen.getByLabelText('Your name'), 'x'.repeat(41));
    await user.click(screen.getByRole('button', { name: 'Ask to join' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Use 1 to 40 characters.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows an inline error when joining fails', async () => {
    fetchMock
      .mockResolvedValueOnce(ok(PREVIEW))
      .mockResolvedValueOnce(fail(409, { code: 'group_full' }));
    const user = userEvent.setup();
    render(<JoinForm />);
    await user.type(await screen.findByLabelText('Your name'), 'Dana');
    await user.click(screen.getByRole('button', { name: 'Ask to join' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/group is full/i);
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows the declined message and stays on the form when the request was not approved', async () => {
    fetchMock
      .mockResolvedValueOnce(ok(PREVIEW))
      .mockResolvedValueOnce(fail(403, { code: 'request_declined' }));
    const user = userEvent.setup();
    render(<JoinForm />);
    await user.type(await screen.findByLabelText('Your name'), 'Dana');
    await user.click(screen.getByRole('button', { name: 'Ask to join' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Your request wasn't approved. Ask the organizer for a new link if you think this is a mistake.",
    );
    expect(replace).not.toHaveBeenCalled();
  });
});

describe('JoinForm disclosure', () => {
  it('tells the guest what may appear in the report and when the group is deleted', async () => {
    fetchMock.mockResolvedValue(ok(PREVIEW));
    render(<JoinForm />);
    const text =
      "What you share here, including reports about children, may appear in the organizer's end-of-outing report. Rallvo deletes the group's details 24 hours after the outing ends.";
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(text).not.toMatch(BANNED_COPY);
    expect(screen.getByLabelText('Your name').getAttribute('aria-describedby')).toContain(
      'join-disclosure',
    );
    expect(document.getElementById('join-disclosure')).toHaveTextContent(text);
  });
});

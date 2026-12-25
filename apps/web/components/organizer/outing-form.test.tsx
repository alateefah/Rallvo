import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makeOuting } from '@/testing/outing';

const push = jest.fn();
const replace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }) }));

import { OutingForm } from './outing-form';

const fetchMock = jest.fn();
beforeEach(() => {
  push.mockClear();
  replace.mockClear();
  fetchMock.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
});

const fail = (status: number, body: object) =>
  fetchMock.mockResolvedValue({ ok: false, status, json: async () => body });

// Before every date used below, in every zone the tests run in.
const NOW = new Date('2027-01-05T17:00:00Z');
type User = ReturnType<typeof userEvent.setup>;

const panel = () => within(document.getElementById('when-panel') as HTMLElement);
const when = () => document.getElementById('when') as HTMLElement;

async function openWhen(user: User) {
  await user.click(when());
}

async function pickDay(user: User, dayText: RegExp) {
  await user.click(panel().getByRole('button', { name: dayText }));
}

async function setTime(user: User, id: 'start-time' | 'end-time', value: string) {
  const input = document.getElementById(id) as HTMLInputElement;
  await user.clear(input);
  await user.type(input, value);
}

async function fillCreate(user: User, endDay = /\b16 January\b/) {
  await user.type(screen.getByLabelText('Outing name'), 'Palm Cove weekend');
  await openWhen(user);
  await pickDay(user, /\b9 January\b/);
  await pickDay(user, endDay);
  await setTime(user, 'start-time', '10:00');
  await setTime(user, 'end-time', '18:00');
  await user.click(panel().getByRole('button', { name: 'Done' }));
}

describe('OutingForm: create', () => {
  it('pre-fills the time zone from the device', () => {
    const spy = jest
      .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
      .mockReturnValue({ timeZone: 'America/Toronto' } as Intl.ResolvedDateTimeFormatOptions);
    render(<OutingForm mode="create" now={NOW} />);
    expect(screen.getByLabelText('Time zone')).toHaveValue('America/Toronto');
    expect(screen.getByText(/Taken from this device/)).toBeInTheDocument();
    spy.mockRestore();
  });

  it('posts the local schedule and opens the outing', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 201, json: async () => ({ id: 'new-1' }) });
    const user = userEvent.setup();
    render(<OutingForm mode="create" now={NOW} />);
    await fillCreate(user);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/outings/new-1'));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/v1/outings');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      name: 'Palm Cove weekend',
      startLocal: '2027-01-09T10:00',
      endLocal: '2027-01-16T18:00',
    });
    expect(typeof body.timeZone).toBe('string');
    expect(body).not.toHaveProperty('destination');
  });

  it('shows too_long inline under the end fields, with aria-describedby', async () => {
    fail(400, { message: 'raw', code: 'too_long', field: undefined });
    const user = userEvent.setup();
    render(<OutingForm mode="create" now={NOW} />);
    await fillCreate(user);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'An outing can last up to 7 days (168 hours). This one is 7 days, 8 hours',
    );
    expect(alert).not.toHaveTextContent('raw');
    expect(alert.id).toBe('end-error');
    expect(when()).toHaveAttribute('aria-describedby', 'end-error');
    expect(when()).toHaveAttribute('data-invalid', 'true');
    expect(document.getElementById('start-error')).toBeNull();
  });

  it('shows nonexistent_local_time under the field the API names', async () => {
    fail(400, { message: 'raw', code: 'nonexistent_local_time', field: 'start' });
    const user = userEvent.setup();
    render(<OutingForm mode="create" now={NOW} />);
    await fillCreate(user);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      "This time doesn't exist on that date (clocks change). Pick another time.",
    );
    expect(alert.id).toBe('start-error');
    expect(when()).toHaveAttribute('aria-describedby', 'start-error');
  });

  it('turns other codes into a plain role=alert message', async () => {
    fail(429, { message: 'raw', code: 'too_many_unpaid' });
    const user = userEvent.setup();
    render(<OutingForm mode="create" now={NOW} />);
    await fillCreate(user);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    const alert = await screen.findByRole('alert');
    expect(alert).not.toHaveTextContent(/too_many_unpaid|raw/);
  });

  it('asks for a name without calling the API', async () => {
    const user = userEvent.setup();
    render(<OutingForm mode="create" now={NOW} />);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    const alerts = await screen.findAllByRole('alert');
    expect(alerts[0]).toHaveTextContent('Enter a name for the outing.');
    expect(screen.getByLabelText('Outing name')).toHaveAttribute('aria-describedby', alerts[0]!.id);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('OutingForm: edit', () => {
  it('pre-fills from the outing and sends only the changed fields for a draft', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    const user = userEvent.setup();
    render(<OutingForm mode="edit" outing={makeOuting()} now={NOW} />);
    expect(when()).toHaveTextContent('Sat 9 Jan, 10:00 AM to Sun 10 Jan, 6:00 PM');
    expect(screen.getByLabelText('Time zone')).toHaveValue('America/Toronto');
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/outings/out-1'));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/v1/outings/out-1');
    expect(init.method).toBe('PATCH');
    // Unchanged schedule is not resent (F11).
    expect(JSON.parse(init.body)).toEqual({
      name: 'Palm Cove weekend',
      destination: 'Palm Cove Resort',
      venueContact: 'Front desk, ext. 0',
    });
  });

  it('locks the schedule once paid, and leaves it out of the request', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    const user = userEvent.setup();
    render(
      <OutingForm
        mode="edit"
        outing={makeOuting({ status: 'scheduled', isPaid: true, hasEntitlement: true })}
      />,
    );
    expect(screen.getByLabelText('Time zone')).toBeDisabled();
    expect(when()).toBeDisabled();
    expect(screen.getByLabelText('Outing name')).toBeEnabled();
    expect(screen.getAllByText('Locked because the pass covers these dates')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      name: 'Palm Cove weekend',
      destination: 'Palm Cove Resort',
      venueContact: 'Front desk, ext. 0',
    });
  });

  it('also locks the name once the outing has started', () => {
    render(
      <OutingForm
        mode="edit"
        outing={makeOuting({ status: 'active', isPaid: true, hasEntitlement: true })}
      />,
    );
    expect(screen.getByLabelText('Outing name')).toBeDisabled();
    expect(screen.getByLabelText(/^Destination/)).toBeEnabled();
  });
});

describe('OutingForm: fix round 1', () => {
  it('F5: after mount, the device zone and common zones come first', () => {
    const spy = jest
      .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
      .mockReturnValue({ timeZone: 'Europe/Paris' } as Intl.ResolvedDateTimeFormatOptions);
    render(<OutingForm mode="create" now={NOW} />);
    const values = Array.from(
      (screen.getByLabelText('Time zone') as HTMLSelectElement).querySelectorAll('option'),
    ).map((o) => o.value);
    expect(values[0]).toBe('Europe/Paris');
    expect(values.indexOf('America/Toronto')).toBeGreaterThan(-1);
    expect(values.indexOf('America/Toronto')).toBeLessThan(values.indexOf('Africa/Abidjan'));
    expect(new Set(values).size).toBe(values.length);
    spy.mockRestore();
  });

  it('F2: a 401 on save goes to sign-in', async () => {
    fail(401, { message: 'x' });
    const user = userEvent.setup();
    render(<OutingForm mode="create" now={NOW} />);
    await fillCreate(user);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
  });

  it('F11: renaming a draft does not resend an unchanged schedule', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    const user = userEvent.setup();
    render(<OutingForm mode="edit" outing={makeOuting()} now={NOW} />);
    await user.type(screen.getByLabelText('Outing name'), ' 2');
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).not.toHaveProperty('startLocal');
    expect(body).not.toHaveProperty('timeZone');
    expect(body.name).toBe('Palm Cove weekend 2');
  });

  it('F11: a changed end date sends all three schedule fields together', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    const user = userEvent.setup();
    render(<OutingForm mode="edit" outing={makeOuting()} now={NOW} />);
    await openWhen(user);
    await pickDay(user, /\b9 January\b/);
    await pickDay(user, /\b11 January\b/);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      timeZone: 'America/Toronto',
      startLocal: '2027-01-09T10:00',
      endLocal: '2027-01-11T18:00',
    });
  });

  it('F14: locked inputs point at the lock note; the first error gets focus', async () => {
    const { unmount } = render(
      <OutingForm
        mode="edit"
        outing={makeOuting({ status: 'scheduled', isPaid: true, hasEntitlement: true })}
      />,
    );
    const note = screen.getByText('Locked because the pass covers these dates');
    expect(note.id).toBe('schedule-locked');
    for (const el of [screen.getByLabelText('Time zone'), when()]) {
      expect(el).toHaveAttribute('aria-describedby', note.id);
    }
    unmount();
    const user = userEvent.setup();
    render(<OutingForm mode="create" now={NOW} />);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    await waitFor(() => expect(screen.getByLabelText('Outing name')).toHaveFocus());
  });
});

describe('OutingForm: When field', () => {
  it('edit keeps an off-step time exactly', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    const user = userEvent.setup();
    render(
      <OutingForm
        mode="edit"
        outing={makeOuting({
          startsAt: '2027-01-09T15:07:00.000Z',
          endsAt: '2027-01-10T21:23:00.000Z',
        })}
        now={NOW}
      />,
    );
    expect(when()).toHaveTextContent('10:07 AM');
    await openWhen(user);
    await pickDay(user, /\b9 January\b/);
    await pickDay(user, /\b11 January\b/);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.startLocal).toBe('2027-01-09T10:07');
    expect(body.endLocal).toBe('2027-01-11T16:23');
  });

  it('a start day only asks for an end and focuses the When trigger', async () => {
    const user = userEvent.setup();
    render(<OutingForm mode="create" now={NOW} />);
    await user.type(screen.getByLabelText('Outing name'), 'Palm Cove weekend');
    await openWhen(user);
    await pickDay(user, /\b9 January\b/);
    await setTime(user, 'start-time', '10:00');
    await user.click(panel().getByRole('button', { name: 'Done' }));
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    expect(await screen.findByText('Choose an end date and time.')).toHaveAttribute(
      'id',
      'end-error',
    );
    expect(fetchMock).not.toHaveBeenCalled();
    await waitFor(() => expect(when()).toHaveFocus());
  });

  it('a locked schedule disables the trigger, described by the lock note', () => {
    render(
      <OutingForm
        mode="edit"
        outing={makeOuting({ status: 'scheduled', isPaid: true, hasEntitlement: true })}
      />,
    );
    expect(when()).toBeDisabled();
    expect(when()).toHaveAttribute('aria-describedby', 'schedule-locked');
  });

  it('uses the new type: no bold, no eyebrow, a Notice for errors', async () => {
    const user = userEvent.setup();
    const { container } = render(<OutingForm mode="create" now={NOW} />);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    await screen.findAllByRole('alert');
    expect(container.querySelector('.font-bold')).toBeNull();
    expect(container.querySelector('.eyebrow')).toBeNull();
    expect(screen.getByText('After payment')).toHaveClass('font-medium');
  });
});

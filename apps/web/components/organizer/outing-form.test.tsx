import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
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

async function fillCreate(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Outing name'), 'Palm Cove weekend');
  await user.type(screen.getByLabelText('Starts'), '2027-01-09');
  await user.type(screen.getByLabelText(/^Time.*start/i), '10:00');
  await user.type(screen.getByLabelText('Ends'), '2027-01-17');
  await user.type(screen.getByLabelText(/^Time.*end/i), '18:00');
}

describe('OutingForm: create', () => {
  it('pre-fills the time zone from the device', () => {
    const spy = jest
      .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
      .mockReturnValue({ timeZone: 'America/Toronto' } as Intl.ResolvedDateTimeFormatOptions);
    render(<OutingForm mode="create" />);
    expect(screen.getByLabelText('Time zone')).toHaveValue('America/Toronto');
    expect(screen.getByText(/Taken from this device/)).toBeInTheDocument();
    spy.mockRestore();
  });

  it('posts the local schedule and opens the outing', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 201, json: async () => ({ id: 'new-1' }) });
    const user = userEvent.setup();
    render(<OutingForm mode="create" />);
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
      endLocal: '2027-01-17T18:00',
    });
    expect(typeof body.timeZone).toBe('string');
    expect(body).not.toHaveProperty('destination');
  });

  it('shows too_long inline under the end fields, with aria-describedby', async () => {
    fail(400, { message: 'raw', code: 'too_long', field: undefined });
    const user = userEvent.setup();
    render(<OutingForm mode="create" />);
    await fillCreate(user);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'An outing can last up to 7 days (168 hours). This one is 8 days',
    );
    expect(alert).not.toHaveTextContent('raw');
    expect(screen.getByLabelText('Ends')).toHaveAttribute('aria-describedby', alert.id);
    expect(screen.getByLabelText('Ends')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Starts')).not.toHaveAttribute('aria-invalid');
  });

  it('shows nonexistent_local_time under the field the API names', async () => {
    fail(400, { message: 'raw', code: 'nonexistent_local_time', field: 'start' });
    const user = userEvent.setup();
    render(<OutingForm mode="create" />);
    await fillCreate(user);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      "This time doesn't exist on that date (clocks change). Pick another time.",
    );
    expect(screen.getByLabelText('Starts')).toHaveAttribute('aria-describedby', alert.id);
  });

  it('turns other codes into a plain role=alert message', async () => {
    fail(429, { message: 'raw', code: 'too_many_unpaid' });
    const user = userEvent.setup();
    render(<OutingForm mode="create" />);
    await fillCreate(user);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    const alert = await screen.findByRole('alert');
    expect(alert).not.toHaveTextContent(/too_many_unpaid|raw/);
  });

  it('asks for a name without calling the API', async () => {
    const user = userEvent.setup();
    render(<OutingForm mode="create" />);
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
    render(<OutingForm mode="edit" outing={makeOuting()} />);
    expect(screen.getByLabelText('Starts')).toHaveValue('2027-01-09');
    expect(screen.getByLabelText(/^Time.*start/i)).toHaveValue('10:00');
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
    for (const label of ['Time zone', 'Starts', 'Ends']) {
      expect(screen.getByLabelText(label)).toBeDisabled();
    }
    expect(screen.getByLabelText(/^Time.*start/i)).toBeDisabled();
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
    render(<OutingForm mode="create" />);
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
    render(<OutingForm mode="create" />);
    await fillCreate(user);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
  });

  it('F11: renaming a draft does not resend an unchanged schedule', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    const user = userEvent.setup();
    render(<OutingForm mode="edit" outing={makeOuting()} />);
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
    render(<OutingForm mode="edit" outing={makeOuting()} />);
    await user.clear(screen.getByLabelText('Ends'));
    await user.type(screen.getByLabelText('Ends'), '2027-01-11');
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
    for (const label of ['Time zone', 'Starts', 'Ends']) {
      expect(screen.getByLabelText(label)).toHaveAttribute('aria-describedby', note.id);
    }
    unmount();
    const user = userEvent.setup();
    render(<OutingForm mode="create" />);
    await user.click(screen.getByRole('button', { name: 'Save outing' }));
    await waitFor(() => expect(screen.getByLabelText('Outing name')).toHaveFocus());
  });
});

import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makeOuting } from '@/testing/outing';

const push = jest.fn();
const replace = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }) }));

import { DeleteDraft } from './delete-draft';

const fetchMock = jest.fn();
beforeEach(() => {
  push.mockClear();
  replace.mockClear();
  fetchMock.mockReset();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  global.fetch = fetchMock as unknown as typeof fetch;
});

const open = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: 'Delete draft' }));

describe('DeleteDraft', () => {
  it('shows only for an unpaid, unheld draft with no open checkout', () => {
    const { container, rerender } = render(<DeleteDraft outing={makeOuting()} />);
    expect(screen.getByRole('button', { name: 'Delete draft' })).toBeInTheDocument();
    for (const o of [
      { isPaid: true, hasEntitlement: true, status: 'scheduled' as const },
      { isPaid: false, hasEntitlement: true, status: 'draft' as const },
      { underReview: true, status: 'payment_pending' as const },
      { hasOpenCheckout: true, status: 'payment_pending' as const },
      { status: 'payment_pending' as const },
      { status: 'scheduled' as const },
    ]) {
      rerender(<DeleteDraft outing={makeOuting(o)} />);
      expect(container).toBeEmptyDOMElement();
    }
  });

  it('asks first, moves focus to the confirm step, and Keep it / Escape cancel', async () => {
    const user = userEvent.setup();
    render(<DeleteDraft outing={makeOuting()} />);
    await open(user);
    const confirm = screen.getByRole('group', { name: "Delete this draft? This can't be undone." });
    expect(confirm).toHaveFocus();
    expect(confirm).toHaveClass('border-rule', 'bg-card');
    expect(confirm).not.toHaveClass('shadow-lift');
    expect(document.querySelector('.font-bold')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete draft' })).toHaveFocus();
    await open(user);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('deletes once (pending guard) and goes to My outings', async () => {
    let resolve!: (v: unknown) => void;
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)));
    const user = userEvent.setup();
    render(<DeleteDraft outing={makeOuting()} />);
    await open(user);
    const go = screen.getAllByRole('button', { name: 'Delete draft' }).at(-1)!;
    await user.click(go);
    await user.click(go);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/v1/outings/out-1');
    expect(init.method).toBe('DELETE');
    resolve({ ok: true, status: 204, json: async () => undefined });
    await waitFor(() => expect(push).toHaveBeenCalledWith('/outings'));
  });

  it('409 outing_not_deletable gives a plain alert and no redirect', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ message: 'raw', code: 'outing_not_deletable' }),
    });
    const user = userEvent.setup();
    render(<DeleteDraft outing={makeOuting()} />);
    await open(user);
    await user.click(screen.getAllByRole('button', { name: 'Delete draft' }).at(-1)!);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      "This outing can't be deleted now. Refresh to see its latest status.",
    );
    expect(alert).not.toHaveTextContent(/raw|_/);
    expect(push).not.toHaveBeenCalled();
  });

  it('401 goes to sign-in through the shared hook', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, json: async () => ({}) });
    const user = userEvent.setup();
    render(<DeleteDraft outing={makeOuting()} />);
    await open(user);
    await user.click(screen.getAllByRole('button', { name: 'Delete draft' }).at(-1)!);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
    expect(push).not.toHaveBeenCalled();
  });
});

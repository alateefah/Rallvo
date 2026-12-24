import { renderHook, waitFor } from '@testing-library/react';
import { useMe } from './use-me';

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('useMe', () => {
  it('returns the organizer', async () => {
    const organizer = { id: 'o1', name: 'Priya', email: 'p@example.test' };
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ organizer }) });
    const { result } = renderHook(() => useMe());
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.organizer).toEqual(organizer);
  });

  it('returns null on 401', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, json: async () => ({ message: 'x' }) });
    const { result } = renderHook(() => useMe());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.organizer).toBeNull();
  });
});

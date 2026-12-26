/** @jest-environment node */
import { POST, GET, PUT, DELETE, PATCH } from './route';

const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789_-ABCDE';
const post = (body: unknown, raw = false) =>
  POST(
    new Request('http://localhost/push-receipt', {
      method: 'POST',
      body: raw ? (body as string) : JSON.stringify(body),
    }),
  );

describe('POST /push-receipt', () => {
  const original = global.fetch;
  let fetchMock: jest.Mock;
  beforeEach(() => {
    fetchMock = jest.fn().mockResolvedValue(new Response(null, { status: 204 }));
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  afterAll(() => {
    global.fetch = original;
  });

  it('forwards a valid token to the API', async () => {
    expect(TOKEN).toHaveLength(43);
    const res = await post({ token: TOKEN });
    expect(res.status).toBe(204);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/v1\/push\/receipts$/);
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body as string)).toEqual({ token: TOKEN });
  });

  it('answers 204 when the API fails or is unreachable', async () => {
    fetchMock.mockResolvedValueOnce(new Response('x', { status: 500 }));
    expect((await post({ token: TOKEN })).status).toBe(204);
    fetchMock.mockRejectedValueOnce(new Error('down'));
    expect((await post({ token: TOKEN })).status).toBe(204);
  });

  it.each([{ token: 'short' }, { token: 7 }, {}, null, [], { token: `${TOKEN}x` }])(
    'rejects %j without calling the API',
    async (body) => {
      expect((await post(body)).status).toBe(204);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('answers 204 when the upstream call times out', async () => {
    fetchMock.mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'));
    expect((await post({ token: TOKEN })).status).toBe(204);
  });

  it('rejects a body that is not JSON without calling the API', async () => {
    expect((await post('not json', true)).status).toBe(204);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers 405 to other methods', () => {
    for (const m of [GET, PUT, DELETE, PATCH]) expect(m().status).toBe(405);
  });
});

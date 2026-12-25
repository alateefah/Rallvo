/** @jest-environment node */
import { GET } from './route';

const ID = '0b7e6f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const call = (outingId: string) =>
  GET(new Request('http://localhost/x'), { params: Promise.resolve({ outingId }) });

describe('guest manifest', () => {
  it('scopes to the outing page', async () => {
    const res = await call(ID);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/manifest+json');
    expect(await res.json()).toMatchObject({ start_url: `/g/${ID}`, scope: `/g/${ID}` });
  });

  it('404s for a non-UUID id', async () => {
    expect((await call('nope')).status).toBe(404);
    expect((await call('<script>')).status).toBe(404);
  });
});

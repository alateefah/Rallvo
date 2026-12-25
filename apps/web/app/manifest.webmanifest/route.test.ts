/** @jest-environment node */
import { GET } from './route';

describe('organizer manifest', () => {
  it('starts and scopes at /outings as manifest+json', async () => {
    const res = GET();
    expect(res.headers.get('content-type')).toContain('application/manifest+json');
    expect(await res.json()).toMatchObject({ start_url: '/outings', scope: '/outings' });
  });
});

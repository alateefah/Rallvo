/**
 * @jest-environment node
 */
import { renderToString } from 'react-dom/server';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

import { OutingForm } from './outing-form';

describe('OutingForm server render (F5)', () => {
  it('has no device-dependent time zone list, so hydration cannot mismatch', () => {
    const html = renderToString(<OutingForm mode="create" />);
    expect(html).toContain('Detecting time zone');
    expect(html).not.toContain('Africa/Abidjan');
    expect(html).not.toContain('America/Toronto');
  });

  it('renders the When field on the server', () => {
    const html = renderToString(<OutingForm mode="create" />);
    expect(html).toContain('id="when"');
    expect(html).toContain('Start and end');
  });
});

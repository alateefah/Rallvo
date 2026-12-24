import { render } from '@testing-library/react';
import PrivacyPage from './privacy/page';

jest.mock('@/lib/legal', () => ({
  LEGAL: { businessName: '', province: '', contactRetention: '', lastUpdated: '' },
}));

describe('Privacy with every legal value blank', () => {
  it('makes no deletion claim', () => {
    const { container } = render(<PrivacyPage />);
    expect(container.textContent).not.toMatch(/deleted automatically|Canadian company/i);
  });

  it('names the hosts, the US storage, the inbox and Sentry sampling', () => {
    const { container } = render(<PrivacyPage />);
    const text = container.textContent ?? '';
    expect(text).toMatch(/Vercel/);
    expect(text).toMatch(/United States \(Amazon Web Services\)/);
    expect(text).toMatch(/Rallvo inbox/);
    expect(text).toMatch(/performance data from a sample of visits/);
    expect(text).toMatch(/update this page/);
  });
});

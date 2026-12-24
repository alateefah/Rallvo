import { render } from '@testing-library/react';
import PrivacyPage from './privacy/page';
import TermsPage from './terms/page';

jest.mock('@/lib/legal', () => ({
  LEGAL: {
    businessName: 'Example Co',
    province: 'Ontario',
    contactRetention: '24 months',
    lastUpdated: '1 January 2027',
  },
}));

describe('legal pages with every value filled', () => {
  it('Privacy reads correctly', () => {
    const { container } = render(<PrivacyPage />);
    const text = container.textContent ?? '';
    expect(text).toContain('Rallvo is run by Example Co, Ontario, Canada. Questions');
    expect(text).toContain('Last updated 1 January 2027');
    expect(text).toContain('Contact enquiries: 24 months, then they are deleted automatically.');
    expect(text).toContain('deleted on the same schedule');
    expect(text).toContain("we'll update the date above");
  });

  it('Terms names the province', () => {
    const { container } = render(<TermsPage />);
    expect(container.textContent).toContain('governed by the laws of Ontario and the federal');
  });
});

import { render, screen, within } from '@testing-library/react';
import { formatCad, GROUP_PASS, PRICE_TAX_NOTE } from '@rallvo/shared';
import { PricingSection } from './pricing-section';

describe('PricingSection', () => {
  it('shows the Group Pass at C$14.99 from the shared catalog', () => {
    expect(GROUP_PASS).toMatchObject({ amountMinor: 1499, currency: 'CAD', billing: 'one_time' });
    expect(formatCad(GROUP_PASS.amountMinor)).toBe('C$14.99');

    render(<PricingSection />);
    expect(screen.getByTestId('group-pass-price')).toHaveTextContent('C$14.99');
    expect(screen.getByText('one time · per group')).toBeInTheDocument();
    expect(screen.getByText(/up to 7 days/)).toBeInTheDocument();
  });

  it('shows C$14.99 + applicable taxes', () => {
    expect(GROUP_PASS.taxInclusive).toBe(false);
    expect(PRICE_TAX_NOTE).toBe('+ applicable taxes');
    render(<PricingSection />);
    expect(screen.getByTestId('group-pass-price')).toHaveTextContent('C$14.99');
    expect(screen.getByText('+ applicable taxes')).toBeInTheDocument();
  });

  it('takes no payment: every call to action is an email link', () => {
    const { container } = render(<PricingSection />);

    expect(screen.getByText(/Not on sale yet/)).toBeInTheDocument();
    const links = within(container).getAllByRole('link');
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link.getAttribute('href')).toMatch(/^mailto:/);
    }
    expect(container.querySelector('form')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('rejects invalid amounts', () => {
    expect(() => formatCad(14.99)).toThrow();
    expect(() => formatCad(-1)).toThrow();
  });
});

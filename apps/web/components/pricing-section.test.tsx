import { render, screen } from '@testing-library/react';
import { formatCad, GROUP_PASS, PRICE_TAX_NOTE } from '@rallvo/shared';
import { PricingSection } from './pricing-section';

describe('PricingSection', () => {
  it('shows the Group Pass at C$14.99 from the shared catalog', () => {
    expect(GROUP_PASS).toMatchObject({ amountMinor: 1499, currency: 'CAD', billing: 'one_time' });
    expect(formatCad(GROUP_PASS.amountMinor)).toBe('C$14.99');

    render(<PricingSection />);
    expect(screen.getByRole('heading', { name: GROUP_PASS.name })).toBeInTheDocument();
    expect(screen.getByTestId('group-pass-price')).toHaveTextContent('C$14.99');
    expect(screen.getByText('one time · per group')).toBeInTheDocument();
    expect(screen.getByText(/up to 7 days/)).toBeInTheDocument();
  });

  it('shows C$14.99 + applicable taxes', () => {
    expect(GROUP_PASS.taxInclusive).toBe(false);
    expect(PRICE_TAX_NOTE).toBe('+ applicable taxes');
    render(<PricingSection />);
    expect(screen.getByText('+ applicable taxes')).toBeInTheDocument();
  });

  it('takes no payment: availability line, one demo link, no badge or form', () => {
    const { container } = render(<PricingSection />);
    expect(screen.getByText('Available when sign-up opens.')).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '/demo');
    expect(links[0]).toHaveTextContent('Explore the demo →');
    expect(container.textContent).not.toMatch(/early access/i);
    expect(container.querySelector('form')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('rejects invalid amounts', () => {
    expect(() => formatCad(14.99)).toThrow();
    expect(() => formatCad(-1)).toThrow();
  });
});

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
    expect(screen.queryByText('One time, per group')).toBeNull();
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
    expect(links[0]).toHaveTextContent(/^Explore the demo$/);
    expect(container.textContent).not.toMatch(/early access/i);
    expect(container.querySelector('form')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the figure row as a description list', () => {
    const pairs: [string, string][] = [
      ['Paid', 'Once'],
      ['Covers', 'One group'],
      ['Outing length', `Up to ${GROUP_PASS.maxDurationDays} days`],
    ];
    const { container } = render(<PricingSection />);
    expect(container.querySelectorAll('dl dt')).toHaveLength(3);
    expect(container.querySelectorAll('dl dd')).toHaveLength(3);
    expect(screen.queryByText('Who pays')).toBeNull();
    for (const [label, value] of pairs) {
      expect(screen.getByText(label).tagName).toBe('DT');
      expect(screen.getByText(value).tagName).toBe('DD');
    }
  });

  it('keeps the full sentence and drops the eyebrow', () => {
    const { container } = render(<PricingSection />);
    const sentence = `One adult pays; everyone they invite joins at no cost. One outing of up to ${GROUP_PASS.maxDurationDays} days. No subscription.`;
    const match = Array.from(container.querySelectorAll('p')).find(
      (p) => p.textContent === sentence,
    );
    expect(match).toBeDefined();
    expect(screen.queryByText('Pricing')).toBeNull();
    expect(screen.getByRole('heading', { name: GROUP_PASS.name })).toBeInTheDocument();
  });

  it('rejects invalid amounts', () => {
    expect(() => formatCad(14.99)).toThrow();
    expect(() => formatCad(-1)).toThrow();
  });
});

import { render, screen } from '@testing-library/react';
import { Badge } from './badge';

describe('Badge', () => {
  it('has no icon on other variants', () => {
    const { container } = render(<Badge variant="success">Paid</Badge>);
    expect(container.querySelector('svg')).not.toBeInTheDocument();
  });

  it('is a small rounded tag, not a pill', () => {
    render(<Badge>Draft</Badge>);
    const b = screen.getByText('Draft');
    expect(b).toHaveClass('rounded', 'font-medium', 'px-2', 'py-1', 'text-[13px]');
    expect(b).not.toHaveClass('rounded-full');
    expect(b).not.toHaveClass('font-bold');
  });
});

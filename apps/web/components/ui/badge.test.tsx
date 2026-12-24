import { render, screen } from '@testing-library/react';
import { Badge } from './badge';

describe('Badge', () => {
  it('adds a decorative clock icon to the stale variant', () => {
    const { container } = render(<Badge variant="stale">Out of date · 20 min</Badge>);
    expect(container.querySelector('svg[aria-hidden="true"]')).toBeInTheDocument();
    expect(screen.getByText('Out of date · 20 min')).toBeInTheDocument();
  });

  it('has no icon on other variants', () => {
    const { container } = render(<Badge variant="success">Paid</Badge>);
    expect(container.querySelector('svg')).not.toBeInTheDocument();
  });
});

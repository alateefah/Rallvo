import { render, screen } from '@testing-library/react';
import { Notice } from './notice';

describe('Notice', () => {
  it('defaults to error and keeps the caller role', () => {
    render(<Notice role="alert">Nope</Notice>);
    const n = screen.getByRole('alert');
    expect(n).toHaveClass('rounded', 'px-4', 'py-3', 'text-sm', 'bg-coral-tint', 'text-coral-deep');
  });

  it('renders success', () => {
    render(
      <Notice role="status" variant="success">
        Saved
      </Notice>,
    );
    expect(screen.getByRole('status')).toHaveClass('bg-teal-tint', 'text-teal-deep');
  });
});

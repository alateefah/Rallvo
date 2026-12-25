import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import { TextInput } from './text-input';

describe('TextInput', () => {
  it('has the Gallery input classes and forwards its ref', () => {
    const ref = createRef<HTMLInputElement>();
    render(<TextInput ref={ref} aria-label="Name" />);
    const input = screen.getByLabelText('Name');
    expect(ref.current).toBe(input);
    expect(input).toHaveClass('h-12', 'w-full', 'rounded', 'border-line', 'bg-card', 'px-3');
    expect(input).toHaveClass('aria-[invalid=true]:border-coral-deep');
    expect(input).not.toHaveClass('disabled:bg-sand');
  });

  it('adds the locked classes when disabled', () => {
    render(<TextInput aria-label="Name" disabled />);
    const input = screen.getByLabelText('Name');
    expect(input).toBeDisabled();
    expect(input).toHaveClass('disabled:bg-sand', 'disabled:text-slate', 'disabled:opacity-100');
  });
});

import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import { SelectInput } from './select-input';

describe('SelectInput', () => {
  it('has the Gallery input classes and no locked classes when enabled', () => {
    render(
      <SelectInput aria-label="Kind">
        <option>a</option>
      </SelectInput>,
    );
    const select = screen.getByRole('combobox', { name: 'Kind' });
    expect(select).toHaveClass('h-12', 'w-full', 'rounded', 'border-line', 'bg-card', 'px-3');
    expect(select).toHaveClass('aria-[invalid=true]:border-coral-deep');
    expect(select).not.toHaveClass('disabled:bg-sand');
  });

  it('adds the locked classes when disabled', () => {
    render(
      <SelectInput aria-label="Kind" disabled>
        <option>a</option>
      </SelectInput>,
    );
    const select = screen.getByRole('combobox', { name: 'Kind' });
    expect(select).toBeDisabled();
    expect(select).toHaveClass('disabled:bg-sand', 'disabled:text-slate', 'disabled:opacity-100');
  });

  it('forwards its ref', () => {
    const ref = createRef<HTMLSelectElement>();
    render(
      <SelectInput ref={ref} aria-label="Kind">
        <option>a</option>
      </SelectInput>,
    );
    expect(ref.current).toBe(screen.getByRole('combobox', { name: 'Kind' }));
  });
});

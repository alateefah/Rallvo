import { render, screen } from '@testing-library/react';
import { Field } from './field';
import { TextInput } from './text-input';

describe('Field', () => {
  it('renders a visible label bound to the control, plus the hint', () => {
    render(
      <Field id="t" label="Title" hint="Shown to guests" hintId="t-hint">
        <TextInput id="t" aria-describedby="t-hint" />
      </Field>,
    );
    const label = screen.getByText('Title');
    expect(label.tagName).toBe('LABEL');
    expect(label).toHaveClass('font-medium', 'text-sm', 'text-ink');
    expect(screen.getByLabelText('Title')).toBeInTheDocument();
    const hint = screen.getByText('Shown to guests');
    expect(hint).toHaveAttribute('id', 't-hint');
    expect(hint).toHaveClass('text-[13px]', 'text-muted');
    // The hint sits below the control.
    expect(
      screen.getByLabelText('Title').compareDocumentPosition(hint) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('omits the hint when none is given', () => {
    const { container } = render(
      <Field id="t" label="Title">
        <TextInput id="t" />
      </Field>,
    );
    expect(container.querySelector('p')).toBeNull();
  });
});

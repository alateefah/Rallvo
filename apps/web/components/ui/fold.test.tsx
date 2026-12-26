import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { Fold } from './fold';

describe('Fold', () => {
  it('is a real button with aria-expanded and aria-controls, closed by default', async () => {
    render(
      <Fold title="Group" summary="2 adults · 2 children">
        <p>Inside</p>
      </Fold>,
    );
    const button = screen.getByRole('button', { name: /^Group/ });
    expect(button.tagName).toBe('BUTTON');
    expect(button).toHaveTextContent('2 adults · 2 children');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Inside')).toBeNull();
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const panel = screen.getByText('Inside').parentElement as HTMLElement;
    expect(button.getAttribute('aria-controls')).toBe(panel.id);
    await userEvent.click(button);
    expect(screen.queryByText('Inside')).toBeNull();
  });

  it('defaultOpen starts open and stays open when the default changes', () => {
    const { rerender } = render(
      <Fold title="Group" defaultOpen>
        <p>Inside</p>
      </Fold>,
    );
    expect(screen.getByText('Inside')).toBeInTheDocument();
    rerender(
      <Fold title="Group" defaultOpen={false}>
        <p>Inside</p>
      </Fold>,
    );
    expect(screen.getByText('Inside')).toBeInTheDocument();
  });

  it('keeps what was typed in an open fold while it stays open', async () => {
    const { rerender } = render(
      <Fold title="Add" defaultOpen>
        <input aria-label="Name" />
      </Fold>,
    );
    await userEvent.type(screen.getByLabelText('Name'), 'Mia');
    rerender(
      <Fold title="Add" defaultOpen summary="changed">
        <input aria-label="Name" />
      </Fold>,
    );
    expect(screen.getByLabelText('Name')).toHaveValue('Mia');
  });

  it('puts the heading id and level where asked, and the button is at least 48 px', () => {
    render(
      <Fold title="Notifications" headingLevel="h3" headingId="n-title">
        <p>x</p>
      </Fold>,
    );
    const heading = screen.getByRole('heading', { level: 3 });
    expect(heading).toHaveAttribute('id', 'n-title');
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('button')).toHaveClass('min-h-12');
  });

  it('copy passes BANNED_COPY', () => {
    const { container } = render(
      <Fold title="Outing details" summary="Times, payment" defaultOpen>
        <p>Details</p>
      </Fold>,
    );
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });
});

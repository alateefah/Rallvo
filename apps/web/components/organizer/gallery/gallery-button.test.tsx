import { render, screen } from '@testing-library/react';
import { GalleryButton, GalleryButtonLink } from './gallery-button';

describe('GalleryButton', () => {
  it('primary is the default', () => {
    render(<GalleryButton>Save</GalleryButton>);
    const b = screen.getByRole('button', { name: 'Save' });
    expect(b).toHaveClass('bg-ink', 'text-cream');
    expect(b).toHaveAttribute('type', 'button');
  });

  it('quiet has an ink border', () => {
    render(<GalleryButton variant="quiet">Back</GalleryButton>);
    expect(screen.getByRole('button', { name: 'Back' })).toHaveClass(
      'border-ink',
      'bg-transparent',
    );
  });

  it('disabled is a real disabled button with the mist state', () => {
    render(<GalleryButton disabled>Save</GalleryButton>);
    const b = screen.getByRole('button', { name: 'Save' });
    expect(b).toBeDisabled();
    expect(b).toHaveClass('disabled:bg-mist', 'disabled:cursor-not-allowed');
  });
});

describe('GalleryButtonLink', () => {
  it('renders a link with button classes', () => {
    render(
      <GalleryButtonLink href="/x" variant="quiet">
        Go
      </GalleryButtonLink>,
    );
    const a = screen.getByRole('link', { name: 'Go' });
    expect(a).toHaveAttribute('href', '/x');
    expect(a).toHaveClass('border-ink');
  });
});

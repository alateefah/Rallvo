import { render, screen } from '@testing-library/react';
import SignInLayout from './layout';

describe('sign-in layout', () => {
  it('ends with the homepage footer, without the photo credit', () => {
    render(
      <SignInLayout>
        <p>inner</p>
      </SignInLayout>,
    );
    expect(screen.getByText('inner')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
    expect(screen.queryByText(/Pool photograph/)).toBeNull();
  });
});

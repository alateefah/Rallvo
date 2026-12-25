import { render, screen } from '@testing-library/react';
import OutingsLayout from './layout';

jest.mock('@/components/organizer/organizer-nav', () => ({
  OrganizerNav: () => <nav aria-label="organizer" />,
}));

describe('outings layout', () => {
  it('renders no footer', () => {
    render(
      <OutingsLayout>
        <p>inner</p>
      </OutingsLayout>,
    );
    expect(screen.getByText('inner')).toBeInTheDocument();
    expect(screen.queryByRole('contentinfo')).toBeNull();
  });
});

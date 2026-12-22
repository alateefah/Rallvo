import { fireEvent, render, screen } from '@testing-library/react';
import { DemoDashboard } from './demo-dashboard';

describe('DemoDashboard', () => {
  it('shows fictional people and distinguishes whereabouts states', () => {
    render(<DemoDashboard />);

    expect(screen.getByText('Palm Cove family outing')).toBeInTheDocument();
    expect(screen.getAllByText('Ellie').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Confirmed with adult').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Last reported sighting').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Whereabouts unknown').length).toBeGreaterThan(0);
  });

  it('can report a sighting and confirm accompaniment', () => {
    render(<DemoDashboard />);

    fireEvent.click(screen.getByRole('button', { name: /Theo/i }));
    fireEvent.change(screen.getByLabelText('Location or context'), {
      target: { value: 'Resort café' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Report last sighting' }));
    expect(screen.getByRole('status')).toHaveTextContent('Last known location for Theo reported.');

    fireEvent.click(screen.getByRole('button', { name: 'Confirm accompaniment' }));
    expect(screen.getByRole('status')).toHaveTextContent('Aunt Maya confirmed accompanying Theo');
  });

  it('adds a request activity update', () => {
    render(<DemoDashboard />);
    fireEvent.click(screen.getByRole('button', { name: 'Request update' }));

    expect(screen.getByRole('status')).toHaveTextContent('Update request sent');
    expect(screen.getByText(/requested an whereabouts update/i)).toBeInTheDocument();
  });
});

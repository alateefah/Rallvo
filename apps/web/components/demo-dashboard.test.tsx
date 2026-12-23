import { act, fireEvent, render, screen } from '@testing-library/react';
import { DemoDashboard } from './demo-dashboard';

const START = new Date('2026-12-21T15:00:00Z').getTime();

describe('DemoDashboard', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: START });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows fictional people and distinguishes confirmed, out-of-date and unknown', () => {
    render(<DemoDashboard />);

    expect(screen.getByText('Palm Cove family outing')).toBeInTheDocument();
    expect(screen.getAllByText('Ellie').length).toBeGreaterThan(0);
    expect(screen.getByTestId('status-ellie')).toHaveTextContent('Confirmed with Aunt Maya');
    expect(screen.getByTestId('status-theo')).toHaveTextContent('Out of date · 40 min');
    expect(screen.getByTestId('status-mia')).toHaveTextContent('Whereabouts unknown');
  });

  it('shows who reported each status and how long ago', () => {
    render(<DemoDashboard />);

    expect(screen.getByTestId('report-ellie')).toHaveTextContent(
      /Confirmed by Aunt Maya · 2 min ago \(\d{1,2}:\d{2}\s?[AP]M\)/,
    );
    expect(screen.getByTestId('report-theo')).toHaveTextContent(
      /Seen by Uncle Daniel at \d{1,2}:\d{2}\s?[AP]M\. Ask for an update\./,
    );
    expect(screen.getByText('Last seen: Water slide entrance')).toBeInTheDocument();
    expect(screen.getByTestId('report-mia')).toHaveTextContent('No report yet in this outing');
  });

  it('never presents an old confirmation as current', () => {
    render(<DemoDashboard />);
    expect(screen.getByTestId('status-ellie')).toHaveTextContent('Confirmed with Aunt Maya');

    // Ellie's confirmation was 2 minutes old; 13 more minutes reach the 15-minute threshold.
    act(() => {
      jest.advanceTimersByTime(13 * 60_000);
    });

    expect(screen.getByTestId('status-ellie')).toHaveTextContent('Out of date · 15 min');
    expect(screen.getByTestId('status-ellie')).not.toHaveTextContent('Confirmed');
    expect(screen.getByText('Last known: Pool deck')).toBeInTheDocument();
  });

  it('a new sighting replaces an out-of-date one', () => {
    render(<DemoDashboard />);

    fireEvent.click(screen.getByRole('button', { name: /Theo/i }));
    fireEvent.change(screen.getByLabelText('Location or context'), {
      target: { value: 'Resort café' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Report last sighting' }));

    expect(screen.getByRole('status')).toHaveTextContent('Last known location for Theo reported.');
    expect(screen.getByTestId('status-theo')).toHaveTextContent('Last reported sighting');
    expect(screen.getByTestId('report-theo')).toHaveTextContent('Seen by Uncle Daniel · just now');

    fireEvent.click(screen.getByRole('button', { name: 'Confirm accompaniment' }));
    expect(screen.getByRole('status')).toHaveTextContent('Aunt Maya confirmed accompanying Theo');
    expect(screen.getByTestId('status-theo')).toHaveTextContent('Confirmed with Aunt Maya');
  });

  it('an old confirmation without a location never shows a companion as a place', () => {
    render(<DemoDashboard />);

    fireEvent.click(screen.getByRole('button', { name: /Theo/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm accompaniment' }));
    act(() => {
      jest.advanceTimersByTime(15 * 60_000);
    });

    expect(screen.getByTestId('status-theo')).toHaveTextContent('Out of date · 15 min');
    const theoCard = screen.getByRole('button', { name: /Theo/i });
    expect(theoCard).toHaveTextContent('Location not shared');
    expect(theoCard).not.toHaveTextContent(/Last known: With/);
  });

  it('a simulated response reports its own location instead of re-stamping an old one', () => {
    render(<DemoDashboard />);

    fireEvent.click(screen.getByRole('button', { name: /Theo/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Simulate adult response' }));

    const theoCard = screen.getByRole('button', { name: /Theo/i });
    expect(theoCard).toHaveTextContent('Resort lobby');
    expect(theoCard).not.toHaveTextContent('Water slide entrance');
    expect(screen.getByText(/sighting of Theo near Resort lobby/)).toBeInTheDocument();
  });

  it('adds a request activity update', () => {
    render(<DemoDashboard />);
    fireEvent.click(screen.getByRole('button', { name: 'Request update' }));

    expect(screen.getByRole('status')).toHaveTextContent('Update request sent');
    expect(screen.getByText(/requested a whereabouts update/i)).toBeInTheDocument();
  });
});

import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { render, screen } from '@testing-library/react';
import { makeOuting } from '@/testing/outing';
import { ReportSection } from './report-section';

describe('ReportSection', () => {
  it('available: link to the report and the window line', () => {
    render(
      <ReportSection
        outing={makeOuting({
          reportState: 'available',
          reportAvailableUntil: '2027-01-11T21:00:00.000Z',
        })}
      />,
    );
    expect(screen.getByRole('link', { name: 'View report' })).toHaveAttribute(
      'href',
      '/outings/out-1/report',
    );
    expect(
      screen.getByText('Available until Mon 11 Jan, 4:00 PM (your report is deleted then)'),
    ).toBeInTheDocument();
  });

  it('deleted: shows the deletion date, and no date when none is recorded', () => {
    const { rerender } = render(
      <ReportSection
        outing={makeOuting({
          reportState: 'deleted',
          reportDeletedAt: '2027-01-10T18:00:00.000Z',
          reportAvailableUntil: '2027-01-11T21:00:00.000Z',
        })}
      />,
    );
    expect(screen.getByText('Report deleted on Sun 10 Jan')).toBeInTheDocument();
    rerender(
      <ReportSection
        outing={makeOuting({
          reportState: 'deleted',
          reportDeletedAt: null,
          reportAvailableUntil: '2027-01-11T21:00:00.000Z',
        })}
      />,
    );
    expect(screen.getByText('Report deleted')).toBeInTheDocument();
    expect(screen.queryByText(/Mon 11 Jan/)).toBeNull();
  });

  it('uses no banned copy', () => {
    const { container, rerender } = render(
      <ReportSection
        outing={makeOuting({
          reportState: 'available',
          reportAvailableUntil: '2027-01-11T21:00:00.000Z',
        })}
      />,
    );
    expect(container.textContent).not.toMatch(BANNED_COPY);
    rerender(
      <ReportSection
        outing={makeOuting({ reportState: 'deleted', reportDeletedAt: '2027-01-10T18:00:00.000Z' })}
      />,
    );
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });

  it.each(['none', 'pending'] as const)('%s: renders nothing', (reportState) => {
    const { container } = render(<ReportSection outing={makeOuting({ reportState })} />);
    expect(container).toBeEmptyDOMElement();
  });
});

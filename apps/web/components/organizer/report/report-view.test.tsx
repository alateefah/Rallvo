import { render, screen, within } from '@testing-library/react';
import { makeReport } from '@/testing/report';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { ReportView } from './report-view';

describe('ReportView', () => {
  it('shows the footer text first, then the header', () => {
    const { container } = render(<ReportView report={makeReport()} />);
    expect(container.firstElementChild?.firstElementChild).toHaveTextContent(
      "Everything here was reported by participants in Rallvo. It is not independently verified. Rallvo can't revoke copies you download.",
    );
    expect(screen.getByText('Palm Cove weekend')).toBeInTheDocument();
    expect(
      screen.getByText(/Ended early by the organizer, Sun 10 Jan 2027, 3:00 PM/),
    ).toBeInTheDocument();
    expect(screen.getByText(/records still in Rallvo/)).toBeInTheDocument();
  });

  it('says Ended with the time when the outing ran to its end', () => {
    const report = makeReport();
    render(
      <ReportView
        report={makeReport({
          header: { ...report.header, endedEarly: false, endedAt: report.header.endsAt },
        })}
      />,
    );
    expect(screen.getByText(/^Ended Sun 10 Jan 2027, 6:00 PM/)).toBeInTheDocument();
  });

  it('lists participants with roles and marks adults who left', () => {
    render(<ReportView report={makeReport()} />);
    const section = screen.getByRole('region', { name: 'Participants' });
    expect(within(section).getByText('Amara')).toBeInTheDocument();
    expect(within(section).getByText('Organizer')).toBeInTheDocument();
    expect(within(section).getByText('Sam (left)')).toBeInTheDocument();
  });

  it('marks an adult who left exactly once', () => {
    render(<ReportView report={makeReport()} />);
    const section = screen.getByRole('region', { name: 'Participants' });
    expect(section.textContent?.match(/\(left\)/g)).toHaveLength(1);
  });

  it('lists children with age range and guardian', () => {
    render(<ReportView report={makeReport()} />);
    const section = screen.getByRole('region', { name: 'Children' });
    expect(within(section).getByText('6–8 · Guardian: Amara')).toBeInTheDocument();
    expect(within(section).getByText('No age range or guardian recorded')).toBeInTheDocument();
  });

  it('shows the totals', () => {
    render(<ReportView report={makeReport()} />);
    const section = screen.getByRole('region', { name: 'Totals' });
    expect(within(section).getByText('Reports: 4')).toBeInTheDocument();
    expect(within(section).getByText('Replies: 2')).toBeInTheDocument();
    expect(
      within(section).getByText('Questions: 1 sorted, 1 unresolved, 0 cancelled'),
    ).toBeInTheDocument();
    expect(
      within(section).getByText('Alerts: 1 reunited, 0 raised by mistake, 1 unresolved'),
    ).toBeInTheDocument();
    expect(within(section).getByText('Alert responses: 3')).toBeInTheDocument();
    expect(within(section).getByText('Updates: 2')).toBeInTheDocument();
    expect(within(section).getByText('Update replies: 5')).toBeInTheDocument();
  });

  it('shows the timeline oldest first with late, detail and outcome', () => {
    render(<ReportView report={makeReport()} />);
    const items = within(screen.getByRole('region', { name: 'Timeline' })).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Sent late');
    expect(items[0]).toHaveTextContent('Sam (left) · Mia');
    expect(items[0]).toHaveTextContent('Pool');
    expect(items[1]).toHaveTextContent('Outcome: Recorded as unresolved when the outing closed');
  });

  it('shows empty states', () => {
    render(<ReportView report={makeReport({ children: [], timeline: [] })} />);
    expect(screen.getByText('None recorded')).toBeInTheDocument();
    expect(screen.getByText('Nothing was recorded')).toBeInTheDocument();
  });

  it('uses no banned copy of its own', () => {
    const { container } = render(<ReportView report={makeReport()} />);
    expect(container.textContent).not.toMatch(BANNED_COPY);
  });
});

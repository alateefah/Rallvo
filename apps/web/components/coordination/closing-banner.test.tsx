import { render, screen } from '@testing-library/react';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { ClosingBanner } from './closing-banner';

// 21:00 UTC is 4:00 PM in Toronto (UTC-5 in January).
const ENDS = '2027-01-10T21:00:00.000Z';
const at = (minutesBefore: number) => new Date(ENDS).getTime() - minutesBefore * 60_000;

describe('ClosingBanner', () => {
  it('shows the spec copy with the end time in the outing time zone', () => {
    render(<ClosingBanner endsAt={ENDS} timeZone="America/Toronto" now={at(20)} />);
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent(
      'This outing closes at 4:00 PM. After that, Rallvo closes the group. If a child is missing, tell a lifeguard, venue or security staff, or call 911 now.',
    );
    expect(note.textContent).not.toMatch(BANNED_COPY);
    expect(note.textContent).not.toMatch(/expire/i);
  });

  it('uses the outing time zone, not the viewer', () => {
    render(<ClosingBanner endsAt={ENDS} timeZone="America/Chicago" now={at(5)} />);
    expect(screen.getByRole('note')).toHaveTextContent('closes at 3:00 PM');
  });

  it('shows at exactly 30 minutes and hides before that', () => {
    const { rerender } = render(
      <ClosingBanner endsAt={ENDS} timeZone="America/Toronto" now={at(30)} />,
    );
    expect(screen.getByRole('note')).toBeInTheDocument();
    rerender(<ClosingBanner endsAt={ENDS} timeZone="America/Toronto" now={at(31)} />);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('hides at and after the end', () => {
    const { rerender } = render(
      <ClosingBanner endsAt={ENDS} timeZone="America/Toronto" now={at(0)} />,
    );
    expect(screen.queryByRole('note')).toBeNull();
    rerender(<ClosingBanner endsAt={ENDS} timeZone="America/Toronto" now={at(-5)} />);
    expect(screen.queryByRole('note')).toBeNull();
  });
});

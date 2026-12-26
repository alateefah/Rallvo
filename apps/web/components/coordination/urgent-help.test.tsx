import { render, screen } from '@testing-library/react';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { URGENT_HELP } from '@/lib/coordination';
import { UrgentHelp } from './urgent-help';

describe('UrgentHelp', () => {
  it('shows the guidance word for word, with the first sentence in bold', () => {
    render(<UrgentHelp />);
    const help = screen.getByTestId('urgent-help');
    expect(help.textContent).toBe(URGENT_HELP);
    expect(help.querySelector('strong')?.textContent).toBe(
      'If a child is missing or in danger, tell a lifeguard, venue or security staff, or call 911 now.',
    );
    expect(help.textContent).not.toMatch(BANNED_COPY);
  });
});

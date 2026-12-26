import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { RightNowTabs, type RightNowTab } from './right-now-tabs';

function Harness({ start = 'now' as RightNowTab }) {
  const [tab, setTab] = useState<RightNowTab>(start);
  return (
    <RightNowTabs tab={tab} onTab={setTab} now={<p>Now body</p>} activity={<p>Activity body</p>} />
  );
}

describe('RightNowTabs', () => {
  it('is a tablist with Now selected, 44 px tabs and aria-controls to real panels', () => {
    render(<Harness />);
    expect(screen.getByRole('tablist')).toBeInTheDocument();
    const now = screen.getByRole('tab', { name: 'Now' });
    const activity = screen.getByRole('tab', { name: 'Activity' });
    expect(now).toHaveAttribute('aria-selected', 'true');
    expect(activity).toHaveAttribute('aria-selected', 'false');
    expect(now).toHaveClass('min-h-11', 'bg-ink');
    expect(activity).not.toHaveClass('bg-ink');
    expect(document.getElementById(now.getAttribute('aria-controls') as string)).not.toBeNull();
    expect(
      document.getElementById(activity.getAttribute('aria-controls') as string),
    ).not.toBeNull();
    expect(screen.getByText('Now body')).toBeVisible();
    expect(screen.queryByText('Activity body')).toBeNull();
  });

  it('click switches the panel; the Now panel stays mounted but hidden', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('tab', { name: 'Activity' }));
    expect(screen.getByText('Activity body')).toBeVisible();
    expect(screen.getByText('Now body')).not.toBeVisible();
    expect(screen.getByRole('tabpanel', { name: 'Activity' })).toBeInTheDocument();
  });

  it('a hidden panel carries no display class that would override the hidden attribute', async () => {
    const display = /(^|\s)(flex|grid|block|inline-flex|inline-block)(\s|$)/;
    const panel = (name: string) =>
      document.getElementById(
        screen.getByRole('tab', { name }).getAttribute('aria-controls') as string,
      ) as HTMLElement;
    render(<Harness />);
    expect(panel('Activity')).toHaveAttribute('hidden');
    expect(panel('Activity').className).not.toMatch(display);
    await userEvent.click(screen.getByRole('tab', { name: 'Activity' }));
    expect(panel('Now')).toHaveAttribute('hidden');
    expect(panel('Now').className).not.toMatch(display);
    expect(panel('Activity')).not.toHaveAttribute('hidden');
  });

  it('Left, Right, Home and End move the selection and focus', async () => {
    render(<Harness />);
    const now = screen.getByRole('tab', { name: 'Now' });
    now.focus();
    await userEvent.keyboard('{ArrowRight}');
    const activity = screen.getByRole('tab', { name: 'Activity' });
    expect(activity).toHaveAttribute('aria-selected', 'true');
    expect(activity).toHaveFocus();
    expect(activity).toHaveAttribute('tabindex', '0');
    expect(now).toHaveAttribute('tabindex', '-1');
    await userEvent.keyboard('{ArrowRight}');
    expect(now).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowLeft}');
    expect(activity).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{Home}');
    expect(now).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{End}');
    expect(activity).toHaveAttribute('aria-selected', 'true');
    expect(activity).toHaveFocus();
  });
});

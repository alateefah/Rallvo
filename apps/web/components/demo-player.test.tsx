import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { DEMO_SCENARIOS } from '@/lib/demo/scenarios';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { DemoPlayer, STEP_MS } from './demo-player';

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));
const tab = (name: string) => screen.getByRole('tab', { name });

describe('DemoPlayer', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('opens on "Can someone watch Mia?" at its starting state', () => {
    render(<DemoPlayer />);

    expect(tab('Can someone watch Mia?')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('moment')).toHaveTextContent('Theo needs the bathroom');
    expect(screen.getByTestId('status-mia')).toHaveTextContent('With you');
    expect(screen.getByTestId('progress')).toHaveTextContent('Step 0 of 6');
    expect(screen.getByRole('button', { name: 'Back' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('shows who asked and what they typed', () => {
    render(<DemoPlayer />);
    next();

    const moment = screen.getByTestId('moment');
    expect(moment).toHaveTextContent('You asked the group');
    expect(moment).toHaveTextContent('Can someone watch Mia?');
    expect(screen.getByRole('status')).toHaveTextContent('Ask the whole group at once.');
    expect(within(screen.getByTestId('request')).getAllByText('No reply yet')).toHaveLength(3);
  });

  it('shows the quick reply that was tapped and the note that was typed', () => {
    render(<DemoPlayer />);
    next();
    next();

    const moment = screen.getByTestId('moment');
    expect(moment).toHaveTextContent('Uncle Daniel replied');
    const chosen = within(moment)
      .getAllByRole('listitem', { hidden: true })
      .filter((li) => li.getAttribute('aria-current') === 'true');
    expect(chosen.map((li) => li.textContent)).toEqual(['Not with me']);
    expect(moment).toHaveTextContent('“At the wave pool with Ellie”');
  });

  it('moves Mia to Aunt Maya step by step, and Back undoes a step', () => {
    render(<DemoPlayer />);
    for (let i = 0; i < 4; i += 1) next();
    expect(screen.getByTestId('status-mia')).toHaveTextContent('With you and Aunt Maya');

    next();
    expect(screen.getByTestId('status-mia')).toHaveTextContent('With Aunt Maya');

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('status-mia')).toHaveTextContent('With you and Aunt Maya');
  });

  it('ends with the end line and the request closed', () => {
    render(<DemoPlayer />);
    for (let i = 0; i < 6; i += 1) next();

    expect(screen.getByRole('status')).toHaveTextContent(
      'One question, one answer, and the whole group can see who has Mia.',
    );
    expect(screen.getByTestId('request')).toHaveTextContent('Closed');
    expect(screen.getByRole('button', { name: 'Next' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument();
  });

  it('Play shows the first step at once, plays to the end, then stops', () => {
    jest.useFakeTimers();
    render(<DemoPlayer />);

    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(screen.getByTestId('progress')).toHaveTextContent('Step 1 of 6');
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(STEP_MS);
    });
    expect(screen.getByTestId('progress')).toHaveTextContent('Step 2 of 6');

    for (let i = 0; i < 10; i += 1) {
      act(() => {
        jest.advanceTimersByTime(STEP_MS);
      });
    }
    expect(screen.getByTestId('progress')).toHaveTextContent('Step 6 of 6');
    expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument();
  });

  it('Pause stops playing', () => {
    jest.useFakeTimers();
    render(<DemoPlayer />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));

    act(() => {
      jest.advanceTimersByTime(STEP_MS * 3);
    });
    expect(screen.getByTestId('progress')).toHaveTextContent('Step 1 of 6');
  });

  it('switching scenario starts the new story from the beginning', () => {
    render(<DemoPlayer />);
    next();
    next();

    fireEvent.click(tab('Where is Ellie?'));
    expect(tab('Where is Ellie?')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('progress')).toHaveTextContent('Step 0 of 5');
    expect(screen.getByTestId('status-ellie')).toHaveTextContent('Out of date · 25 min');
    expect(screen.queryByTestId('request')).not.toBeInTheDocument();
  });

  it('the cab story shows people instead of children', () => {
    render(<DemoPlayer />);
    fireEvent.click(tab('Anyone sharing a cab?'));
    next();

    expect(screen.getByRole('heading', { name: 'People' })).toBeInTheDocument();
    expect(screen.getByText(/Group update from You/)).toBeInTheDocument();
    expect(screen.getByTestId('person-Sam')).toHaveTextContent('No reply yet');
    expect(screen.queryByTestId('status-mia')).not.toBeInTheDocument();
  });

  it('keeps every update in the activity timeline with its time', () => {
    render(<DemoPlayer />);
    next();
    next();

    const items = within(screen.getByTestId('timeline')).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent("Uncle Daniel isn't with Mia");
    expect(items[0]).toHaveTextContent('2:10 pm');
  });

  it('reads out who did what before the caption', () => {
    render(<DemoPlayer />);
    next();
    next();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Uncle Daniel replied: Not with me. Typed: “At the wave pool with Ellie”. Everyone answers',
    );
  });

  it('shows the structured place apart from what was typed', () => {
    render(<DemoPlayer />);
    for (let i = 0; i < 3; i += 1) next();
    const moment = screen.getByTestId('moment');
    expect(moment).toHaveTextContent('By the steps');
    expect(moment).toHaveTextContent("“I'm on the bench right next to her”");
    expect(screen.getByTestId('report-mia')).not.toHaveTextContent('bench');
  });

  it('arrow keys, Home and End move between tabs, and only the selected tab is in the Tab order', () => {
    render(<DemoPlayer />);
    const first = tab('Can someone watch Mia?');
    first.focus();
    expect(first).toHaveAttribute('tabindex', '0');
    expect(tab('Where is Ellie?')).toHaveAttribute('tabindex', '-1');

    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(tab('Where is Ellie?')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Where is Ellie?')).toHaveFocus();

    fireEvent.keyDown(tab('Where is Ellie?'), { key: 'End' });
    expect(tab('Anyone sharing a cab?')).toHaveFocus();
    fireEvent.keyDown(tab('Anyone sharing a cab?'), { key: 'ArrowRight' });
    expect(tab('Can someone watch Mia?')).toHaveFocus();
    fireEvent.keyDown(tab('Can someone watch Mia?'), { key: 'ArrowLeft' });
    expect(tab('Anyone sharing a cab?')).toHaveFocus();
    fireEvent.keyDown(tab('Anyone sharing a cab?'), { key: 'Home' });
    expect(tab('Can someone watch Mia?')).toHaveAttribute('aria-selected', 'true');
  });

  it('Next keeps focus on the last step instead of dropping it', () => {
    render(<DemoPlayer />);
    const nextButton = screen.getByRole('button', { name: 'Next' });
    nextButton.focus();
    for (let i = 0; i < 8; i += 1) fireEvent.click(nextButton);
    expect(nextButton).toHaveFocus();
    expect(screen.getByTestId('progress')).toHaveTextContent('Step 6 of 6');
  });

  it('every page of every scenario follows the copy rules, apart from the disclaimer', () => {
    const { container } = render(<DemoPlayer />);
    for (const s of DEMO_SCENARIOS) {
      fireEvent.click(tab(s.tab));
      for (let n = 0; n <= s.steps.length; n += 1) {
        const page = container.cloneNode(true) as HTMLElement;
        page.querySelector('[data-testid="disclaimer"]')?.remove();
        expect(page.textContent).not.toMatch(BANNED_COPY);
        if (n < s.steps.length) next();
      }
    }
  });
});

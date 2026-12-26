import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { DEMO_OUTINGS } from '@/lib/demo/scenarios';
import { BANNED_COPY } from '@/lib/demo/copy-rules';
import { GALLERY_BUTTON_PRIMARY, GALLERY_BUTTON_QUIET } from './landing/home-styles';
import { DemoPlayer, STEP_MS } from './demo-player';

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));
const tab = (name: string) => screen.getByRole('tab', { name: new RegExp(name) });
const SPLASH = 'Splash Bay Resort';
const FESTIVAL = 'Riverside Festival';
const splash = DEMO_OUTINGS.find((o) => o.id === 'splash-bay')!;
const TOTAL = splash.steps.length;
/** Steps in moment 1, before the evening scene. */
const MOMENT_1 = splash.steps.findIndex((s) => s.kind === 'scene');

describe('DemoPlayer', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('opens on the Splash Bay outing, moment 1 "Can someone watch Mia?"', () => {
    render(<DemoPlayer />);

    expect(tab(SPLASH)).toHaveAttribute('aria-selected', 'true');
    expect(tab(SPLASH)).toHaveTextContent('Family weekend');
    expect(screen.getByRole('heading', { name: SPLASH })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Saturday at Splash Bay, a family weekend. One Group Pass covers the whole outing.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId('moment-heading')).toHaveTextContent(
      'Moment 1 of 2Can someone watch Mia?Water park',
    );
    expect(screen.getByTestId('moment')).toHaveTextContent('Theo needs the bathroom');
    expect(screen.getByTestId('status-mia')).toHaveTextContent('With you');
    expect(screen.getByTestId('progress')).toHaveTextContent(`Step 0 of ${TOTAL}`);
    expect(screen.getByRole('button', { name: 'Back' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('shows the plain fiction line and no eyebrow or pill', () => {
    const { container } = render(<DemoPlayer />);
    expect(
      screen.getByText('A fictional demonstration. Simulated, with no real data.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Fictional demonstration')).not.toBeInTheDocument();
    expect(screen.queryByText('Simulated • No real data')).not.toBeInTheDocument();
    expect(container.querySelector('.eyebrow')).toBeNull();
  });

  it('builds the outing sub-line from group and kind', () => {
    render(<DemoPlayer />);
    fireEvent.click(tab(FESTIVAL));
    const riverside = DEMO_OUTINGS.find((o) => o.id === 'riverside-festival')!;
    expect(
      screen.getByText(
        `${riverside.group}, a friends' night out. One Group Pass covers the whole outing.`,
      ),
    ).toBeInTheDocument();
  });

  it('has no uppercase or middle-dot in the moment heading', () => {
    render(<DemoPlayer />);
    const heading = screen.getByTestId('moment-heading');
    expect(heading.textContent).not.toContain('·');
    expect(heading.querySelector('.uppercase')).toBeNull();
  });

  it('shows the intro on step 0 and on a scene step', () => {
    render(<DemoPlayer />);
    expect(screen.getByTestId('moment')).toHaveTextContent(splash.firstMoment.intro);
    for (let i = 0; i <= MOMENT_1; i += 1) next();
    const scene = splash.steps[MOMENT_1] as Extract<
      (typeof splash.steps)[number],
      { kind: 'scene' }
    >;
    expect(screen.getByTestId('moment')).toHaveTextContent(scene.moment.intro);
  });

  it('resets to Play and step 0 when switching outing while playing', () => {
    jest.useFakeTimers();
    render(<DemoPlayer />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    fireEvent.click(tab(FESTIVAL));
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    expect(screen.getByTestId('progress')).toHaveTextContent('Step 0 of');
  });

  it('uses the Gallery buttons, an ink chosen reply and mono clock and counter', () => {
    render(<DemoPlayer />);
    const classesOf = (css: string) => css.split(' ').filter((c) => !c.includes(':'));
    for (const c of classesOf(GALLERY_BUTTON_PRIMARY)) {
      expect(screen.getByRole('button', { name: 'Play' })).toHaveClass(c);
    }
    for (const name of ['Back', 'Next']) {
      for (const c of classesOf(GALLERY_BUTTON_QUIET)) {
        expect(screen.getByRole('button', { name })).toHaveClass(c);
      }
    }
    for (const name of ['Back', 'Next']) {
      expect(screen.getByRole('button', { name })).toHaveClass(
        'aria-disabled:hover:bg-transparent',
      );
    }
    expect(screen.getByTestId('progress')).toHaveClass('font-home-mono');
    expect(screen.getByTestId('story-clock')).toHaveClass('font-home-mono');
    next();
    next();
    const chosen = within(screen.getByTestId('moment'))
      .getAllByRole('listitem', { hidden: true })
      .find((li) => li.getAttribute('aria-current') === 'true')!;
    expect(chosen).toHaveClass('bg-ink');
  });

  it('uses no bold type anywhere in the player', () => {
    const { container } = render(<DemoPlayer />);
    for (let i = 0; i < TOTAL; i += 1) next();
    expect(container.querySelector('.font-bold')).toBeNull();
  });

  it('shows who asked and what they typed', () => {
    render(<DemoPlayer />);
    next();

    const moment = screen.getByTestId('moment');
    expect(moment).toHaveTextContent('You asked the group');
    expect(moment).toHaveTextContent('Can someone watch Mia?');
    expect(screen.getByRole('status')).toHaveTextContent('Ask the whole group at once.');
    expect(within(screen.getByTestId('question')).getAllByText('No reply yet')).toHaveLength(3);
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

  it('continues the same outing into moment 2, "Where is Ellie?", at the hotel', () => {
    render(<DemoPlayer />);
    for (let i = 0; i <= MOMENT_1; i += 1) next();

    expect(tab(SPLASH)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('moment-heading')).toHaveTextContent(
      'Moment 2 of 2Where is Ellie?Back at the hotel',
    );
    expect(screen.getByTestId('moment')).toHaveTextContent('back at the hotel');
    expect(screen.getByRole('status')).toHaveTextContent('Same outing, same Group Pass.');
    expect(screen.getByTestId('status-ellie')).toHaveTextContent(
      'Uncle Daniel was with them · 25 min ago',
    );
    expect(screen.queryByTestId('question')).not.toBeInTheDocument();
    expect(screen.getByTestId('timeline')).toHaveTextContent('Earlier: water park');
  });

  it('ends the outing with its end line', () => {
    render(<DemoPlayer />);
    for (let i = 0; i < TOTAL; i += 1) next();

    expect(screen.getByRole('status')).toHaveTextContent(splash.endLine);
    expect(screen.getByTestId('question')).toHaveTextContent('All sorted');
    expect(screen.getByRole('button', { name: 'Next' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument();
  });

  it('Play shows the first step at once, plays to the end, then stops', () => {
    jest.useFakeTimers();
    render(<DemoPlayer />);

    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(screen.getByTestId('progress')).toHaveTextContent(`Step 1 of ${TOTAL}`);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(STEP_MS);
    });
    expect(screen.getByTestId('progress')).toHaveTextContent(`Step 2 of ${TOTAL}`);

    for (let i = 0; i < TOTAL + 5; i += 1) {
      act(() => {
        jest.advanceTimersByTime(STEP_MS);
      });
    }
    expect(screen.getByTestId('progress')).toHaveTextContent(`Step ${TOTAL} of ${TOTAL}`);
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
    expect(screen.getByTestId('progress')).toHaveTextContent(`Step 1 of ${TOTAL}`);
  });

  it('switching outing starts the festival from the beginning, with people instead of children', () => {
    render(<DemoPlayer />);
    next();
    next();

    fireEvent.click(tab(FESTIVAL));
    expect(tab(FESTIVAL)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('progress')).toHaveTextContent(
      `Step 0 of ${DEMO_OUTINGS.find((o) => o.id === 'riverside-festival')!.steps.length}`,
    );
    expect(screen.getByTestId('moment-heading')).toHaveTextContent('Moment 1 of 2');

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
    expect(screen.getByTestId('report-mia').textContent).toBe(
      'Aunt Maya can see her, by the steps, just now.',
    );
  });

  it('arrow keys, Home and End move between tabs, and only the selected tab is in the Tab order', () => {
    render(<DemoPlayer />);
    const first = tab(SPLASH);
    first.focus();
    expect(first).toHaveAttribute('tabindex', '0');
    expect(tab(FESTIVAL)).toHaveAttribute('tabindex', '-1');

    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(tab(FESTIVAL)).toHaveAttribute('aria-selected', 'true');
    expect(tab(FESTIVAL)).toHaveFocus();

    fireEvent.keyDown(tab(FESTIVAL), { key: 'ArrowRight' });
    expect(tab(SPLASH)).toHaveFocus();
    fireEvent.keyDown(tab(SPLASH), { key: 'ArrowLeft' });
    expect(tab(FESTIVAL)).toHaveFocus();
    fireEvent.keyDown(tab(FESTIVAL), { key: 'Home' });
    expect(tab(SPLASH)).toHaveFocus();
    fireEvent.keyDown(tab(SPLASH), { key: 'End' });
    expect(tab(FESTIVAL)).toHaveAttribute('aria-selected', 'true');
  });

  it('Next keeps focus on the last step instead of dropping it', () => {
    render(<DemoPlayer />);
    const nextButton = screen.getByRole('button', { name: 'Next' });
    nextButton.focus();
    for (let i = 0; i < TOTAL + 2; i += 1) fireEvent.click(nextButton);
    expect(nextButton).toHaveFocus();
    expect(screen.getByTestId('progress')).toHaveTextContent(`Step ${TOTAL} of ${TOTAL}`);
  });

  it('every page of every outing follows the copy rules, apart from the disclaimer', () => {
    const { container } = render(<DemoPlayer />);
    for (const outing of DEMO_OUTINGS) {
      fireEvent.click(tab(outing.name));
      for (let n = 0; n <= outing.steps.length; n += 1) {
        const page = container.cloneNode(true) as HTMLElement;
        page.querySelector('[data-testid="disclaimer"]')?.remove();
        expect(page.textContent).not.toMatch(BANNED_COPY);
        // It reads as a structured chat, not a formal process (founder, 2026-12-23).
        expect(page.textContent).not.toMatch(/\brequest/i);
        if (n < outing.steps.length) next();
      }
    }
  });
});

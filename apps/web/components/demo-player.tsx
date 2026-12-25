'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { DEMO_OUTINGS } from '@/lib/demo/scenarios';
import { QUESTION_REPLY_LABELS, UPDATE_REPLY_LABELS, viewAt } from '@/lib/demo/engine';
import type { DemoStep } from '@/lib/demo/types';
import { PinIcon } from './icons';
import { Avatar } from './demo/avatar';
import { ActivityPanel } from './demo/activity-panel';
import { ChildrenCard } from './demo/children-card';
import { GALLERY_BUTTON_PRIMARY, GALLERY_BUTTON_QUIET, GALLERY_FOCUS } from './landing/home-styles';

/** Time each step stays on screen while playing. */
export const STEP_MS = 3500;

/** The quick replies an adult can tap, with the one they chose highlighted. */
function QuickReplies({ options, chosen }: { options: string[]; chosen: string }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-2" aria-label="Quick replies">
      {options.map((option) => {
        const isChosen = option === chosen;
        return (
          <li
            key={option}
            aria-current={isChosen ? 'true' : undefined}
            className={`rounded border px-2.5 py-1.5 text-xs ${
              isChosen ? 'border-ink bg-ink text-cream' : 'border-line text-ink-soft'
            }`}
          >
            {option}
          </li>
        );
      })}
    </ul>
  );
}

const subject = (by: string) => (by === 'You' ? 'You' : by);

/** One line saying who did what. Also read out by screen readers before the caption. */
export function describeStep(step: DemoStep): string {
  switch (step.kind) {
    case 'ask':
      return `${subject(step.by)} asked the group: “${step.text}”`;
    case 'post_update':
      return `${subject(step.by)} posted an update: “${step.text}”`;
    case 'reply':
      return `${subject(step.by)} replied: ${QUESTION_REPLY_LABELS[step.reply]}${
        step.place ? `, ${step.place}` : ''
      }${step.note ? `. Typed: “${step.note}”` : ''}`;
    case 'update_reply':
      return `${subject(step.by)} replied: ${UPDATE_REPLY_LABELS[step.reply]}${
        step.note ? `. Typed: “${step.note}”` : ''
      }`;
    case 'no_longer_with_me':
      return `${subject(step.by)} tapped “No longer with me”`;
    case 'mark_sorted':
      return `${subject(step.by)} tapped “Thanks, all sorted”`;
    case 'note':
      return '';
    case 'scene':
      return `Later the same day: ${step.moment.title}`;
  }
}

/** What just happened, as the viewer would see it on their phone. */
function Moment({ intro, step }: { intro: string; step: DemoStep | null }) {
  if (!step || step.kind === 'scene') {
    return <p className="text-base leading-7 text-ink-soft">{intro}</p>;
  }
  if (step.kind === 'note') return null;

  const typed = (text: string) => (
    <p className="mt-3 font-home-display text-xl font-light leading-snug text-ink">
      <span className="sr-only">Typed: </span>“{text}”
    </p>
  );
  let action: string;
  let body: ReactNode = null;
  switch (step.kind) {
    case 'ask':
      action = step.by === 'You' ? 'You asked the group' : `${step.by} asked the group`;
      body = typed(step.text);
      break;
    case 'post_update':
      action = step.by === 'You' ? 'You posted an update' : `${step.by} posted an update`;
      body = typed(step.text);
      break;
    case 'reply':
      action = `${step.by} replied`;
      body = (
        <>
          <QuickReplies
            options={Object.values(QUESTION_REPLY_LABELS)}
            chosen={QUESTION_REPLY_LABELS[step.reply]}
          />
          {step.place && (
            <p className="mt-3 text-sm text-ink">
              <span className="sr-only">Place: </span>
              <PinIcon className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />
              {step.place}
            </p>
          )}
          {step.note && typed(step.note)}
        </>
      );
      break;
    case 'update_reply':
      action = step.by === 'You' ? 'You replied' : `${step.by} replied`;
      body = (
        <>
          <QuickReplies
            options={Object.values(UPDATE_REPLY_LABELS)}
            chosen={UPDATE_REPLY_LABELS[step.reply]}
          />
          {step.note && typed(step.note)}
        </>
      );
      break;
    case 'no_longer_with_me':
      action = `${step.by === 'You' ? 'You' : step.by} tapped “No longer with me”`;
      break;
    case 'mark_sorted':
      action = `${step.by === 'You' ? 'You' : step.by} tapped “Thanks, all sorted”`;
      break;
  }
  return (
    <div className="flex items-start gap-3" aria-hidden="true">
      <Avatar name={step.by} />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">{action}</p>
        {body}
      </div>
    </div>
  );
}

export function DemoPlayer() {
  const [outingId, setOutingId] = useState(DEMO_OUTINGS[0]!.id);
  const [count, setCount] = useState(0);
  const [playing, setPlaying] = useState(false);

  const outing = DEMO_OUTINGS.find((s) => s.id === outingId) ?? DEMO_OUTINGS[0]!;
  const total = outing.steps.length;
  const view = useMemo(() => viewAt(outing, count), [outing, count]);
  const step = count > 0 ? outing.steps[count - 1]! : null;
  const finished = count >= total;

  useEffect(() => {
    if (!playing) return;
    if (count >= total) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => setCount((c) => Math.min(c + 1, total)), STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, count, total]);

  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function choose(id: string) {
    setOutingId(id);
    setCount(0);
    setPlaying(false);
  }

  /** Arrow keys, Home and End move between tabs (WAI-ARIA tabs pattern). */
  function onTabKey(event: KeyboardEvent<HTMLDivElement>) {
    const current = DEMO_OUTINGS.findIndex((s) => s.id === outing.id);
    const last = DEMO_OUTINGS.length - 1;
    const target =
      event.key === 'ArrowRight'
        ? (current + 1) % DEMO_OUTINGS.length
        : event.key === 'ArrowLeft'
          ? (current - 1 + DEMO_OUTINGS.length) % DEMO_OUTINGS.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (target === null) return;
    event.preventDefault();
    choose(DEMO_OUTINGS[target]!.id);
    tabRefs.current[target]?.focus();
  }

  const caption = step ? step.caption : 'Press Play, or step through it yourself.';

  return (
    <div className="py-10 md:py-14">
      <div>
        <h1 className="font-home-display text-[clamp(2rem,1.4rem+2.4vw,3rem)] font-light leading-tight text-ink">
          See how Rallvo works
        </h1>
        <p className="mt-3 text-sm text-muted">
          A fictional demonstration. Simulated, with no real data.
        </p>
      </div>

      <div
        data-testid="disclaimer"
        className="mt-6 max-w-[72ch] border-y border-rule py-4 text-sm leading-6 text-ink-soft"
      >
        This is a demonstration with fictional people. Rallvo is not a substitute for adult
        supervision, emergency response, or venue safety procedures.
      </div>

      <div
        role="tablist"
        aria-label="Demo outings"
        onKeyDown={onTabKey}
        className="mt-8 grid grid-cols-2 gap-2 min-[481px]:flex min-[481px]:flex-wrap"
      >
        {DEMO_OUTINGS.map((s, index) => {
          const selected = s.id === outing.id;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              id={`tab-${s.id}`}
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              aria-controls="demo-panel"
              onClick={() => choose(s.id)}
              className={`min-h-11 rounded border px-4 py-3 text-left transition-colors motion-reduce:transition-none motion-reduce:duration-0 ${GALLERY_FOCUS} ${
                selected ? 'border-ink bg-ink text-cream' : 'border-line bg-card text-ink'
              }`}
            >
              <span className="block font-home-display text-xl font-light">{s.name}</span>
              <span className={`block text-xs ${selected ? 'text-on-ink' : 'text-muted'}`}>
                {s.kind}
              </span>
            </button>
          );
        })}
      </div>

      <div
        id="demo-panel"
        role="tabpanel"
        aria-labelledby={`tab-${outing.id}`}
        className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start lg:gap-14"
      >
        <section>
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="font-home-display text-[1.75rem] font-light leading-tight text-ink">
              {outing.name}
            </h2>
            <span className="font-home-mono text-[0.9375rem] text-ink" data-testid="story-clock">
              {view.clock}
            </span>
          </div>
          <p className="mt-2 text-sm text-muted">
            {outing.group}, a {outing.kind.charAt(0).toLowerCase()}
            {outing.kind.slice(1)}. One Group Pass covers the whole outing.
          </p>

          <p className="mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
            <span className="text-muted">In this group</span>
            {outing.adults.map((adult) => (
              <span key={adult} className="font-medium text-ink">
                {adult}
              </span>
            ))}
          </p>

          <div
            className="mt-8 flex flex-wrap items-baseline gap-x-3 gap-y-1"
            data-testid="moment-heading"
          >
            {view.moment.total > 1 && (
              <span className="text-sm text-muted">
                Moment {view.moment.index} of {view.moment.total}
              </span>
            )}
            <h3 className="font-home-display text-[1.375rem] font-light leading-tight text-ink">
              {view.moment.title}
            </h3>
            <span className="text-sm text-muted">{view.moment.setting}</span>
          </div>

          <div className="mt-4 rounded-sm border border-rule p-6" data-testid="moment">
            <Moment intro={view.moment.intro} step={step} />
            <p
              role="status"
              aria-live="polite"
              className="mt-6 border-t border-ink pt-4 font-medium text-teal-deep"
            >
              {step && step.kind !== 'note' && step.kind !== 'scene' && (
                <span className="sr-only">{describeStep(step)}. </span>
              )}
              {finished ? outing.endLine : caption}
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (playing) {
                  setPlaying(false);
                  return;
                }
                // Show the next step straight away, then keep going.
                setCount((c) => (c >= total ? 1 : c + 1));
                setPlaying(true);
              }}
              className={GALLERY_BUTTON_PRIMARY}
            >
              {playing ? 'Pause' : finished ? 'Play again' : 'Play'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setCount((c) => Math.max(0, c - 1));
              }}
              // aria-disabled, not disabled: a disabled button drops keyboard focus.
              aria-disabled={count === 0}
              className={`${GALLERY_BUTTON_QUIET} aria-disabled:opacity-50 aria-disabled:hover:bg-transparent`}
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setCount((c) => Math.min(total, c + 1));
              }}
              aria-disabled={finished}
              className={`${GALLERY_BUTTON_QUIET} aria-disabled:opacity-50 aria-disabled:hover:bg-transparent`}
            >
              Next
            </button>
            <span
              className="w-full font-home-mono text-[0.8125rem] text-muted min-[481px]:ml-auto min-[481px]:w-auto"
              data-testid="progress"
            >
              Step {count} of {total}
            </span>
          </div>

          {view.update && (
            <div className="mt-8 rounded-sm border border-teal bg-teal-tint p-4">
              <p className="text-xs font-medium text-teal-deep">
                Group update from {view.update.postedBy}
              </p>
              <p className="mt-1 font-medium text-ink">{view.update.text}</p>
            </div>
          )}

          {view.question && (
            <div className="mt-8" data-testid="question">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-ink pb-3">
                <p className="font-home-display text-xl font-light text-ink">
                  {view.question.askedBy === 'You' ? 'Your' : `${view.question.askedBy}'s`} question
                  about {view.question.childName}
                </p>
                <span className="text-sm text-muted">
                  {view.question.sorted
                    ? 'All sorted'
                    : `${view.question.repliedCount} of ${view.question.rows.length} replied`}
                </span>
              </div>
              <ul>
                {view.question.rows.map((row) => (
                  <li
                    key={row.adult}
                    className="grid gap-x-4 gap-y-1 border-b border-rule py-3 text-sm min-[481px]:grid-cols-[130px_minmax(0,1fr)]"
                  >
                    <span className="font-medium text-ink">{row.adult}</span>
                    <span>
                      <span className={row.replied ? 'text-ink-soft' : 'italic text-slate'}>
                        {row.label}
                      </span>
                      {row.note && <span className="text-muted"> “{row.note}”</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <ChildrenCard childCards={view.children} people={view.people} />
        </section>

        <ActivityPanel timeline={view.timeline} />
      </div>
    </div>
  );
}

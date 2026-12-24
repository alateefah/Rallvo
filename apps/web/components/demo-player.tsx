'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { DEMO_OUTINGS } from '@/lib/demo/scenarios';
import {
  QUESTION_REPLY_LABELS,
  UPDATE_REPLY_LABELS,
  viewAt,
  type ChildCard,
  type PersonCard,
  type Tone,
} from '@/lib/demo/engine';
import type { DemoStep } from '@/lib/demo/types';
import { ClockIcon, PinIcon } from './icons';

/** Time each step stays on screen while playing. */
export const STEP_MS = 3500;

const BADGE: Record<Tone, string> = {
  with: 'bg-teal-tint text-teal-deep',
  seen: 'bg-coral-tint text-coral-deep',
  stale: 'bg-stale-tint text-stale',
  none: 'bg-mist text-slate',
};

const DOT: Record<Tone, string> = {
  with: 'bg-teal',
  seen: 'bg-coral',
  stale: 'bg-stale-border',
  none: 'bg-white/40',
};

function Badge({ tone, children, testId }: { tone: Tone; children: string; testId?: string }) {
  return (
    <span
      data-testid={testId}
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${BADGE[tone]}`}
    >
      {tone === 'stale' && <ClockIcon className="h-3 w-3" aria-hidden="true" />}
      {children}
    </span>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sand text-sm font-bold"
    >
      {name === 'You' ? 'Y' : name.replace(/^(Aunt|Uncle) /, '')[0]}
    </span>
  );
}

/** The quick replies an adult can tap, with the one they chose highlighted. */
function QuickReplies({ options, chosen }: { options: string[]; chosen: string }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Quick replies">
      {options.map((option) => {
        const isChosen = option === chosen;
        return (
          <li
            key={option}
            aria-current={isChosen ? 'true' : undefined}
            className={`rounded-full border px-2.5 py-1 text-xs font-bold ${
              isChosen ? 'border-teal bg-teal text-white' : 'border-ink/15 bg-white text-ink/70'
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
    return <p className="text-sm leading-6 text-ink/80">{intro}</p>;
  }
  if (step.kind === 'note') return null;

  const typed = (text: string) => (
    <p className="mt-2 rounded-2xl rounded-tl-sm bg-cream px-3 py-2 text-sm leading-6">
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
            <p className="mt-2 text-xs font-bold text-ink/75">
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
        <p className="text-sm font-bold">{action}</p>
        {body}
      </div>
    </div>
  );
}

function ChildCardView({ child }: { child: ChildCard }) {
  return (
    <li
      className={`rounded-2xl border p-4 ${
        child.tone === 'stale'
          ? 'border-dashed border-stale-border bg-stale-bg'
          : 'border-ink/10 bg-cream/60'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-bold">{child.name}</p>
        <span className="text-xs text-ink/75">age {child.age}</span>
        <Badge tone={child.tone} testId={`status-${child.id}`}>
          {child.badge}
        </Badge>
      </div>
      <p data-testid={`report-${child.id}`} className="mt-1.5 text-xs text-ink/75">
        {child.reportAge
          ? `${child.report}, ${child.reportAge}${child.askForUpdate ? '. Ask for an update.' : ''}`
          : child.report}
      </p>
    </li>
  );
}

function PersonCardView({ person }: { person: PersonCard }) {
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-2xl border border-ink/10 bg-cream/60 p-3">
      <Avatar name={person.name} />
      <p className="font-bold">{person.name}</p>
      <Badge tone={person.tone} testId={`person-${person.name}`}>
        {person.badge}
      </Badge>
      {person.note && <span className="text-xs text-ink/75">“{person.note}”</span>}
    </li>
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
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-10">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow text-coral-ink">Fictional demonstration</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">
            See how Rallvo works
          </h1>
        </div>
        <span className="rounded-full border border-coral/30 bg-coral/10 px-3 py-1.5 text-xs font-bold text-coral-deep">
          Simulated • No real data
        </span>
      </div>

      <div
        data-testid="disclaimer"
        className="rounded-2xl border border-coral/20 bg-coral/[0.06] px-4 py-3 text-sm leading-6 text-ink/75"
      >
        This is a demonstration with fictional people. Rallvo is not a substitute for adult
        supervision, emergency response, or venue safety procedures.
      </div>

      <div
        role="tablist"
        aria-label="Demo outings"
        onKeyDown={onTabKey}
        className="mt-5 flex flex-wrap gap-2"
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
              className={`rounded-2xl px-4 py-2.5 text-left transition ${
                selected ? 'bg-ink text-white' : 'border border-ink/15 bg-white text-ink/80'
              }`}
            >
              <span className="block text-sm font-bold">{s.name}</span>
              <span className={`block text-xs ${selected ? 'text-white/80' : 'text-ink/75'}`}>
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
        className="mt-5 grid gap-5 lg:grid-cols-[1.35fr_.65fr]"
      >
        <section className="rounded-3xl border border-ink/10 bg-white p-4 shadow-soft md:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold">{outing.name}</h2>
              <p className="mt-1 text-sm text-ink/75">
                {outing.group} · {outing.kind} · one Group Pass covers the whole outing
              </p>
            </div>
            <span className="text-sm font-bold text-ink/75" data-testid="story-clock">
              {view.clock}
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-ink/75">In this group</span>
            {outing.adults.map((adult) => (
              <span key={adult} className="rounded-full bg-sky px-3 py-1.5 font-bold">
                {adult}
              </span>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-baseline gap-x-2" data-testid="moment-heading">
            {view.moment.total > 1 && (
              <span className="text-xs font-bold uppercase tracking-wide text-coral-ink">
                Moment {view.moment.index} of {view.moment.total}
              </span>
            )}
            <h3 className="font-bold">{view.moment.title}</h3>
            <span className="text-sm text-ink/75">· {view.moment.setting}</span>
          </div>

          <div className="mt-3 rounded-2xl border border-ink/10 p-4" data-testid="moment">
            <Moment intro={view.moment.intro} step={step} />
            <p
              role="status"
              aria-live="polite"
              className="mt-3 rounded-lg bg-teal/10 px-3 py-2 text-sm font-bold text-teal-deep"
            >
              {step && step.kind !== 'note' && step.kind !== 'scene' && (
                <span className="sr-only">{describeStep(step)}. </span>
              )}
              {finished ? outing.endLine : caption}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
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
              className="rounded-xl bg-teal px-4 py-2.5 text-sm font-bold text-white"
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
              className="rounded-xl border border-ink/15 bg-white px-4 py-2.5 text-sm font-bold aria-disabled:opacity-50"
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
              className="rounded-xl border border-ink/15 bg-white px-4 py-2.5 text-sm font-bold aria-disabled:opacity-50"
            >
              Next
            </button>
            <span className="ml-auto text-xs font-bold text-ink/75" data-testid="progress">
              Step {count} of {total}
            </span>
          </div>

          {view.update && (
            <div className="mt-5 rounded-2xl border border-teal/30 bg-teal-tint/60 p-4">
              <p className="text-xs font-bold text-teal-deep">
                Group update from {view.update.postedBy}
              </p>
              <p className="mt-1 font-bold">{view.update.text}</p>
            </div>
          )}

          {view.question && (
            <div
              className="mt-5 rounded-2xl border border-ink/10 bg-cream/60 p-4"
              data-testid="question"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold">
                  {view.question.askedBy === 'You' ? 'Your' : `${view.question.askedBy}'s`} question
                  about {view.question.childName}
                </p>
                <span className="text-xs font-bold text-ink/75">
                  {view.question.sorted
                    ? 'All sorted'
                    : `${view.question.repliedCount} of ${view.question.rows.length} replied`}
                </span>
              </div>
              <ul className="mt-3 space-y-1.5 text-sm">
                {view.question.rows.map((row) => (
                  <li key={row.adult} className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{row.adult}</span>
                    <span className={row.replied ? 'text-ink' : 'italic text-ink/75'}>
                      {row.label}
                    </span>
                    {row.note && <span className="text-xs text-ink/75">“{row.note}”</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <h3 className="mt-6 font-bold">{view.children.length > 0 ? 'Children' : 'People'}</h3>
          <ul className="mt-3 grid gap-3">
            {view.children.map((child) => (
              <ChildCardView key={child.id} child={child} />
            ))}
            {view.people.map((person) => (
              <PersonCardView key={person.name} person={person} />
            ))}
          </ul>
          {view.children.length > 0 && (
            <p className="mt-3 text-xs text-ink/75">
              Updates older than 15 min are marked out of date.
            </p>
          )}
        </section>

        <aside className="rounded-3xl border border-ink/10 bg-ink p-5 text-white md:p-6">
          <h2 className="font-bold">Activity</h2>
          <ol className="mt-5 space-y-5" data-testid="timeline">
            {view.timeline.map((item) =>
              item.clock === '' ? (
                // Divider between two moments of the same outing.
                <li
                  key={item.id}
                  className="border-t border-white/15 pt-4 text-xs font-bold uppercase tracking-wide text-coral-light"
                >
                  {item.text}
                </li>
              ) : (
                <li key={item.id} className="relative border-l border-white/15 pl-4">
                  <span
                    className={`absolute -left-[5px] top-1 h-2.5 w-2.5 rounded-full ${DOT[item.tone]}`}
                    aria-hidden="true"
                  />
                  <p className="text-sm leading-6 text-white/85">
                    {item.text}
                    {item.quote ? ` “${item.quote}”` : ''}
                  </p>
                  <p className="mt-1 text-xs text-white/70">{item.clock}</p>
                </li>
              ),
            )}
          </ol>
        </aside>
      </div>
    </div>
  );
}

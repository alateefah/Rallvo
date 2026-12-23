'use client';

import { useEffect, useState } from 'react';
import type { ActivityUpdate, DemoStatus } from '@rallvo/shared';
import { ClockIcon, PinIcon } from './icons';
import { formatAge, formatAgo, formatClock, isStale } from '@/lib/whereabouts';

type Child = {
  id: string;
  name: string;
  age: number;
  status: DemoStatus;
  companion: string | null;
  location: string;
  /** Adult who made the latest report; null when nobody has reported yet. */
  reportedBy: string | null;
  /** Epoch ms of the latest report; null when nobody has reported yet. */
  reportedAt: number | null;
};

const MINUTE = 60_000;
/** Shown when an adult confirms without saying where; never presented as a place. */
const LOCATION_NOT_SHARED = 'Location not shared';
const REFRESH_MS = 30_000;

// Fictional people only. Times are relative to when the demo opens, so the
// demo always starts with one fresh confirmation, one out-of-date sighting and
// one child with no report.
function seedChildren(now: number): Child[] {
  return [
    {
      id: 'ellie',
      name: 'Ellie',
      age: 9,
      status: 'confirmed',
      companion: 'Aunt Maya',
      location: 'Pool deck',
      reportedBy: 'Aunt Maya',
      reportedAt: now - 2 * MINUTE,
    },
    {
      id: 'theo',
      name: 'Theo',
      age: 7,
      status: 'sighting',
      companion: null,
      location: 'Water slide entrance',
      reportedBy: 'Uncle Daniel',
      reportedAt: now - 40 * MINUTE,
    },
    {
      id: 'mia',
      name: 'Mia',
      age: 11,
      status: 'unknown',
      companion: null,
      location: 'No update yet',
      reportedBy: null,
      reportedAt: null,
    },
  ];
}

function seedActivity(now: number): ActivityUpdate[] {
  return [
    {
      id: 'a1',
      message: 'Aunt Maya confirmed Ellie is with her on the pool deck.',
      timestamp: new Date(now - 2 * MINUTE).toISOString(),
      kind: 'confirmation',
    },
    {
      id: 'a2',
      message: 'Uncle Daniel last reported Theo at the water slide entrance.',
      timestamp: new Date(now - 40 * MINUTE).toISOString(),
      kind: 'sighting',
    },
    {
      id: 'a3',
      message: 'The group requested an update for Mia.',
      timestamp: new Date(now - 45 * MINUTE).toISOString(),
      kind: 'request',
    },
  ];
}

type StatusView = { label: string; badge: string; stale: boolean };

function statusView(child: Child, now: number): StatusView {
  if (child.status === 'unknown' || child.reportedAt === null) {
    return { label: 'Whereabouts unknown', badge: 'bg-mist text-slate', stale: false };
  }
  if (isStale(child.reportedAt, now)) {
    return {
      label: `Out of date · ${formatAge(child.reportedAt, now)}`,
      badge: 'bg-stale-tint text-stale',
      stale: true,
    };
  }
  if (child.status === 'confirmed') {
    return {
      label: `Confirmed with ${child.companion ?? 'an adult'}`,
      badge: 'bg-teal-tint text-teal-deep',
      stale: false,
    };
  }
  return { label: 'Last reported sighting', badge: 'bg-coral-tint text-coral-deep', stale: false };
}

/**
 * `showClock` is false until the page has mounted in the browser: the demo is
 * prerendered at build time, and a server-rendered wall-clock time would be the
 * build machine's, not the viewer's.
 */
function reportLine(child: Child, now: number, showClock: boolean): string {
  if (child.reportedAt === null || child.reportedBy === null) return 'No report yet in this outing';
  const verb = child.status === 'confirmed' ? 'Confirmed' : 'Seen';
  const ago = formatAgo(child.reportedAt, now);
  const clock = showClock ? formatClock(child.reportedAt) : null;
  if (isStale(child.reportedAt, now)) {
    return `${verb} by ${child.reportedBy} ${clock ? `at ${clock}` : ago}. Ask for an update.`;
  }
  return `${verb} by ${child.reportedBy} · ${ago}${clock ? ` (${clock})` : ''}`;
}

function locationLine(child: Child, now: number): string {
  if (child.location === LOCATION_NOT_SHARED) return LOCATION_NOT_SHARED;
  if (child.reportedAt === null) return child.location;
  if (!isStale(child.reportedAt, now)) return child.location;
  return child.status === 'confirmed'
    ? `Last known: ${child.location}`
    : `Last seen: ${child.location}`;
}

export function DemoDashboard() {
  const [now, setNow] = useState(() => Date.now());
  const [children, setChildren] = useState(() => seedChildren(now));
  const [activity, setActivity] = useState(() => seedActivity(now));
  const [selectedId, setSelectedId] = useState('ellie');
  const [location, setLocation] = useState('');
  const [notice, setNotice] = useState('');
  const [showClock, setShowClock] = useState(false);

  // Keep ages and the out-of-date state current while the page is open.
  useEffect(() => {
    setShowClock(true);
    const timer = setInterval(() => setNow(Date.now()), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const selected = children.find((child) => child.id === selectedId) ?? children[0]!;
  const selectedView = statusView(selected, now);

  function addActivity(message: string, kind: ActivityUpdate['kind'], at: number) {
    const id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`;
    setActivity((items) => [
      { id, message, timestamp: new Date(at).toISOString(), kind },
      ...items,
    ]);
  }

  function updateSelected(changes: Partial<Child>) {
    setChildren((items) =>
      items.map((child) => (child.id === selected.id ? { ...child, ...changes } : child)),
    );
  }

  function requestUpdate() {
    const at = Date.now();
    setNow(at);
    setNotice(`Update request sent for ${selected.name}.`);
    addActivity(`The group requested a whereabouts update for ${selected.name}.`, 'request', at);
  }

  function simulateResponse() {
    const at = Date.now();
    // A response is a new report with its own location, so an old location is
    // never re-stamped as current.
    const respondedLocation = 'Resort lobby';
    setNow(at);
    setNotice(`Demo response added for ${selected.name}.`);
    updateSelected({
      status: 'sighting',
      companion: null,
      location: respondedLocation,
      reportedBy: 'Uncle Daniel',
      reportedAt: at,
    });
    addActivity(
      `Uncle Daniel reported a recent sighting of ${selected.name} near ${respondedLocation}.`,
      'response',
      at,
    );
  }

  function reportSighting() {
    const at = Date.now();
    const reportedLocation = location.trim() || 'Main courtyard';
    setNow(at);
    updateSelected({
      status: 'sighting',
      companion: null,
      location: reportedLocation,
      reportedBy: 'Uncle Daniel',
      reportedAt: at,
    });
    setLocation('');
    setNotice(`Last known location for ${selected.name} reported.`);
    addActivity(`Uncle Daniel reported ${selected.name} near ${reportedLocation}.`, 'sighting', at);
  }

  function confirmAccompaniment() {
    const at = Date.now();
    setNow(at);
    updateSelected({
      status: 'confirmed',
      companion: 'Aunt Maya',
      location: location.trim() || LOCATION_NOT_SHARED,
      reportedBy: 'Aunt Maya',
      reportedAt: at,
    });
    setLocation('');
    setNotice(`Aunt Maya confirmed accompanying ${selected.name}.`);
    addActivity(
      `Aunt Maya confirmed she is currently accompanying ${selected.name}.`,
      'confirmation',
      at,
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-10">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow text-coral-ink">Fictional demonstration</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">
            Palm Cove family outing
          </h1>
        </div>
        <span className="rounded-full border border-coral/30 bg-coral/10 px-3 py-1.5 text-xs font-bold text-coral-deep">
          Simulated • No real data
        </span>
      </div>

      <div className="rounded-2xl border border-coral/20 bg-coral/[0.06] px-4 py-3 text-sm leading-6 text-ink/75">
        This is a demonstration with fictional people. Rallvo is not a substitute for adult
        supervision, emergency response, or venue safety procedures.
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.35fr_.65fr]">
        <section className="rounded-3xl border border-ink/10 bg-white p-4 shadow-soft md:p-6">
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-ink/75">Participating adults</span>
            {['Aunt Maya', 'Uncle Daniel', 'Mum Priya'].map((adult) => (
              <span key={adult} className="rounded-full bg-sky px-3 py-1.5 font-bold">
                {adult}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">People in this demo</h2>
            <span className="text-xs text-ink/75">
              Reports older than 15 min are marked out of date
            </span>
          </div>

          <div className="mt-4 grid gap-3">
            {children.map((child) => {
              const view = statusView(child, now);
              const isSelected = selectedId === child.id;
              return (
                <button
                  key={child.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(child.id);
                    setNotice('');
                  }}
                  className={`w-full rounded-2xl border p-4 text-left transition ${
                    view.stale
                      ? 'border-dashed border-stale-border bg-stale-bg'
                      : isSelected
                        ? 'border-teal bg-sky/35'
                        : 'border-ink/10 bg-cream/60'
                  } ${isSelected && view.stale ? 'ring-2 ring-teal' : ''}`}
                >
                  <div className="flex items-start gap-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-sand text-sm font-bold">
                      {child.name[0]}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold">{child.name}</p>
                        <span className="text-xs text-ink/75">
                          Fictional child • age {child.age}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span
                          data-testid={`status-${child.id}`}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${view.badge}`}
                        >
                          {view.stale && <ClockIcon className="h-3 w-3" aria-hidden="true" />}
                          {view.label}
                        </span>
                        <span className="flex items-center gap-1 text-xs text-ink/75">
                          <PinIcon className="h-3.5 w-3.5" aria-hidden="true" />{' '}
                          {locationLine(child, now)}
                        </span>
                      </div>
                      <p data-testid={`report-${child.id}`} className="mt-1.5 text-xs text-ink/75">
                        {reportLine(child, now, showClock)}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-5 rounded-2xl border border-ink/10 bg-cream/60 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-ink/75">Selected child</p>
                <h3 className="mt-1 text-xl font-bold">{selected.name}</h3>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${selectedView.badge}`}
              >
                {selectedView.stale && <ClockIcon className="h-3 w-3" aria-hidden="true" />}
                {selectedView.label}
              </span>
            </div>

            <label className="mt-4 block text-sm font-bold" htmlFor="demo-location">
              Location or context
            </label>
            <input
              id="demo-location"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              placeholder="Example: near the café"
              maxLength={80}
              className="mt-2 w-full rounded-xl border border-ink/15 bg-white px-3 py-2.5 text-sm outline-none ring-teal/30 focus:ring-4"
            />

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={requestUpdate}
                className="rounded-xl border border-ink/15 bg-white px-3 py-2.5 text-sm font-bold"
              >
                Request update
              </button>
              <button
                type="button"
                onClick={simulateResponse}
                className="rounded-xl border border-ink/15 bg-white px-3 py-2.5 text-sm font-bold"
              >
                Simulate adult response
              </button>
              <button
                type="button"
                onClick={reportSighting}
                className="rounded-xl bg-coral-ink px-3 py-2.5 text-sm font-bold text-white"
              >
                Report last sighting
              </button>
              <button
                type="button"
                onClick={confirmAccompaniment}
                className="rounded-xl bg-teal px-3 py-2.5 text-sm font-bold text-white"
              >
                Confirm accompaniment
              </button>
            </div>
            {notice && (
              <p
                role="status"
                className="mt-3 rounded-lg bg-teal/10 px-3 py-2 text-sm font-bold text-teal-deep"
              >
                {notice}
              </p>
            )}
          </div>
        </section>

        <aside className="rounded-3xl border border-ink/10 bg-ink p-5 text-white md:p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Activity</h2>
            <span className="h-2 w-2 rounded-full bg-coral" aria-hidden="true" />
          </div>
          <div className="mt-5 space-y-5">
            {activity.map((item) => (
              <div key={item.id} className="relative border-l border-white/15 pl-4">
                <span
                  className={`absolute -left-[5px] top-1 h-2.5 w-2.5 rounded-full ${
                    item.kind === 'confirmation'
                      ? 'bg-teal'
                      : item.kind === 'sighting'
                        ? 'bg-coral'
                        : 'bg-white/40'
                  }`}
                />
                <p className="text-sm leading-6 text-white/85">{item.message}</p>
                <p className="mt-1 text-xs text-white/70">
                  {showClock && `${formatClock(Date.parse(item.timestamp))} · `}
                  {formatAgo(Date.parse(item.timestamp), now)}
                </p>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

'use client';

import { useState } from 'react';
import type { ActivityUpdate, DemoStatus } from '@rallvo/shared';
import { PinIcon } from './icons';

type Child = {
  id: string;
  name: string;
  age: number;
  status: DemoStatus;
  companion: string | null;
  location: string;
  updatedAt: string;
};

const initialChildren: Child[] = [
  {
    id: 'ellie',
    name: 'Ellie',
    age: 9,
    status: 'confirmed',
    companion: 'Aunt Maya',
    location: 'Pool deck',
    updatedAt: '2 min ago',
  },
  {
    id: 'theo',
    name: 'Theo',
    age: 7,
    status: 'sighting',
    companion: null,
    location: 'Water slide entrance',
    updatedAt: '8 min ago',
  },
  {
    id: 'mia',
    name: 'Mia',
    age: 11,
    status: 'unknown',
    companion: null,
    location: 'No update yet',
    updatedAt: 'No recent update',
  },
];

const initialActivity: ActivityUpdate[] = [
  {
    id: 'a1',
    message: 'Aunt Maya confirmed Ellie is with her on the pool deck.',
    timestamp: '10:42 AM',
    kind: 'confirmation',
  },
  {
    id: 'a2',
    message: 'Uncle Daniel last reported Theo at the water slide entrance.',
    timestamp: '10:36 AM',
    kind: 'sighting',
  },
  {
    id: 'a3',
    message: 'The group requested an update for Mia.',
    timestamp: '10:30 AM',
    kind: 'request',
  },
];

function statusStyles(status: DemoStatus) {
  if (status === 'confirmed') return 'bg-teal/10 text-teal';
  if (status === 'sighting') return 'bg-coral/10 text-coral';
  return 'bg-ink/10 text-ink/60';
}

function statusLabel(status: DemoStatus) {
  if (status === 'confirmed') return 'Confirmed with adult';
  if (status === 'sighting') return 'Last reported sighting';
  return 'Whereabouts unknown';
}

export function DemoDashboard() {
  const [children, setChildren] = useState(initialChildren);
  const [activity, setActivity] = useState(initialActivity);
  const [selectedId, setSelectedId] = useState('ellie');
  const [location, setLocation] = useState('');
  const [notice, setNotice] = useState('');

  const selected = children.find((child) => child.id === selectedId) ?? children[0]!;
  const timeNow = () =>
    new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date());

  function addActivity(message: string, kind: ActivityUpdate['kind']) {
    const id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`;
    setActivity((items) => [{ id, message, timestamp: timeNow(), kind }, ...items]);
  }

  function requestUpdate() {
    setNotice(`Update request sent for ${selected.name}.`);
    addActivity(`The group requested an whereabouts update for ${selected.name}.`, 'request');
  }

  function simulateResponse() {
    setNotice(`Demo response added for ${selected.name}.`);
    setChildren((items) =>
      items.map((child) =>
        child.id === selected.id
          ? {
              ...child,
              status: 'sighting',
              companion: null,
              location: selected.location === 'No update yet' ? 'Resort lobby' : selected.location,
              updatedAt: 'Just now',
            }
          : child,
      ),
    );
    addActivity(`Uncle Daniel reported a recent sighting of ${selected.name}.`, 'response');
  }

  function reportSighting() {
    const reportedLocation = location.trim() || 'Main courtyard';
    setChildren((items) =>
      items.map((child) =>
        child.id === selected.id
          ? {
              ...child,
              status: 'sighting',
              companion: null,
              location: reportedLocation,
              updatedAt: 'Just now',
            }
          : child,
      ),
    );
    setLocation('');
    setNotice(`Last known location for ${selected.name} reported.`);
    addActivity(`Uncle Daniel reported ${selected.name} near ${reportedLocation}.`, 'sighting');
  }

  function confirmAccompaniment() {
    setChildren((items) =>
      items.map((child) =>
        child.id === selected.id
          ? {
              ...child,
              status: 'confirmed',
              companion: 'Aunt Maya',
              location: location.trim() || 'With Aunt Maya',
              updatedAt: 'Just now',
            }
          : child,
      ),
    );
    setLocation('');
    setNotice(`Aunt Maya confirmed accompanying ${selected.name}.`);
    addActivity(
      `Aunt Maya confirmed she is currently accompanying ${selected.name}.`,
      'confirmation',
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-10">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow text-coral">Fictional demonstration</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">
            Palm Cove family outing
          </h1>
        </div>
        <span className="rounded-full border border-coral/30 bg-coral/10 px-3 py-1.5 text-xs font-bold text-coral">
          Simulated • No real data
        </span>
      </div>

      <div className="rounded-2xl border border-coral/20 bg-coral/[0.06] px-4 py-3 text-sm leading-6 text-ink/70">
        This is a demonstration with fictional people. Rallvo is not a substitute for adult
        supervision, emergency response, or venue safety procedures.
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.35fr_.65fr]">
        <section className="rounded-3xl border border-ink/10 bg-white p-4 shadow-soft md:p-6">
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-ink/50">Participating adults</span>
            {['Aunt Maya', 'Uncle Daniel', 'Mum Priya'].map((adult) => (
              <span key={adult} className="rounded-full bg-sky px-3 py-1.5 font-bold">
                {adult}
              </span>
            ))}
          </div>
          <div className="flex items-center justify-between">
            <h2 className="font-bold">People in this demo</h2>
            <span className="text-xs text-ink/50">Saturday, 10:42 AM</span>
          </div>

          <div className="mt-4 grid gap-3">
            {children.map((child) => (
              <button
                key={child.id}
                type="button"
                onClick={() => {
                  setSelectedId(child.id);
                  setNotice('');
                }}
                className={`w-full rounded-2xl border p-4 text-left transition ${
                  selectedId === child.id ? 'border-teal bg-sky/35' : 'border-ink/10 bg-cream/60'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-sand text-sm font-bold">
                    {child.name[0]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-bold">{child.name}</p>
                      <span className="text-xs text-ink/50">Fictional child • age {child.age}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusStyles(child.status)}`}
                      >
                        {statusLabel(child.status)}
                      </span>
                      <span className="flex items-center gap-1 text-xs text-ink/55">
                        <PinIcon className="h-3.5 w-3.5" /> {child.location}
                      </span>
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>

          <div className="mt-5 rounded-2xl border border-ink/10 bg-cream/60 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-ink/50">Selected child</p>
                <h3 className="mt-1 text-xl font-bold">{selected.name}</h3>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusStyles(selected.status)}`}
              >
                {statusLabel(selected.status)}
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
                className="rounded-xl bg-coral px-3 py-2.5 text-sm font-bold text-white"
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
                className="mt-3 rounded-lg bg-teal/10 px-3 py-2 text-sm font-bold text-teal"
              >
                {notice}
              </p>
            )}
          </div>
        </section>

        <aside className="rounded-3xl border border-ink/10 bg-ink p-5 text-white md:p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Activity</h2>
            <span className="h-2 w-2 rounded-full bg-coral" aria-label="Live simulated activity" />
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
                <p className="mt-1 text-xs text-white/40">{item.timestamp}</p>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

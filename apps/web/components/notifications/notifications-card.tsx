'use client';

import { useCallback, useEffect, useState } from 'react';
import type { NotificationsSelf } from '@rallvo/shared';
import { GalleryButton } from '@/components/organizer/gallery/gallery-button';
import { Notice } from '@/components/organizer/gallery/notice';
import {
  QUIET_ACTION,
  SUBSECTION_TITLE,
  focusHeading,
} from '@/components/organizer/group/group-styles';
import { Fold } from '@/components/ui/fold';
import { ApiError } from '@/lib/api';
import type { ApiCall } from '@/lib/group-api';
import { notifyCardState } from '@/lib/notify-card-state';
import { guestApiCall, notificationsApi, type NotifyWho } from '@/lib/notifications-api';
import { notificationsErrorMessage } from '@/lib/outing-errors';
import {
  clearGone,
  currentEndpoint,
  detectPushSupport,
  isGone,
  markGone,
  permission as readPermission,
  subscribe,
  unsubscribeCurrent,
  type PushPermission,
  type PushSupport,
} from '@/lib/push-client';
import { formatAgo } from '@/lib/relative-time';
import { useAuthedApi } from '@/lib/use-authed-api';

const CANT_GET = "I can't get Rallvo notifications";
const SET_UP_FAILED = "We couldn't turn on notifications on this device. Try again.";
class SetUpError extends Error {}
const HEADING_ID = 'notifications-title';
const BODY = 'text-[15px] text-slate';

/** The state copy is the live region; the buttons beside it are not re-read. */
function Copy({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className={BODY}>
      {children}
    </p>
  );
}

interface CardProps {
  who: NotifyWho;
  outingId: string;
  self: NotificationsSelf;
  /** Refetches the screen's data after a change. */
  onChanged: () => void;
  /**
   * While coordination is open: once this device is ready the card folds to one row
   * ("Notifications on · test arrived 2 h ago"). Other states show open, as always.
   */
  fold?: boolean;
  /** Added to the folded summary, e.g. the organizer's group counts. */
  foldSummaryExtra?: string;
}

export const DELAYED_LINE =
  'Notifications can still be delayed or missed, so keep checking the group.';

/** The "Notifications" card: set up this device, send a test, say whether it arrived. */
export function NotificationsCard(props: CardProps) {
  return props.who === 'organizer' ? (
    <OrganizerCard {...props} />
  ) : (
    <CardBody {...props} call={guestApiCall} />
  );
}

function OrganizerCard(props: CardProps) {
  const call = useAuthedApi();
  return <CardBody {...props} call={call} />;
}

function CardBody({
  who,
  outingId,
  self,
  onChanged,
  call,
  fold = false,
  foldSummaryExtra,
}: CardProps & { call: ApiCall }) {
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [perm, setPerm] = useState<PushPermission>('default');
  // undefined until this browser has been asked; null means it has no subscription.
  const [localEndpoint, setLocalEndpoint] = useState<string | null | undefined>(undefined);
  const [awaitingAnswer, setAwaitingAnswer] = useState(false);
  const [saidNo, setSaidNo] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshEndpoint = useCallback(async () => {
    try {
      setLocalEndpoint(await currentEndpoint());
    } catch {
      setLocalEndpoint(null);
    }
  }, []);

  useEffect(() => {
    const found = detectPushSupport();
    setSupport(found);
    setPerm(readPermission());
    if (found === 'supported') void refreshEndpoint();
    else setLocalEndpoint(null);
  }, [refreshEndpoint]);

  // Someone who allows notifications in settings and comes back should move on from "Blocked".
  useEffect(() => {
    const refresh = () => setPerm(readPermission());
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  if (support === null || localEndpoint === undefined) return null;

  const api = notificationsApi(who, outingId, call);
  const effective =
    retrying && self.status === 'unavailable'
      ? { ...self, status: 'not_confirmed' as const }
      : self;
  const state = notifyCardState({
    support,
    permission: perm,
    self: effective,
    localEndpoint,
    awaitingAnswer,
    saidNo,
  });

  async function act(work: () => Promise<void>, refetchOnError = false) {
    setPending(true);
    setError(null);
    try {
      await work();
      focusHeading(HEADING_ID);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'subscription_gone' && localEndpoint) {
        markGone(localEndpoint);
      }
      setError(e instanceof SetUpError ? SET_UP_FAILED : notificationsErrorMessage(e));
      if (refetchOnError && e instanceof ApiError && e.status === 409) onChanged();
    } finally {
      setPending(false);
    }
  }

  const turnOn = () =>
    act(async () => {
      let granted: NotificationPermission;
      try {
        granted = await window.Notification.requestPermission();
      } catch {
        throw new SetUpError();
      }
      setPerm(readPermission());
      if (granted !== 'granted') {
        if (granted === 'denied') setPerm('denied');
        return;
      }
      // Only a dead endpoint is dropped: the browser's one subscription is shared by every outing.
      const dead = localEndpoint && isGone(localEndpoint) ? localEndpoint : null;
      if (dead) {
        await unsubscribeCurrent().catch(() => {
          throw new SetUpError();
        });
      }
      const fields = await subscribe(self.publicKey).catch(() => {
        throw new SetUpError();
      });
      await api.save(fields);
      if (dead) clearGone(dead);
      await refreshEndpoint();
      setAwaitingAnswer(false);
      setSaidNo(false);
      onChanged();
    });

  const sendTest = () =>
    act(async () => {
      await api.test();
      setAwaitingAnswer(true);
      setSaidNo(false);
      onChanged();
    }, true);

  const arrived = () =>
    act(async () => {
      await api.confirm();
      setAwaitingAnswer(false);
      setSaidNo(false);
      onChanged();
    }, true);

  const cantGet = () =>
    act(async () => {
      await api.unavailable();
      setAwaitingAnswer(false);
      setSaidNo(false);
      setRetrying(false);
      onChanged();
    });

  const cantGetButton = (
    <GalleryButton variant="quiet" className="self-start" disabled={pending} onClick={cantGet}>
      {CANT_GET}
    </GalleryButton>
  );
  const setUpHere = (label: string) => (
    <GalleryButton className="self-start" disabled={pending} onClick={turnOn}>
      {label}
    </GalleryButton>
  );
  const anotherTest = (
    <button
      type="button"
      className={`${QUIET_ACTION} self-start`}
      disabled={pending}
      onClick={sendTest}
    >
      Send another test
    </button>
  );

  let body: React.ReactNode;
  switch (state) {
    case 'ios_home_screen':
      body = (
        <>
          <Copy>
            On iPhone, Rallvo notifications only work when you open Rallvo from your Home Screen.
          </Copy>
          <ol aria-label="Add Rallvo to your Home Screen" className={`list-decimal pl-5 ${BODY}`}>
            {who === 'organizer' && <li>Sign in here in Safari first.</li>}
            <li>
              In Safari, tap the ⋯ or ≡ button beside the address bar. If you see the Share button,
              tap that instead.
            </li>
            <li>Tap Share, then Add to Home Screen, then Add.</li>
            <li>Open Rallvo from your Home Screen and turn on notifications there.</li>
          </ol>
          {cantGetButton}
        </>
      );
      break;
    case 'unsupported':
      body = (
        <>
          <Copy>
            This browser can&apos;t show Rallvo notifications. Try Chrome, Edge, Firefox or Safari
            on another device.
          </Copy>
          {cantGetButton}
        </>
      );
      break;
    case 'blocked':
      body = (
        <>
          <Copy>
            Notifications are blocked for Rallvo. Allow them in your browser or phone settings, then
            come back.
          </Copy>
          {cantGetButton}
        </>
      );
      break;
    case 'not_set_up':
      body = (
        <>
          <Copy>Turn on notifications, then send yourself a test.</Copy>
          {setUpHere('Turn on notifications')}
        </>
      );
      break;
    case 'other_device':
      body = (
        <>
          <Copy>Notifications are set up on another device.</Copy>
          {setUpHere('Set up this device instead')}
        </>
      );
      break;
    case 'send_test':
      body = (
        <GalleryButton className="self-start" disabled={pending} onClick={sendTest}>
          Send a test notification
        </GalleryButton>
      );
      break;
    case 'awaiting_answer':
      body = (
        <>
          <Copy>Did the test notification arrive?</Copy>
          <div className="flex flex-wrap gap-3">
            <GalleryButton disabled={pending} onClick={arrived}>
              It arrived
            </GalleryButton>
            <GalleryButton
              variant="quiet"
              disabled={pending}
              onClick={() => {
                setSaidNo(true);
                focusHeading(HEADING_ID);
              }}
            >
              It didn&apos;t arrive
            </GalleryButton>
          </div>
        </>
      );
      break;
    case 'didnt_arrive':
      body = (
        <>
          <Copy>It didn&apos;t arrive. Try these, then send another test.</Copy>
          <ul className={`list-disc pl-5 ${BODY}`}>
            <li>Check Do Not Disturb or Focus.</li>
            <li>Check notification settings for your browser or phone.</li>
            <li>Keep Rallvo installed on this device.</li>
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <GalleryButton disabled={pending} onClick={sendTest}>
              Send another test
            </GalleryButton>
            {cantGetButton}
          </div>
        </>
      );
      break;
    case 'ready':
      body = (
        <>
          <Copy>
            Test notification confirmed{self.confirmedAt ? ` ${formatAgo(self.confirmedAt)}` : ''}.
            {!fold &&
              ' Notifications can still be delayed or missed, so keep checking the group during the outing.'}
          </Copy>
          {anotherTest}
        </>
      );
      break;
    case 'ready_other_device':
      body = (
        <>
          <Copy>Confirmed on another device.</Copy>
          {setUpHere('Set up this device instead')}
        </>
      );
      break;
    case 'unavailable':
      body = (
        <>
          <Copy>You said you can&apos;t get Rallvo notifications.</Copy>
          <GalleryButton
            variant="quiet"
            className="self-start"
            disabled={pending}
            onClick={() => {
              setRetrying(true);
              focusHeading(HEADING_ID);
            }}
          >
            Try again
          </GalleryButton>
        </>
      );
      break;
  }

  const Heading = who === 'organizer' ? 'h3' : 'h2';
  if (fold && state === 'ready') {
    const summary = [
      `Notifications on${self.confirmedAt ? ` · test arrived ${formatAgo(self.confirmedAt)}` : ''}`,
      foldSummaryExtra,
    ]
      .filter(Boolean)
      .join(' · ');
    return (
      <section aria-label="Notifications" className="flex flex-col gap-2">
        <Fold title="Notifications" summary={summary} headingLevel="h2" headingId={HEADING_ID}>
          <div className="flex flex-col gap-3">{body}</div>
          {error && (
            <Notice role="alert" className="font-medium">
              {error}
            </Notice>
          )}
        </Fold>
        <p className="text-sm text-muted">{DELAYED_LINE}</p>
      </section>
    );
  }
  return (
    <section aria-labelledby="notifications-title" className="flex flex-col gap-3">
      <Heading id={HEADING_ID} tabIndex={-1} className={SUBSECTION_TITLE}>
        Notifications
      </Heading>
      <div className="flex flex-col gap-3">{body}</div>
      {error && (
        <Notice role="alert" className="font-medium">
          {error}
        </Notice>
      )}
    </section>
  );
}

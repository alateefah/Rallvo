// Rallvo service worker: shows the push test, question, reminder, update and urgent alert and closing notifications and handles taps.
// No fetch handler and no caching on purpose.
const TEST_BODY = 'Test notification. Open Rallvo to confirm it arrived.';
const QUESTION_BODY = 'Someone in your group has a question. Open Rallvo to reply.';
const ALERT_BODY = 'Urgent alert in your group. Open Rallvo now.';
const ALERT_CLOSED_BODY = 'An urgent alert in your group was closed. Open Rallvo for details.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RECEIPT = /^[A-Za-z0-9_-]{43}$/;
const CLOSING_BODY = 'Your Rallvo outing closes in 15 minutes.';
const UPDATE_BODY = 'Someone in your group posted an update. Open Rallvo to see it.';
const REMINDER_BODY = 'A question in your group is waiting for your reply.';

self.addEventListener('push', (event) => {
  let payload = null;
  try {
    payload = event.data ? event.data.json() : null;
  } catch {
    payload = null;
  }
  if (!payload) return;
  let options = null;
  if (payload.kind === 'test') {
    options = { body: TEST_BODY, tag: 'rallvo-test', data: { url: payload.url } };
  } else if (payload.kind === 'question') {
    options = {
      body: QUESTION_BODY,
      tag: 'rallvo-question',
      renotify: true,
      data: { url: payload.url },
    };
  } else if (payload.kind === 'reminder') {
    options = {
      body: REMINDER_BODY,
      tag: 'rallvo-reminder',
      renotify: true,
      data: { url: payload.url },
    };
  } else if (payload.kind === 'update') {
    // Never any update text: the body is fixed.
    options = {
      body: UPDATE_BODY,
      tag: 'rallvo-update',
      renotify: true,
      data: { url: payload.url },
    };
  } else if (payload.kind === 'closing') {
    options = {
      body: CLOSING_BODY,
      tag: 'rallvo-closing',
      data: { url: payload.url },
    };
  } else if (payload.kind === 'alert' || payload.kind === 'alert_closed') {
    // The tag is only ever built from a UUID; without one there is no notification.
    if (typeof payload.alertId !== 'string' || !UUID.test(payload.alertId)) return;
    const tag = 'rallvo-alert-' + payload.alertId;
    if (payload.kind === 'alert_closed') {
      options = { body: ALERT_CLOSED_BODY, tag, data: { url: payload.url } };
    } else {
      options = {
        body: ALERT_BODY,
        tag,
        renotify: true,
        requireInteraction: true,
        vibrate: [300, 100, 300, 100, 300],
        data: { url: payload.url },
      };
      if (typeof payload.receipt === 'string' && RECEIPT.test(payload.receipt)) {
        const receipt = payload.receipt;
        event.waitUntil(
          self.registration.showNotification('Rallvo', options).then(() =>
            fetch('/push-receipt', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ token: receipt }),
              keepalive: true,
            }).catch(() => {}),
          ),
        );
        return;
      }
    }
  }
  if (!options) return;
  event.waitUntil(self.registration.showNotification('Rallvo', options));
});

// Same-origin paths under /g/ or /outings only.
function safePath(url) {
  if (typeof url !== 'string') return null;
  let parsed;
  try {
    parsed = new URL(url, self.location.origin);
  } catch {
    return null;
  }
  if (parsed.origin !== self.location.origin) return null;
  const p = parsed.pathname;
  if (!(p.startsWith('/g/') || p === '/outings' || p.startsWith('/outings/'))) return null;
  return p;
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = safePath(event.notification.data && event.notification.data.url);
  if (!path) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).pathname === path);
      return open ? open.focus() : self.clients.openWindow(path);
    }),
  );
});

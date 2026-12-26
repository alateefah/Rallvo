// Rallvo service worker: shows the push test, question and reminder notifications and handles taps.
// No fetch handler and no caching on purpose.
const TEST_BODY = 'Test notification. Open Rallvo to confirm it arrived.';
const QUESTION_BODY = 'Someone in your group has a question. Open Rallvo to reply.';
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

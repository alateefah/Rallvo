// Browser-only helpers for Web Push. `navigator`/`window` are injectable for tests.
export type PushSupport = 'ios_needs_home_screen' | 'unsupported' | 'supported';
export type PushPermission = 'default' | 'granted' | 'denied';
export interface PushEnv {
  nav: Navigator & { standalone?: boolean };
  win: Window & typeof globalThis;
}
export interface PushSubscriptionFields {
  endpoint: string;
  p256dh: string;
  auth: string;
}

const SW_URL = '/sw.js';

function isIos(nav: Navigator): boolean {
  return (
    /iPhone|iPad|iPod/.test(nav.userAgent) ||
    (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1)
  );
}

function isStandalone(nav: PushEnv['nav'], win: PushEnv['win']): boolean {
  return win.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true;
}

export function detectPushSupport(
  nav: PushEnv['nav'] = navigator,
  win: PushEnv['win'] = window,
): PushSupport {
  const capable = 'serviceWorker' in nav && 'PushManager' in win;
  if (isIos(nav) && !isStandalone(nav, win)) return 'ios_needs_home_screen';
  return capable ? 'supported' : 'unsupported';
}

export function permission(win: PushEnv['win'] = window): PushPermission {
  return (win.Notification?.permission as PushPermission | undefined) ?? 'default';
}

function toBase64Url(buf: ArrayBuffer | null): string {
  const bytes = new Uint8Array(buf ?? new ArrayBuffer(0));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(key: string): Uint8Array<ArrayBuffer> {
  const b64 = key
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(key.length / 4) * 4, '=');
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Registered lazily: only when a caller needs push, never on page load.
async function registration(nav: PushEnv['nav']): Promise<ServiceWorkerRegistration> {
  await nav.serviceWorker.register(SW_URL, { scope: '/' });
  return nav.serviceWorker.ready;
}

export async function subscribe(
  publicKey: string,
  nav: PushEnv['nav'] = navigator,
): Promise<PushSubscriptionFields> {
  const reg = await registration(nav);
  const options = { userVisibleOnly: true, applicationServerKey: fromBase64Url(publicKey) };
  let sub: PushSubscription;
  try {
    sub = await reg.pushManager.subscribe(options);
  } catch (first) {
    // Only a key mismatch (a stale subscription made with an older key) is worth a retry.
    if ((first as { name?: string } | null)?.name !== 'InvalidStateError') throw first;
    try {
      await (await reg.pushManager.getSubscription())?.unsubscribe();
    } catch {
      throw first;
    }
    sub = await reg.pushManager.subscribe(options);
  }
  return {
    endpoint: sub.endpoint,
    p256dh: toBase64Url(sub.getKey('p256dh')),
    auth: toBase64Url(sub.getKey('auth')),
  };
}

/** Drops this browser's push subscription, so the next subscribe() gets a fresh endpoint. */
export async function unsubscribeCurrent(nav: PushEnv['nav'] = navigator): Promise<void> {
  if (!('serviceWorker' in nav)) return;
  const reg = await registration(nav);
  await (await reg.pushManager.getSubscription())?.unsubscribe();
}

export async function currentEndpoint(nav: PushEnv['nav'] = navigator): Promise<string | null> {
  if (!('serviceWorker' in nav)) return null;
  const reg = await registration(nav);
  return (await reg.pushManager.getSubscription())?.endpoint ?? null;
}

const GONE_KEY = 'rallvo_push_gone';
const GONE_MAX = 10;

function readGone(storage: Storage): string[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(GONE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((e): e is string => typeof e === 'string') : [];
  } catch {
    return [];
  }
}

function writeGone(storage: Storage, list: string[]): void {
  try {
    storage.setItem(GONE_KEY, JSON.stringify(list.slice(-GONE_MAX)));
  } catch {
    // Storage can be unavailable (private mode); recovery then relies on the retry in subscribe().
  }
}

const defaultStorage = (): Storage => localStorage;

/** Remembers an endpoint the server said is dead, so a reload can still replace it. */
export function markGone(endpoint: string, storage: Storage = defaultStorage()): void {
  writeGone(storage, [...readGone(storage).filter((e) => e !== endpoint), endpoint]);
}

export function isGone(endpoint: string, storage: Storage = defaultStorage()): boolean {
  try {
    return readGone(storage).includes(endpoint);
  } catch {
    return false;
  }
}

export function clearGone(endpoint: string, storage: Storage = defaultStorage()): void {
  writeGone(
    storage,
    readGone(storage).filter((e) => e !== endpoint),
  );
}

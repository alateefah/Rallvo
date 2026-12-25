import type { PushTarget } from '../../integrations/push/dto/push-target.dto';

const MAX_ENDPOINT_LENGTH = 1024;
const P256DH_PATTERN = /^[A-Za-z0-9_-]{87}$/;
const AUTH_PATTERN = /^[A-Za-z0-9_-]{22}$/;

// A bare name matches exactly; a name starting with "." matches as a suffix.
const ALLOWED_HOSTS = [
  'fcm.googleapis.com',
  '.push.services.mozilla.com',
  '.notify.windows.com',
  'web.push.apple.com',
  '.push.apple.com',
];

const hostAllowed = (hostname: string): boolean =>
  ALLOWED_HOSTS.some((h) => (h.startsWith('.') ? hostname.endsWith(h) : hostname === h));

const isIpLiteral = (hostname: string): boolean =>
  hostname.startsWith('[') || /^\d+(\.\d+){0,3}$/.test(hostname);

// The stored string must equal the validated one, so no whitespace or control character at all.
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const HAS_SPACE_OR_CONTROL = /[\s\u0000-\u001f\u007f-\u009f]/;

const endpointAllowed = (endpoint: string): boolean => {
  if (endpoint.length > MAX_ENDPOINT_LENGTH || HAS_SPACE_OR_CONTROL.test(endpoint)) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '') return false;
  if (url.username !== '' || url.password !== '') return false;
  const hostname = url.hostname.toLowerCase();
  return !isIpLiteral(hostname) && hostAllowed(hostname);
};

/** The subscription as a push target, or null when it is not a well-formed push-service one. */
export function validateSubscription(input: {
  endpoint: unknown;
  p256dh: unknown;
  auth: unknown;
}): PushTarget | null {
  const { endpoint, p256dh, auth } = input;
  if (typeof endpoint !== 'string' || typeof p256dh !== 'string' || typeof auth !== 'string') {
    return null;
  }
  if (!P256DH_PATTERN.test(p256dh) || !AUTH_PATTERN.test(auth)) return null;
  if (!endpointAllowed(endpoint)) return null;
  return { endpoint, p256dh, auth };
}

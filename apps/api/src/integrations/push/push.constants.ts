export const PUSH_TTL_SECONDS = 300;
export const PUSH_TIMEOUT_MS = 10_000;

/**
 * A dummy uncompressed P-256 public point (65 bytes, base64url). It exists only so the fake provider
 * returns a well-formed key; its private half was discarded and nothing ever signs with it.
 */
export const FAKE_VAPID_PUBLIC_KEY =
  'BN_EAM-BVC4XkKhemV149sLRtccvFNznvBFuVqR3pdFj3UvdRKV6dtYbSujLUsgxTAaCkLdxDXIfWn7v_5_Uasw';

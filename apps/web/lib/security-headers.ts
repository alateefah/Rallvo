export type Header = { key: string; value: string };

/** Headers sent with every page. */
export function securityHeaders({ indexable }: { indexable: boolean }): Header[] {
  const headers: Header[] = [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // Rallvo pages must never be framed (clickjacking).
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  ];
  if (!indexable) headers.push({ key: 'X-Robots-Tag', value: 'noindex, nofollow' });
  return headers;
}

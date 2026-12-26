import type { ActivityEntry, ActivityPage } from '@rallvo/shared';

/** Lexicographic order key (at, typeRank, seq ?? 0, id); the whole key is the cursor. */
export interface SortKey {
  at: number;
  typeRank: number;
  seq: bigint | null;
  id: string;
}

export interface KeyedEntry {
  entry: ActivityEntry;
  key: SortKey;
}

/** Ascending comparison of two keys. */
export function compareKeys(a: SortKey, b: SortKey): number {
  if (a.at !== b.at) return a.at < b.at ? -1 : 1;
  if (a.typeRank !== b.typeRank) return a.typeRank < b.typeRank ? -1 : 1;
  const sa = a.seq ?? 0n;
  const sb = b.seq ?? 0n;
  if (sa !== sb) return sa < sb ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** seq travels as a decimal string: bigint does not JSON-serialise. */
export function encodeCursor(k: SortKey): string {
  const json = JSON.stringify([k.at, k.typeRank, k.seq === null ? null : k.seq.toString(), k.id]);
  return Buffer.from(json, 'utf8').toString('base64url');
}

export function decodeCursor(c: string): SortKey | null {
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(c)) return null;
    const v: unknown = JSON.parse(Buffer.from(c, 'base64url').toString('utf8'));
    if (!Array.isArray(v) || v.length !== 4) return null;
    const [at, typeRank, seq, id] = v as unknown[];
    if (!Number.isSafeInteger(at) || !Number.isSafeInteger(typeRank)) return null;
    if (typeof id !== 'string' || id.length === 0) return null;
    if (seq !== null && (typeof seq !== 'string' || !/^\d{1,20}$/.test(seq))) return null;
    return {
      at: at as number,
      typeRank: typeRank as number,
      seq: seq === null ? null : BigInt(seq as string),
      id,
    };
  } catch {
    return null;
  }
}

/** Entries strictly after `key` in the newest-first feed (all of it when key is null). */
export function pageAfter(feed: KeyedEntry[], key: SortKey | null, size: number): ActivityPage {
  const rest = key ? feed.filter((f) => compareKeys(f.key, key) < 0) : feed;
  const page = rest.slice(0, size);
  const last = page[page.length - 1];
  return {
    entries: page.map((f) => f.entry),
    cursor: rest.length > size && last ? encodeCursor(last.key) : null,
  };
}

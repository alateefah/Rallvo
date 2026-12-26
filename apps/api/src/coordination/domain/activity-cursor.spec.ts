import {
  compareKeys,
  decodeCursor,
  encodeCursor,
  pageAfter,
  type KeyedEntry,
  type SortKey,
} from './activity-cursor';

const mk = (key: SortKey): KeyedEntry => ({
  key,
  entry: { id: key.id, at: '', tappedAt: null, late: false, by: null, kind: 'update_closed' },
});

describe('cursor', () => {
  it('round trip', () => {
    const k: SortKey = { at: 1_766_000_000_000, typeRank: 4, seq: 9007199254740993n, id: 'a:1' };
    expect(decodeCursor(encodeCursor(k))).toEqual(k);
    const n: SortKey = { at: 5, typeRank: 0, seq: null, id: 'x' };
    expect(decodeCursor(encodeCursor(n))).toEqual(n);
  });

  it('bad cursor → null', () => {
    const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
    for (const bad of [
      '',
      '!!!',
      'abc',
      b64({}),
      b64([1, 2, 3]),
      b64(['1', 2, null, 'x']),
      b64([1, 2, 'minus', 'x']),
      b64([1, 2, '-3', 'x']),
      b64([1, 2, null, '']),
      b64([1.5, 2, null, 'x']),
    ]) {
      expect(decodeCursor(bad)).toBeNull();
    }
  });
});

describe('compareKeys', () => {
  it('typeRank outranks seq and id', () => {
    const a: SortKey = { at: 5, typeRank: 1, seq: null, id: 'z' };
    const b: SortKey = { at: 5, typeRank: 0, seq: 99n, id: 'a' };
    expect(compareKeys(a, b)).toBeGreaterThan(0);
    expect(compareKeys(b, a)).toBeLessThan(0);
    // at outranks typeRank
    expect(compareKeys({ ...b, at: 6 }, a)).toBeGreaterThan(0);
  });

  it('pageAfter resumes by typeRank at an equal time', () => {
    const hi: SortKey = { at: 5, typeRank: 1, seq: null, id: 'z' };
    const lo: SortKey = { at: 5, typeRank: 0, seq: 99n, id: 'a' };
    const feed = [mk(hi), mk(lo)];
    const p = pageAfter(feed, hi, 10);
    expect(p.entries.map((e) => e.id)).toEqual(['a']);
    expect(pageAfter(feed, lo, 10).entries).toEqual([]);
  });
});

describe('pageAfter', () => {
  const feed = Array.from({ length: 120 }, (_, i) =>
    mk({ at: 1000 - i, typeRank: 0, seq: null, id: `e${String(i).padStart(3, '0')}` }),
  );

  it('returns 50 and a null cursor at the end', () => {
    const p1 = pageAfter(feed, null, 50);
    expect(p1.entries).toHaveLength(50);
    expect(p1.cursor).not.toBeNull();
    const p2 = pageAfter(feed, decodeCursor(p1.cursor as string), 50);
    expect(p2.entries[0]?.id).toBe('e050');
    const p3 = pageAfter(feed, decodeCursor(p2.cursor as string), 50);
    expect(p3.entries).toHaveLength(20);
    expect(p3.cursor).toBeNull();
  });

  it('exactly one full page has no cursor', () => {
    expect(pageAfter(feed.slice(0, 50), null, 50).cursor).toBeNull();
  });

  it('every page join equals the full feed (random feeds with ties)', () => {
    let s = 12345;
    const rnd = (m: number) => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s % m);
    for (let round = 0; round < 40; round++) {
      const keys: SortKey[] = Array.from({ length: 1 + rnd(120) }, (_, i) => ({
        at: rnd(4),
        typeRank: rnd(3),
        seq: rnd(2) ? BigInt(rnd(5)) : null,
        id: `id${rnd(1000)}-${i}`,
      }));
      const sorted = keys.map(mk).sort((a, b) => compareKeys(b.key, a.key));
      const size = 1 + rnd(17);
      const joined: string[] = [];
      let key: SortKey | null = null;
      for (let guard = 0; guard < 500; guard++) {
        const page = pageAfter(sorted, key, size);
        joined.push(...page.entries.map((e) => e.id));
        if (!page.cursor) break;
        key = decodeCursor(page.cursor);
        expect(key).not.toBeNull();
      }
      expect(joined).toEqual(sorted.map((f) => f.entry.id));
    }
  });
});

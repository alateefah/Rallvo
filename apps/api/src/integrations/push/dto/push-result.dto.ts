export type PushResult =
  { kind: 'sent' } | { kind: 'gone' } | { kind: 'failed'; statusCode: number | null };

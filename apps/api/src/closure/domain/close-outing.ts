export interface OpenCheckInput {
  status: string;
  closedAt: Date | null;
  endsAt: Date;
}

/**
 * Whether the outing is still open for anything that reaches a person (a push send). Not
 * completed, not closed, and before its end time. Call it right before every send.
 */
export function isOutingOpen(outing: OpenCheckInput, now: Date): boolean {
  return (
    outing.status !== 'completed' &&
    outing.closedAt === null &&
    now.getTime() < outing.endsAt.getTime()
  );
}

/** The moment an outing closed: the organizer's end if there was one, else its end time. */
export function closureTime(outing: { endedAt: Date | null; endsAt: Date }): Date {
  return outing.endedAt ?? outing.endsAt;
}

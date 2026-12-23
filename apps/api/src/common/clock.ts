/** Injection token for "now". Services take the time from here so tests can control it. */
export const CLOCK = Symbol('CLOCK');

export const systemClock = (): Date => new Date();

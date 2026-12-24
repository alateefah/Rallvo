/**
 * A shared ceiling on how many things may happen within a rolling window, for every caller
 * together. In memory: correct for a single API instance only.
 */
export class WindowCap {
  private stamps: number[] = [];

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => Date,
  ) {}

  /** Takes one slot; false when the window is full. */
  tryTake(): boolean {
    const t = this.now().getTime();
    this.stamps = this.stamps.filter((s) => s > t - this.windowMs);
    if (this.stamps.length >= this.limit) return false;
    this.stamps.push(t);
    return true;
  }

  /** Gives back the most recent slot (the work it was taken for did not happen). */
  release(): void {
    this.stamps.pop();
  }
}

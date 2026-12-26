import { runLimited } from './run-limited';

describe('runLimited', () => {
  it('never has more than the limit in flight, and finishes every item', async () => {
    let inFlight = 0;
    let peak = 0;
    const done: number[] = [];
    await runLimited([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      done.push(n);
    });
    expect(peak).toBe(3);
    expect(done.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it('handles an empty list', async () => {
    await expect(runLimited([], 10, async () => undefined)).resolves.toBeUndefined();
  });
});

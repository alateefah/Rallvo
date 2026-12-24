import { WindowCap } from './window-cap';

describe('WindowCap', () => {
  it('allows the limit, refuses the next, and frees slots as the window rolls', () => {
    let now = 0;
    const cap = new WindowCap(2, 1000, () => new Date(now));
    expect(cap.tryTake()).toBe(true);
    now = 500;
    expect(cap.tryTake()).toBe(true);
    expect(cap.tryTake()).toBe(false);
    now = 1001;
    expect(cap.tryTake()).toBe(true);
    expect(cap.tryTake()).toBe(false);
  });

  it('release gives a slot back', () => {
    const cap = new WindowCap(1, 1000, () => new Date(0));
    expect(cap.tryTake()).toBe(true);
    cap.release();
    expect(cap.tryTake()).toBe(true);
  });
});

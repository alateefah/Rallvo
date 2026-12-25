import { CARD_CLASS, INPUT_CLASS, LOCKED_INPUT_CLASS, TITLE_CLASS } from './gallery-classes';

describe('gallery classes', () => {
  it('holds the shared strings', () => {
    expect(TITLE_CLASS).toContain('font-home-display font-light');
    expect(CARD_CLASS).toBe('rounded-sm bg-card shadow-lift');
    expect(LOCKED_INPUT_CLASS).toBe('disabled:bg-sand disabled:text-slate disabled:opacity-100');
    expect(INPUT_CLASS).toContain('h-12 w-full rounded border border-line bg-card px-3 text-base');
  });
});

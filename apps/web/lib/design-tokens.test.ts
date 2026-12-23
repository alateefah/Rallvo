import config from '../tailwind.config';

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

describe('design tokens', () => {
  const colors = config.theme?.extend?.colors as unknown as Record<string, string> & {
    line: { DEFAULT: string };
  };

  it('the control border token meets 3:1 (WCAG 1.4.11) on white and cream', () => {
    expect(contrast(colors.line.DEFAULT, '#FFFFFF')).toBeGreaterThanOrEqual(3);
    expect(
      contrast(colors.line.DEFAULT, (colors as Record<string, string>).cream as string),
    ).toBeGreaterThanOrEqual(3);
  });

  it('interactive controls use `line`, never the decorative `line-soft` or raw hex', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('node:fs') as typeof import('node:fs');
    for (const file of ['input', 'select']) {
      const src = fs.readFileSync(`${__dirname}/../components/ui/${file}.tsx`, 'utf8');
      expect(src).toMatch(/border-line\b/);
      expect(src).not.toMatch(/border-line-soft|#[0-9A-Fa-f]{6}/);
    }
  });
});

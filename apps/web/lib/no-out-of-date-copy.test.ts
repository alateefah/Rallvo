import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const WEB_ROOT = join(__dirname, '..');
const SCANNED = ['components', 'lib', 'app'];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : sourceFiles(path);
    const isSource = /\.(ts|tsx)$/.test(name);
    const isTest = /\.(test|spec)\.(ts|tsx)$/.test(name);
    return isSource && !isTest ? [path] : [];
  });
}

describe('calmer status wording', () => {
  it('no UI source file says "out of date" (a past update just shows its time)', () => {
    const files = SCANNED.flatMap((d) => sourceFiles(join(WEB_ROOT, d)));
    expect(files.length).toBeGreaterThan(50);
    const hits = files.filter((f) => /out of date/i.test(readFileSync(f, 'utf8')));
    expect(hits.map((f) => f.slice(WEB_ROOT.length + 1))).toEqual([]);
  });

  it('no UI source file says "ask for an update"', () => {
    const files = SCANNED.flatMap((d) => sourceFiles(join(WEB_ROOT, d)));
    const hits = files.filter((f) => /ask for an update/i.test(readFileSync(f, 'utf8')));
    expect(hits.map((f) => f.slice(WEB_ROOT.length + 1))).toEqual([]);
  });
});

/**
 * Words the demo must never use (docs/DESIGN.md §6): Rallvo makes no safety
 * promises. Tests check scripts, engine output and the rendered page against it.
 * The approved disclaimer is the one exception, and the tests leave it out.
 */
export const BANNED_COPY =
  /\b(safe|safely|safety|track|tracked|tracking|monitor\w*|guarantee\w*|found)\b/i;

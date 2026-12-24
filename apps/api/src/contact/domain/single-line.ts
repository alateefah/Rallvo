/** Collapses each run of line-break characters (CR, LF, VT, FF, NEL, LS, PS) into one space and trims. */
export function singleLine(value: string): string {
  return value.replace(/[\r\n\v\f\u0085\u2028\u2029]+/g, ' ').trim();
}

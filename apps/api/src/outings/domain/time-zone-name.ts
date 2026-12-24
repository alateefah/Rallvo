// IANA-style names only ("America/Toronto", "UTC"). Plain offsets like "+05:00" are valid
// to the time library but are not time zones: they have no daylight-saving rules.
const IANA_STYLE = /^(UTC|[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*)$/;

export function isIanaStyleName(name: string): boolean {
  return IANA_STYLE.test(name);
}

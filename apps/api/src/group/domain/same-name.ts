export function nameKey(name: string): string {
  return name
    .normalize('NFKC')
    .replace(/(?![\u200C\u200D])\p{Cf}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
